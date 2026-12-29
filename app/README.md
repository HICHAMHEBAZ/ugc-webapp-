# UGC studio (local)

A shop pastes its product description (at least one product photo is required; a model photo and a place photo are optional), approves the script and the price, and gets a vertical video of up to 10 seconds.

## Run it

    npm install
    npm run demo      # fake agents and pictures, nothing billed
    npm start         # real

For real runs:

1. Copy `.env.example` to `.env` and put your OpenRouter key in it.
2. The agents use your Claude sign-in. In a normal terminal (not one opened by the Claude app) run `npx @anthropic-ai/claude-code auth login` once.

Then open http://127.0.0.1:4321. The landing page is at `/`, the studio at `/studio`.

## Access keys

    npm run key -- "Shop name"     # prints the key once; only its hash is kept in keys.json

Each key sees the videos it made (jobs saved before keys existed are visible to all). The spending limit and the learned rules are shared by everyone. To remove a key, delete its entry in `keys.json`. In demo mode a throwaway key is printed at start.

## How it works

    pasted description
      -> brief agent (Claude Haiku) reads the facts; Jev picks the video format
      -> character/hands sheet agent  \  in parallel, Claude Haiku writes, Seedream 5.5 draws
      -> environment sheet agent      /
      -> prompt writer (Claude Sonnet) sees product photos + sheets
      -> claim guard (Jev; Claude Haiku without a key)
      -> you read, edit, approve the price
      -> Muse Video 2 (720p, its only resolution), product photos + sheets as references

The orchestrator is plain code (`lib/studio.mjs`). Agents have no tools, so they cannot spend or touch files.

| File | What it holds |
|---|---|
| `lib/core.mjs` | rules: prices, spend ledger, video states, prompt assembly |
| `lib/types.mjs` | the video types |
| `lib/agents.mjs` | the Claude agents and their briefs |
| `lib/jev.mjs` | Jev typed decisions (picks and checks, never writes) |
| `lib/media.mjs` | Seedream and Muse calls |
| `server.mjs`, `public/` | the web app |

## Money

- List prices on 2026-12-29: video $0.08 per second; sheet $0.02 plus $0.008 per attached place photo. A model photo is read by Claude only and never sent to Seedream. Jev is $0.021 per million input tokens, and its cost is not counted against the cap.
- `MAX_SPEND_USD` is a hard cap, kept in `data/spend.json`.
- A request whose answer is lost is counted as spent and never resent by itself.

## Not verified

- No real Jev, Seedream or Muse request has been made. The request shapes follow OpenRouter's docs.
- Muse's page shows no naming syntax for reference images; the prompt calls them "Reference image 1", "2"...
- How well Muse keeps a product unchanged, and how it speaks Darija, are unknown.

## Before selling this to shops

- Claude sign-in is for your own local use. A hosted service needs an Anthropic API key.
- Add accounts, payments, and a database and file storage in place of the `data/` folder.
- Add an "AI-generated" label to the output and check the rules of the countries you sell in (the EU AI Act, Article 50, applies from 2 August 2026).

## Gate and learning

- The product's look comes only from your photos, named `@Image1`, `@Image2` in the prompt. Muse's docs show no naming syntax, so whether it follows the tags is untested.
- `core.lint` holds one rule per defect seen in earlier runs. It runs when a script is written or edited, and again just before payment. `test/invariants.test.mjs` damages good scripts at random and checks none can be paid for.
- When an agent script is refused, it is rewritten once with the reasons, and Claude Haiku turns the mistake into a short rule kept in `data/lessons.json` (20 at most). A "bad" rating with a note does the same. Lessons only steer the writer: they cannot change the checks or the code.
- The writer follows rules taken from Prompt Master (`lib/writer-rules.mjs`, MIT, copy in `vendor/prompt-master/`).

## The skeleton: an orchestrator and its workers

    brief -> orchestrator -> character sheet \
                          -> place sheet     /-> writer -> checker -> you approve -> video

- `lib/charters.mjs`: one charter per worker (job, do, don't, what it waits for, model, time limit). Edit behaviour there.
- The orchestrator agent picks one idea, adds up to 3 do and 3 don't rules per worker for each product, and lists what is unresolved. It cannot remove a fixed rule, give a tool or approve a payment.
- `lib/orchestrator.mjs` starts each worker once those it needs have succeeded. A new worker needs a charter and one entry in `run()` in `lib/studio.mjs`.
- A photo that does not show the product stops the job before any image is paid for.
- Sheet prompts are checked before the image is paid for, and never name the product.

The idea of narrow workers with their own limits comes from [Raven](https://github.com/EverMind-AI/Raven); none of its code is used.
