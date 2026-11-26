# Words for the project page

Field names on the form may differ from these headings. Replace everything in angle brackets with real values.
Keep to what is true: if something is not done, leave it out.

## Name

Quantum Seige

## One-line description

A survival game about the day quantum computers break classical shields. Seal your score on QoreChain with a
hybrid-signed transaction.

## Short description

Move your ship, shoot the nearest enemy automatically, collect gems and level up, and release a Power Blast shockwave
when your kills have charged it. At 1:30 Q-Day arrives: every classical
shield breaks for good and a ring of quantum enemies closes in. Only the post-quantum Lattice Shield still holds. When the
run ends you can optionally upload your score to the Diana testnet with QoreX. The game reads the transaction back from
the chain and only calls the score "sealed" when the chain confirms it, and the leaderboard is built from those on-chain
records.

## Long description

Quantum Seige is a small original arena game with the Q-Day idea built into the rules. Classical shields stop ordinary
enemies but break for good at 1:30, and quantum enemies slip past them. Players choose upgrades as they level up, and the
Lattice Shield is the one that survives Q-Day. The simulation is plain TypeScript with a fixed time step and a seeded
random generator, so the same seed and inputs always give the same run. The daily challenge uses the UTC day as the seed, so
everyone faces the same enemies.

The game works with no wallet. If the player connects QoreX, the game-over screen can send their run to QoreChain:

- It sends a 1 uqor bank transfer from the player to a score-registry address, with the run record in the memo
  (`QDS2|seed|score|kills|seconds|survived|level|threat|coins|checksum`, about 50 bytes, under QoreX's 256 byte limit). The
  player approves it in QoreX. Nothing is sent without approval and the game never sees a key or recovery phrase.
- It then reads the transaction back from the REST API and shows each check on screen. A run is labelled **sealed**
  only when the chain returns code 0, the memo matches exactly, the sender and recipient are right, the transaction
  carries the `PQCHybridSignature` extension, the chain emitted a `pqc_hybrid_verify` event with status `verified`, and the
  wallet did not report a classical-only commit. Anything less is shown as recorded, sent-not-confirmed, or a named failure.
- The Daily and Overall leaderboards are built only from the chain: transfers to the registry that pass the same checks.
  Nothing is stored or faked locally.

## How it uses QoreChain

- Network: Diana testnet (`qorechain-diana`). Nothing touches mainnet.
- Built from `create-qorechain-dapp` (`fullstack-web` template); the first commit is the unchanged scaffold.
- `@qorechain/sdk`: message encoding for the bank send (`msg.bank.send`, `qorechainRegistry().encodeAsAny`) and
  `HYBRID_SIG_TYPE_URL` for recognising the hybrid-signature extension.
- QoreX wallet via `@qorechain/qorex-types` (`getQorexNative`, `hasCapability`), `signAndBroadcast` for the transaction.
- REST read-back: transaction, `pqc_hybrid_verify` event, and the account's post-quantum key record
  (`/qorechain/pqc/v1/account/<address>`, shown as extra evidence).

## What is original

The Q-Day mechanic (a shield type that stops being useful on a date), a deterministic game core whose renderer can never
change the result, and a seal flow that treats the chain as the only source of truth, including an honest label for
every outcome short of "sealed".

## Honest limits

- A score is a claim signed by the player. The chain proves who sent it and that the hybrid signature verified. It does
  not prove the run was played fairly, so the game says "sealed", never "cheat-proof".
- The leaderboard reads the most recent 500 transfers to the registry.
## Links

- Live game: <URL>
- Repository: <GitHub URL> (MIT)
- Demo video: <URL> (under 3 minutes)
- Testnet addresses: registry qor13k8wlkwetd8k2tztf0fenkhsdxnlvrszktq0zu, player `<qor1…>`
- Example sealed transaction: `<hash>`, `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/<hash>`

## How to try it (for judges)

1. Open the live game and press **Play**. No wallet is needed.
2. To upload a score you need QoreX on Diana testnet and test QOR from the faucet
   (https://dashboard.qorechain.io/faucet).
3. On the game-over screen, press **Upload score**, approve in QoreX, and wait for "Score sealed on QoreChain".
4. Check it yourself with the REST link shown under the result, or the `curl` command in the README.

## Kits (tick only these)

QoreChain SDK (`@qorechain/sdk`), QoreX wallet. Not EVM, CosmWasm, rollups or any kit that is not in the code.

## Extra prizes

- Quantum Campus: student entry (PGD software engineering).
- Best AI-Native: see `AI_USAGE.md` in the repo.
- People's Choice: the live link.

## Cover

`cover.png` (1600 x 900).
