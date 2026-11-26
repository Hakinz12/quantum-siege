# Quantum Seige: finish and submit (Quantum Pass)

Today is Thu 26 Nov. The deadline is **Wed 2 Dec, 23:59 UTC = Thu 3 Dec, 00:59 in Lagos**. There is no submit button: the
project page locks at the deadline, so whatever is on it then is what gets judged. Plan to be finished on **Mon 30 Nov**
and keep the last two days as spare time, because the real wallet and chain steps below have never been run from my side.

| When | What |
| --- | --- |
| Thu 26 Nov | Steps 1 to 3: repo, scaffold, GitHub app, accounts |
| Fri 27 Nov | Steps 4 to 6: check the chain queries, deploy, first real seal |
| Sat 28 Nov | Fix anything step 6 showed. Send me the sealed transaction JSON (see the end) |
| Sun 29 Nov | Steps 7 to 8: README placeholders, video |
| Mon 30 Nov | Steps 9 to 10: project page, final checks |
| Tue 1 to Wed 2 Dec | Spare. Do not plan new features |

What the judges score: works as described 25%, QoreChain tech usage 25%, post-quantum correctness and security 20%,
originality 15%, clarity and documentation 15%.

---

## 1. Repo: scaffold first, then the game (about 15 minutes)

The Quantum Pass says the app must be built with `create-qorechain-dapp`, and the README says the first commit is the
untouched scaffold. This sequence makes that true. I rehearsed it with the real scaffolder: the clean checkout installs,
typechecks, passes all the tests and builds.

```sh
# 1. Scaffold into its own folder (this is the real starter, unchanged)
npx create-qorechain-dapp qday-siege --template fullstack-web --network testnet --package-manager npm --yes --no-install

# 2. Make it a git repo under YOUR identity (use the email that is on your GitHub account)
cd qday-siege
git init -b main
git config user.name  "Your Name"
git config user.email "you@example.com"
git add -A
git commit -m "Scaffold with create-qorechain-dapp"
cd ..
```

Unzip `qday-siege-v0.3-quantum-pass.zip` to a folder called `qday-siege-quantum`, then move the git history into it:

```sh
# macOS, Linux, Git Bash
mv qday-siege/.git qday-siege-quantum/.git
# Windows PowerShell
Move-Item qday-siege\.git qday-siege-quantum\.git -Force
```

```sh
cd qday-siege-quantum
git status          # expected: .env and src/vite-env.d.ts show as deleted. That is fine.
npm install
npm run typecheck && npm test && npm run build     # all three must pass before you commit
git add -A
git commit -m "Add Quantum Seige: game, QoreX score sealing and leaderboard"
```

Why those two deletions are fine: `.env` only held public endpoint addresses and our `.gitignore` now keeps `.env` out of
the repo (the app has the same defaults built in); Vite's types are loaded from `tsconfig.json` instead of
`vite-env.d.ts`.

Then on GitHub: create an **empty public** repo, and push.

```sh
git remote add origin https://github.com/<you>/qday-siege.git
git push -u origin main
```

Check on github.com that: the repo is public, `LICENSE` is shown as MIT, the first commit is "Scaffold with
create-qorechain-dapp", and every commit is dated 4 Nov 2026 or later. Open `LICENSE` and change the name if
"BlaqHakinz" is not what you want shown as the copyright holder.

## 2. Install the QoreChain Build GitHub App

The submission rules require it. Install it on your GitHub account, give it access to this repo, and confirm on the
project page that it sees the repo. Do this on day one so commit tracking starts early.

## 3. Two testnet accounts

Create two accounts in QoreX on **qorechain-diana**:

- **Registry account.** Receive-only. Its `qor1…` address is where every score is sent. You never need to sign with it.
- **Player account.** Plays and uploads scores. Fund it from the [faucet](https://dashboard.qorechain.io/faucet).

Two accounts let your video show a leaderboard that is not just you sending to yourself. One account also works, but
then the registry and the player are the same address.

Never type a recovery phrase or private key anywhere except inside QoreX. The game never asks for one.

**Register the player's post-quantum key before the first upload.** The QoreChain key-binding guide says every account
needs a post-quantum (ML-DSA-87) key bound on chain before a hybrid-signed transaction is accepted, and that QoreX does
this automatically on an account's first send, for a one-time fee of about 0.09 QOR. On testnet, an account's first
transaction must be that registration. So:

1. After the faucet gives the player account test QOR, send a small amount (1 QOR) to your registry address from QoreX.
   That first send is the registration. It is not a score and will not appear on the leaderboard.
2. Check it took (replace the address):
   ```sh
   curl -s https://api-testnet.qore.host/qorechain/pqc/v1/account/PLAYER_ADDRESS
   ```
   You want `"found": true` (and `possession_proven: true`).
3. Only then upload a score. The game also checks this itself and shows "Post-quantum key on record" before the
   QoreX approval.

Do this before recording the video, so the sealed upload on camera is a normal hybrid-signed transaction.

## 4. Check the leaderboard query on the real chain (Fri, 5 minutes)

My sandbox cannot reach the testnet, so this is the one chain behaviour I could not test. The app asks the REST API for
transfers to the registry. Run both forms (replace `REGISTRY` with your registry address) and compare:

```sh
curl -s "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs?query=transfer.recipient%3D%27REGISTRY%27&limit=1" | head -c 600
curl -s "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs?events=transfer.recipient%3D%27REGISTRY%27&limit=1" | head -c 600
```

A working one returns JSON with `txs` and `tx_responses` (empty lists are fine before the first upload). An error such as
"unknown query" or "unsupported" means that form is not accepted. The app tries `query=` first and falls back to
`events=`, so one working form is enough. **If both fail, send me the exact output.** The leaderboard is the part
that depends on it.

## 5. Deploy (Fri)

Vercel works with the included `vercel.json`:

1. Import the GitHub repo into Vercel, framework preset **Vite**.
2. Environment variable: `VITE_QDS_REGISTRY_ADDRESS` = your registry address. Set it **before** the first build
   (Vite bakes it in at build time). If you change it later, redeploy.
3. Deploy. Open the URL, play a run, open **Leaderboard**: it should say nobody has sealed a score yet. It should not show
   a "registry not set" notice, and it should not show an error.
4. Put the URL into `README.md` (step 7).

If the leaderboard shows a network error on the deployed site, open the browser console. The most likely cause is the
`/lcd` rewrite not being applied; `vercel.json` must be at the repo root.

## 6. First real seal (Fri)

On the deployed site, with the player account funded:

1. Click **Connect QoreX**, check it says Diana testnet.
2. Play a run (or use the daily challenge). On the game-over screen click **Upload score**.
3. Approve in QoreX.
4. Success looks like **Score sealed on QoreChain**, with a ticked list: transaction succeeded (code 0), memo matches,
   PQCHybridSignature extension present, `pqc_hybrid_verify` event verified.
5. Copy the transaction hash and run the proof from the README:

```sh
curl -s https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/<HASH> \
  | jq '.tx_response.code, .tx.body.memo, ((.tx.body.extension_options // []) + (.tx.body.non_critical_extension_options // []))[]."@type", (.tx_response.events[] | select(.type=="pqc_hybrid_verify"))'
```

   (On Windows PowerShell use `curl.exe`.) Then open the explorer, switch it to **Testnet**, search the hash and check the
   page shows the signature as quantum-safe and verified on chain (ML-DSA-87, FIPS 204). That page is a good shot for the video.

6. Reload the site and open **Leaderboard**: your run should appear (Overall always, Daily if you used the daily
   challenge). It can take a few seconds for the node to index a new transaction.

What the other labels mean, so you can tell what you are looking at:

| Label | Meaning |
| --- | --- |
| Score sealed | Every check passed. This is the one you want for the video |
| Recorded on QoreChain | On chain, but the hybrid-signature evidence was not found |
| Sent, not confirmed | Broadcast, but the read-back did not complete or the parties did not match |
| A named failure | No wallet, wrong network, rejected, no funds, or the chain refused it |

If you get anything other than "sealed", **do not edit the checks to make it pass.** Copy the full transaction JSON and the
wording on screen and send them to me. The checks are written against the workshop's documented transaction shape, but
this is the first run on the real chain, so a difference there is exactly what I need to see.

## 7. Fill in the README

Edit these four lines near the top of `README.md` with real values only:

- Live game: the Vercel URL
- Demo video: the video link
- Testnet addresses: the registry address and the player address (both `qor1…`)
- Sample sealed run: the transaction hash and `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/<HASH>`

Do not paste a hash that did not come from a real upload. Commit and push.

## 8. Video (Sun, under 3 minutes)

Use `VIDEO_SCRIPT.md`. Record after step 6 works, so the seal on camera is real and not a first attempt. Upload it
somewhere the judges can open without signing in (YouTube unlisted is fine) and open the link in a private window to
check.

## 9. Cover image

`cover.png` is ready: 1600 x 900 (16:9, the minimum is 1200 x 675). It uses a real gameplay capture and shows no
transaction hash, no logos and no proof claims. Use it as it is, or replace the screenshot with a fresh one from your
deployed game.

## 10. Project page

Use `SUBMISSION_TEXT.md` for the words. Then:

- Repo URL, live URL, video URL, cover image, at least one `qor1…` testnet address (add both).
- Kits: tick only what is really in the code. In this project that is the QoreChain SDK (`@qorechain/sdk`) and QoreX.
  Do not tick EVM, CosmWasm or rollup kits.
- Category: Quantum Pass. Also consider the extras below.
- Re-open the page after saving each change and check it. Nothing is final until you look at it.

## 10b. Play it yourself before you record (Sat 28 Nov)

Power Blast was tuned with a test bot, not a person. Play five or six real runs, on a phone as well as a computer, and
note anything that feels wrong. The numbers are in one place, `BLAST` in `src/siege/config.ts`:

- Meter too slow or too fast: change `cost` (60 now; it is the XP of kills needed to fill it). Do not go below about 40.
  At 25 the blast fed itself: the test bot blasted about 90 times a run and some runs went past ten minutes.
- Too weak or too strong: `radius` (200), `baseDamage` (3) and `push` (80).
- After any change run `npm test`; the tests use these numbers, they do not hard-code them.

Send me what you find and I will tune it.

## 11. Final checks (Mon 30 Nov, then again on Tue 1 Dec)

- Repo is public; `LICENSE`, `README.md` and `AI_USAGE.md` are in the root.
- Open the repo in a private browser window: the code, README and links all load.
- Live site loads in a private window, and play works with no wallet connected.
- Video link works in a private window and is under 3 minutes.
- The sample transaction in the README still returns code 0 from the REST link.
- The QoreChain Build app is installed and the project page shows your recent commits.
- No `.env`, recovery phrase or private key anywhere in the repo history. Run `git log --all -p | grep -i -E "mnemonic|seed phrase|private key"` and expect only code comments, if anything.

## From the official rules page (https://build.qorechain.io/rules, read 26 Nov)

- **Registration** is only complete when GitHub, X and a QoreX testnet address are all connected. Check your profile on
  build.qorechain.io shows all three. Participants must be 18 or older, and each person registers with one GitHub account.
- **After the deadline:** submission checks run 3 to 5 Dec, judging 6 to 15 Dec, winners on 16 Dec. Projects become
  read-only at the deadline. Only finalists can change things, and only when the jury asks (48 hours to answer).
- **The prize conditions that matter for you.** Quantum Pass has a raffle of twenty $50 prizes among *eligible* Quantum Pass
  projects, next to ten $150 prizes, so passing every submission check is what makes you eligible. The $250 Top-Quality
  awards need a jury score of at least 70 out of 100 and every submission check passed.
- **Originality:** built during the event, with open-source libraries, kits and templates allowed if credited. The README
  already credits the SDK, the scaffold, fonts and tooling. Copied projects are disqualified.
- The rules page does not list the Quantum Pass build requirements or the cover image size. The numbers in this checklist
  for those (teams of 1 to 2, 1200 x 675 or larger) come from the event's other pages. If the form shows something
  different, the form wins.
- The Q-Day Drill (18 Nov) has already happened and is not relevant now.

## Optional prizes

- **Quantum Campus** (students): every team member must be a current student. If you are picked as a candidate you will
  be asked for proof of enrolment by email, so have it ready.
- **Best AI-Native**: `AI_USAGE.md` is already written. Read it once and correct anything that does not match how you
  actually worked. It is your statement, so it must be true.
- **People's Choice**: a community vote on QoreX mainnet from 6 to 15 Dec, 3 votes per wallet and at most 1 per project.
  Team members cannot vote for their own project. Share the live link with classmates and on X and ask them to play and
  vote. A leaderboard with several real sealed scores helps.

## What to send me

Any of these, whenever you have them. I will fix problems against real output instead of guesses.

- The output of the two `curl` commands in step 4 (even if it is an error).
- The registry `qor1…` address, so I can check the example in the README.
- The full JSON from step 6 if the result was not "sealed".
- Confirmation of the name to show on `LICENSE`.

## What I could not verify from here

- QoreX itself (real signing, the shield flag it returns), and any real testnet transaction.
- What QoreX does on an account's first send: the key-binding guide says it registers the post-quantum key
  automatically, but not whether that registration and your score go out as one transaction or two, or which hash the
  wallet returns. That is why step 3 registers the key first.
- Whether `query=` or `events=` is accepted by the testnet REST node.
- How the explorer deep-links to a transaction. The game links to the explorer home and tells the player to switch to
  Testnet and search the hash.

Everything else is covered by 95 automated tests and a browser run with a simulated wallet and simulated REST.
