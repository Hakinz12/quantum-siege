# AI usage

This project was built by the author with the AI assistance. This file says what each tool did, what the author did, and how the output
was checked.

## Tools

- **Claude (Anthropic), in Claude Code:** wrote the tests and the documentation. It built the
  simulation (`src/siege/`), the seal flow and REST read-back (`src/chain/`), the first renderer, the audio, the screens,
  and later reworked the leaderboard, proof checks and registry flow. It also ran the project in a headless browser
  with a fake wallet and mocked chain responses.
- **ChatGPT (OpenAI):** used by the author for early planning and specifications, for the space colour theme and the
  2D space renderer update, for the Connect QoreX button, and for a first version of the leaderboard screen and its
  chain query. Claude reviewed that version, found problems in the query and links, and rewrote those parts.
- **Copilot SDK (GitHub):** implemented wallet-specific personal records, shared connected-wallet state, and on-chain best-score display.
- **Copilot SDK (GitHub):** added the per-wallet MY UPLOADS history screen, chain-backed history, and local submitted-record re-check.

## What the author did

- Chose the category (Quantum Pass) and the direction: a small game, then an action game after rejecting the first
  idea (a maze) as too much like a puzzle.
- Brought in the specifications, decided which ideas to adopt, and set the staged plan.
- Plays the game, made some changes, and decides what ships.

## How the output was checked

- 90+ automated tests (Vitest): the rules and Q-Day, shields, run records, the seal flow with a fake wallet and fake REST
  responses, the leaderboard filtering, and an architecture test that keeps the rules code free of rendering, wallet and clock code.
- Headless-browser runs of the game, the upload flow and the leaderboard against mocked chain responses. That
  caught a real bug (the browser's `fetch` was being called the wrong way) which the unit tests had missed.
- The checks for a hybrid-signed transaction follow QoreChain's own workshop: code 0, the `PQCHybridSignature`
  extension, and a `pqc_hybrid_verify` event with status `verified`.

## Rules the code follows

- The game never needs a wallet. Every transaction needs explicit approval in QoreX.
- No private keys or recovery phrases are requested or stored.
- A score is shown as "sealed" only after the transaction has been read back from the chain, and the game never claims
  that a sealed score proves fair play.
