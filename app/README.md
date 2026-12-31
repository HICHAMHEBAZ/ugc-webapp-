# UGC studio (local)

A shop pastes its product description (at least one product photo is required; a model photo and a place photo are optional), approves the script and the price, and gets a vertical video of up to 10 seconds.

## Run it

    npm install
    npm run demo      # fake agents and pictures, nothing billed
    npm start         # real

For real runs:

1. Copy `.env.example` to `.env` and put your OpenRouter key in it.
The same key pays for the agents (DeepSeek), the pictures and the video. Without a key, `npm start` runs in demo mode.

Then open http://127.0.0.1:4321. The landing page is at `/`, the studio at `/studio`.

## Access keys

    npm run key -- "Shop name"     # prints the key once; only its hash is kept in keys.json

Each key sees the videos it made (jobs saved before keys existed are visible to all). The spending limit and the learned rules are shared by everyone. To remove a key, delete its entry in `keys.json`. In demo mode a throwaway key is printed at start.

## Hosted (AI Studio, Cloud Run)

`keys.json` is not in git. A hosted copy reads `app/hosted-keys.json` instead (names and fingerprints, not keys). After making or removing a key, run `npm run share-keys`, then commit and push. A secret named `ACCESS_KEYS` with the same text overrides the file. Add `OPENROUTER_API_KEY` and `MAX_SPEND_USD`, then publish again. Cloud Run sets `K_SERVICE`, which makes the app listen on every address; on another host set `HOSTED=1`.

The hosted disk is wiped when the instance stops: videos, the spend total and the count of used one-video codes start again. Set a credit limit on the OpenRouter key itself.

## The presenter

Every video gets a new invented adult (`lib/persona.mjs`), drawn as one sheet: full-body front, full-body back, large face. It costs one picture ($0.02). Press "Redraw the presenter" for another person. Write who you want under "Who is in it?" (for example "a man in his forties"). The presenter wears no jewellery, so only the product is shown.

## How it works

    pasted description
      -> brief agent (DeepSeek) reads the facts; Jev picks the video format
      -> character/hands sheet agent  \  in parallel, DeepSeek writes, Seedream 5.5 draws
      -> environment sheet agent      /
      -> prompt writer (DeepSeek) sees product photos + sheets
      -> claim guard (Jev)
      -> you read, edit, approve the price
      -> Muse Video 2 (720p, its only resolution), product photos + sheets as references

A video of 9 or 10 seconds is written as 3 shots with hard cuts (shot 1 sets the scene, shot 2 is the close view, shot 3 is the result), still as one Muse request at the same price per second. Shorter videos are one continuous shot.

The orchestrator is plain code (`lib/studio.mjs`). Agents have no tools, so they cannot spend or touch files.

| File | What it holds |
|---|---|
| `lib/core.mjs` | rules: prices, spend ledger, video states, prompt assembly |
| `lib/types.mjs` | the video types |
| `lib/agents.mjs` | the DeepSeek agents and their briefs |
| `lib/presets.mjs` | 34 ready-made ways to film, by video type, and 5 ways to say the line; the director picks one of each |
| `lib/places.mjs` | the ready-made places: what is in them, their picture prompt and their measured layout |
| `lib/jev.mjs` | Jev typed decisions (picks and checks, never writes) |
| `lib/media.mjs` | Seedream and Muse calls |
| `server.mjs`, `public/` | the web app |

## Money

- List prices on 2026-12-29: video $0.08 per second; sheet $0.02 plus $0.008 per attached place photo. A model photo is read by DeepSeek only and never sent to Seedream. Jev is $0.021 per million input tokens. DeepSeek V4.1 Flash is $0.015 per million input tokens and $0.06 per million output tokens. Neither is counted against the cap.
- `MAX_SPEND_USD` is a hard cap, kept in `data/spend.json`.
- A request whose answer is lost is counted as spent and never resent by itself.

## Not verified

- The text steps (DeepSeek and Jev) were run once for real on 2026-12-29. No real Seedream or Muse request has been made. The request shapes follow OpenRouter's docs.
- Muse's page shows no naming syntax for reference images; the prompt calls them "Reference image 1", "2"...
- How well Muse keeps a product unchanged, and how it speaks Darija, are unknown.

## Before selling this to shops

- Add accounts, payments, and a database and file storage in place of the `data/` folder.
- Add an "AI-generated" label to the output and check the rules of the countries you sell in (the EU AI Act, Article 50, applies from 2 August 2026).

## Gate and learning

- The product's look comes only from your photos, named `@Image1`, `@Image2` in the prompt. Muse's docs show no naming syntax, so whether it follows the tags is untested.
- `core.lint` holds one rule per defect seen in earlier runs. It runs when a script is written or edited, and again just before payment. `test/invariants.test.mjs` damages good scripts at random and checks none can be paid for.
- When an agent script is refused, it is rewritten once with the reasons, and DeepSeek turns the mistake into a short rule kept in `data/lessons.json` (20 at most). A "bad" rating with a note does the same. Lessons only steer the writer: they cannot change the checks or the code.

## The skeleton: an orchestrator and its workers

    brief -> orchestrator -> character sheet \
                          -> place sheet     /-> writer -> checker -> you approve -> video

- `lib/charters.mjs`: one charter per worker (job, do, don't, what it waits for, model, time limit). Edit behaviour there.
- The orchestrator agent picks one idea, adds up to 3 do and 3 don't rules per worker for each product, and lists what is unresolved. It cannot remove a fixed rule, give a tool or approve a payment.
- `lib/orchestrator.mjs` starts each worker once those it needs have succeeded. A new worker needs a charter and one entry in `run()` in `lib/studio.mjs`.
- A photo that does not show the product stops the job before any image is paid for.
- Sheet prompts are checked before the image is paid for, and never name the product.

The idea of narrow workers with their own limits comes from [Raven](https://github.com/EverMind-AI/Raven); none of its code is used.
