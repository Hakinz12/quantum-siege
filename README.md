# Quantum Siege

A small action game about the day quantum computers break today's cryptography. You fly a ship in an arena and it
shoots the nearest enemy on its own. You level up by collecting gems. At 1:30 **Q-Day** arrives: every classical
shield breaks for good and a ring of quantum enemies closes in. Only a post-quantum **Lattice Shield**, chosen
before then, holds. When a run ends you can optionally upload your score to QoreChain as a hybrid-signed
transaction through the QoreX wallet, and a leaderboard reads those records back from the chain.

Built for the QoreChain Developer Fest, **Quantum Pass** category.

- Live game: _add the deployed URL here_
- Demo video (under 3 minutes): _add the link here_
- Testnet addresses: score registry `qor13k8wlkwetd8k2tztf0fenkhsdxnlvrszktq0zu`; proof-transaction address: _add after the first upload_
- Sample sealed run: _add the transaction hash and its REST link here after the first upload_

## What the Quantum Pass asks for, and where it is in this project

| Requirement | Where |
| --- | --- |
| A small original app or game | The game itself: `src/siege/` (rules), `src/render/` and `src/ui/` (screens) |
| Built with `create-qorechain-dapp` | Started from `npx create-qorechain-dapp quantum-siege --template fullstack-web --network testnet --package-manager npm --yes`. The first commit in the history is the untouched scaffold; the starter's Vite setup, `/lcd` REST proxy and `.env` handling are kept. |
| QoreX connected | `src/chain/wallet.ts` and the **Connect QoreX** button (`src/ui/components/WalletConnect.tsx`). Uses `@qorechain/qorex-types` (`getQorexNative`, `hasCapability`). |
| Runs on the Diana testnet | Chain id `qorechain-diana`, REST `https://api-testnet.qore.host` (`src/chain/config.ts`). Nothing touches mainnet. |
| One hybrid-signed transaction, read back from the chain | `src/chain/passport.ts` sends it and `src/chain/readback.ts` reads it back. See "How a score is sealed". |

## How a score is sealed

On the game-over screen, **Upload score** does this. Every step is shown on screen.

1. Find the QoreX wallet and check it can `signAndBroadcast`.
2. Connect on `qorechain-diana` and read the account's test QOR balance for the fee. It also checks whether the account
   already has a post-quantum key on record. QoreX binds one on an account's first send (a one-time fee of about
   0.09 QOR, per the QoreChain key-binding guide), so a brand-new account is told what to expect.
3. Build a 1 uqor bank transfer with the official SDK (`msg.bank.send`, `qorechainRegistry().encodeAsAny`). It goes
   to the score registry address, with the run record in the memo. You approve it in QoreX.
4. Read the transaction back from the REST API. The run is labelled **sealed** only when all of these are true:
   - the chain returns the transaction with `code` 0;
   - the memo on chain is exactly the record that was sent;
   - the transaction was sent by the connected account to the registry;
   - the body carries the `PQCHybridSignature` extension (`HYBRID_SIG_TYPE_URL` from `@qorechain/sdk`);
   - the chain emitted a `pqc_hybrid_verify` event with `status` `verified`;
   - the wallet did not report a classical-only commit.
5. As extra evidence, it reads the account's post-quantum key record (`/qorechain/pqc/v1/account/<address>`: `found` and
   `possession_proven`). This is shown but never changes the label.

Anything less is labelled for what it is: **recorded** (on chain, hybrid layer not confirmed), **sent, not confirmed**,
or a named failure (no wallet, wrong network, rejected, no funds, chain refused). The game never asks for a private key
or recovery phrase, and no transaction is sent without your approval in QoreX.

### Check a sealed transaction yourself

```sh
curl -s https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/<HASH> \
  | jq '.tx_response.code, .tx.body.memo, ((.tx.body.extension_options // []) + (.tx.body.non_critical_extension_options // []))[]."@type", (.tx_response.events[] | select(.type=="pqc_hybrid_verify"))'
```

