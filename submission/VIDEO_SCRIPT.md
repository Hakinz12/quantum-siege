# Demo video script (target 2:35, hard limit 3:00)

Judges see this before they run anything, so it has to show the real thing working: the game, the wallet approval, and the
proof read back from the chain. Do not show anything that is not real.

## Before you record

- Deployed site open, QoreX on Diana testnet, player account funded (faucet).
- **Do one full practice run first**, including Upload score, so you know the seal works. Record the take after that.
- Use a player account that already has its post-quantum key registered (CHECKLIST step 3), so the upload on camera
  is not the account's first send.
- Have a second browser tab ready with the REST proof, so you do not type a hash on camera: either the `raw transaction (REST)`
  link from the sealed panel, or a terminal with the `curl ... | jq` command from the README ready to paste.
- Close anything private: other tabs, notifications, the QoreX seed or recovery screens. Never show those.
- 1080p or higher, one browser window, browser zoom so text is readable on a phone screen. Use your own voice and plain
  words. It does not need to be polished; it needs to be clear and true.

## Shots

| Time | On screen | Say |
| --- | --- | --- |
| 0:00 to 0:10 | Menu screen | "This is Quantum Siege, my Quantum Pass entry. It is a small survival game about the day quantum computers break today's cryptography, and your score can be sealed on QoreChain with a hybrid post-quantum signature." |
| 0:10 to 0:45 | A run: move, the ship auto-fires, collect gems, level up, pick upgrades. On the upgrade screen, point at the **Lattice Shield**. If the Power Blast button turns gold, press Space once | "You move, the ship shoots the nearest enemy by itself, and gems level you up. The cobalt ring is a classical shield. The teal Lattice Shield is the post-quantum one, and I will take it before Q-Day. Kills charge the Power Blast, and Space releases it." |
| 0:45 to 1:05 | The Q-Day countdown, then Q-Day: classical shield breaks, quantum enemies close in | "At one minute thirty, Q-Day happens. Every classical shield breaks for good and quantum enemies arrive. Only the Lattice Shield still holds." (Cut ahead if the run is slow; say "skipping ahead" so it is honest.) |
| 1:05 to 1:15 | Game-over screen with the score | "The run ends and I get my score. The game is fully playable without a wallet." |
| 1:15 to 1:50 | Click **Connect QoreX**, then **Upload score**. Show the QoreX approval window. Show the steps ticking on screen, then **Score sealed on QoreChain** | "Uploading is optional. It sends one hybrid-signed transaction on the Diana testnet. I approve it in QoreX, and the game reads it back from the chain before it says anything. Sealed means: the chain returned this exact record, the post-quantum signature extension is there, and the chain's own verification event says verified." |
| 1:50 to 2:20 | The REST proof: `code: 0`, the memo, `PQCHybridSignature`, and the `pqc_hybrid_verify` event with `status: verified`. Put the cursor on each. If time allows, show the same hash in the explorer on Testnet, where it is labelled quantum-safe and verified (ML-DSA-87) | "This is the raw transaction from the testnet REST API. Code zero, my run in the memo, the PQC hybrid signature extension, and the pqc_hybrid_verify event with status verified." |
| 2:20 to 2:40 | **Leaderboard**: Daily and Overall, with your run in it. If you have a second account, show both | "The leaderboard has nothing local in it. It asks the chain for transfers to the score registry and only shows records that pass the same checks. If the chain cannot be reached, it says so." |
| 2:40 to 2:55 | Menu, or the repo page | "A score is a claim signed by the player. The chain proves who sent it and that the hybrid signature verified, not that the run was fair, so I call it sealed, not cheat-proof. Code, README and tests are on GitHub. Thanks for watching." |

## Do not

- Do not say "unhackable", "cheat-proof", "verified fair" or "quantum-proof game". The honest claim is smaller and stronger.
- Do not show a transaction that is not yours or a hash you typed from the README. Use the one you just made.
- Do not skip the QoreX approval window. It shows that nothing is sent without your approval.
- Do not edit in anything that did not happen (fake confirmations, fake leaderboard rows).
- Do not exceed 3:00. Check the exported file's length, not the plan.
- Do not use development-only shortcuts such as `?warp=70` without saying so. The production build does not have it.

## After recording

- Upload (YouTube unlisted is fine), open the link in a private window, and confirm the sound works.
- Put the link in the README and on the project page.
- If a take shows a seal that is **not** "Score sealed", do not use it. Send me the output instead.