You should see `0`, the memo, a `…PQCHybridSignature` type and the `pqc_hybrid_verify` event with `status: verified`.
The extension carries a 4,627-byte ML-DSA-87 signature next to the 64-byte secp256k1 one. In the
[explorer](https://explore.qore.network), switch to Testnet and search the hash: it shows the signature as
quantum-safe and verified on chain (ML-DSA-87, FIPS 204).

To see whether an account has its post-quantum key bound, ask the chain (`found` should be `true`):

```sh
curl -s https://api-testnet.qore.host/qorechain/pqc/v1/account/<qor1-address>
```

## The leaderboard

Daily and Overall tables come only from the chain. The game asks the REST API for transfers to the score registry
(`transfer.recipient='<registry>'`, newest first, up to 500) and keeps a record only when it passes the same checks
as sealing, plus: it is one bank send to the registry, and its memo is a valid run record whose checksum matches.
Each player appears once, with their best record. The **VERIFY** button on a row reads that transaction from the chain
again, right then, and shows each check (succeeded, memo matches, sender and registry, hybrid-signature extension,
`pqc_hybrid_verify` verified) with a link to the raw transaction. If the chain cannot be reached the screen says so, and if nobody has
sealed a score it says that. Nothing is filled in locally.

**What a score means.** A record is a signed claim made by the player's browser. The chain proves who sent it, when,
and that its hybrid signature verified. It does not prove the run was played fairly, so the game says "sealed", not
"cheat-proof". The checksum catches typos, not forgery.

The daily challenge gives everyone the same seed (the UTC day), so everyone faces the same enemies.

- Personal bests are kept separately for each QoreX wallet and guest play, with a verified on-chain best shown when available.
- MY UPLOADS combines this device's saved submissions with verified records from QoreChain, and can be browsed offline.

## Play

| Input | Action |
| --- | --- |
| W A S D or arrow keys | Move |
| Drag anywhere (touch or mouse) | Move with a floating stick |
| Space, or the POWER BLAST button | Fire the Power Blast when its meter is full |
| 1, 2, 3 | Pick an upgrade when the menu is open |
| Esc or P | Pause |

You shoot the nearest enemy automatically. Enemies drop gems; enough gems is a level-up and the game pauses so you can
choose one of three upgrades. The cobalt ring is a **classical shield**: it stops ordinary enemies and breaks for good at
Q-Day. The teal **Lattice Shield** is offered at every level-up until you take it, and it still stands after Q-Day.
Quantum enemies slip past classical shields and cost two hearts if nothing stops them. A ring on the arena and the
countdown at the top show Q-Day coming. Score is kills, a 500 bonus for surviving Q-Day, and 5 points per second.

**Power Blast.** Every kill fills a meter by the enemy's XP value (a bot or runner is 1, a quantum enemy 3, a brute 5);
60 fills it. Press Space, or tap the button at the bottom right, to release a shockwave: everything within 200 pixels of
the ship takes 3 damage plus your current bullet damage, and whatever survives is thrown back. Kills made by the blast
itself do not refill the meter, so it cannot chain. It is a panic button, not a free pass: with the meter at 25 the
test bot blasted about 90 times a run and some runs went past ten minutes, so it was raised to 60, where the same bot
blasts about 6 times in an average two-minute run. The blast lives in the deterministic simulation, so it is covered by the same tests and does not
change the run record.

## Run it

Needs Node.js 20 or newer.

```sh
npm install
npm run dev        # http://localhost:5173
```

Other scripts: `npm test`, `npm run typecheck`, `npm run build`, `npm run preview`.

### Install and play offline

The game is a Progressive Web App. After one visit it loads and plays with no connection, and browsers that support it
(Chrome, Edge and similar) offer an **Install app** button on the menu. On iPhone or iPad use Share, then Add to Home
Screen. The service worker only keeps the game itself. The leaderboard, proofs and score uploads always come from the
chain, so they need a connection and the game says so when offline. A new deploy replaces the stored copy on the next
visit. The service worker is only active in a production build (`npm run build`, then `npm run preview`).

Playing needs no wallet. To upload a score you need QoreX on the Diana testnet and test QOR from the
[faucet](https://dashboard.qorechain.io/faucet).

### Settings (`.env`, see `.env.example`)

| Variable | Purpose |
| --- | --- |
| `VITE_QDS_REGISTRY_ADDRESS` | Optional. Overrides the built-in testnet score registry address above. |
| `VITE_QORE_REST_URL` | REST base the browser uses (default `/lcd`, a same-origin proxy, because the public API sends no CORS headers). |
| `QORE_REST_PROXY_TARGET` | Where the dev server forwards `/lcd` (default `https://api-testnet.qore.host`). |
| `VITE_QORE_PUBLIC_REST_URL` | Host used for "check it yourself" links. |

### Deploy

Any static host works. `vercel.json` already rewrites `/lcd/*` to the testnet REST API. The registry address is built in,
and `VITE_QDS_REGISTRY_ADDRESS` is only an override.

## How it is built

```text
src/siege/    The whole game as plain TypeScript: fixed-step simulation, upgrades, run records, a test bot.
              No DOM, no wallet, no clock, no Math.random. The same seed and inputs give the same run.
src/chain/    QoreX connection, the seal flow, REST read-back and the leaderboard. The only code that touches the wallet or SDK.
src/render/   2D canvas drawing and cosmetic effects. They read the simulation and never change it.
src/ui/       React screens, HUD, controls, the upload panel and the leaderboard.
src/records/  Personal best and sealed runs, saved in localStorage when it is available.
src/audio/    Sound effects and background music made with the Web Audio API. No audio files.
tests/        Vitest: rules, shields, Q-Day, run records, seal flow, leaderboard, records store, bot sanity.
```

`tests/architecture.test.ts` fails if the rules code ever imports the renderer, React or the wallet, or uses
`Math.random` or the clock. The run record is `QDS2|seed|score|kills|seconds|survivedQDay|level|threat|coins|checksum`
(about 50 bytes; QoreX allows 256). `threat` and `coins` are reserved fields and are always `1` and `0` in this version.

In development only, `?warp=70` starts a run after a bot has played the first 70 seconds, to test late-game screens. It is
compiled out of production builds.

## Credits

- [`@qorechain/sdk`](https://www.npmjs.com/package/@qorechain/sdk) (message encoding, the hybrid-signature type) and
  [`@qorechain/qorex-types`](https://www.npmjs.com/package/@qorechain/qorex-types) (wallet types and capability check), used in `src/chain/`.
- `create-qorechain-dapp` (`fullstack-web` template) for the starter project.
- Inter and Orbitron, self-hosted through [Fontsource](https://fontsource.org) (SIL Open Font License).
- React, Vite, [vite-plugin-pwa](https://vite-pwa-org.netlify.app) (offline support and install), Vitest, TypeScript and Prettier.
- Built with AI assistance: see [AI_USAGE.md](AI_USAGE.md).

## License

MIT. See [LICENSE](LICENSE).
