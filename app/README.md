# UGC studio (local)

A shop drops what it has about a product: a link, a photo or screenshot, a few words, a voice note, reviews, or a video it likes. It checks one card, chooses an angle (each is Short, Medium or Long; or films the three of one length), approves the price and gets the vertical video. Captions, the price and a call to action are added afterwards, in the browser.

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

`keys.json` is not in git. A hosted copy reads `app/hosted-keys.json` instead (names and fingerprints, not keys). After making or removing a key, run `npm run share-keys`, then commit and push. A secret named `ACCESS_KEYS` is not needed; if there is one, its keys are added to the file's. The one secret to add is `DB_SECRET` (see `DEPLOY.md`). Cloud Run sets `K_SERVICE`, which makes the app listen on every address; on another host set `HOSTED=1`.

The hosted disk is wiped when the instance stops: videos, the spend total and the count of used one-video codes start again. Set a credit limit on the OpenRouter key itself.

## The presenter

Every video gets a new invented adult (`lib/persona.mjs`), drawn as one sheet: full-body front, full-body back, large face. It costs one picture ($0.02). Press "Redraw the presenter" for another person. Write who you want under "Who is in it?" (for example "a man in his forties"). The presenter wears no jewellery, so only the product is shown.

## How it works

    link, photo, words, voice, reviews or video
      -> intake agent (Gemini) fills one card; the shop corrects it
      -> director (DeepSeek), once per length: three angles each        \  at the same time,
      -> presenter and place pictures (Seedream 5.5)                     /  one set per job
      -> you choose one angle, or the three of one length as a pack
      -> prompt writer (DeepSeek), claim guard (Jev)
      -> you read, edit, approve the price of each video
      -> Muse Video 2 (720p, its only resolution), product photos + pictures as references
      -> captions, price and call to action drawn over it in the browser

A pack is three jobs that share the same pictures; each has its own script and its own approval, so nothing is filmed without a press. "More like this" starts a new set of three openings from a video that worked. Some shops block automatic reading of their pages; the studio then asks for a screenshot. A video the shop likes is read for its structure only.

Captions are drawn on a canvas (`public/finish.js`) and saved by the browser, so the file is MP4 or WebM depending on the browser, and saving takes as long as the video plays.

There are three lengths, each with its own purpose and its own angles (`LENGTHS` in `lib/core.mjs`, `ANGLES` and `ANGLE_WRITERS` in `lib/charters.mjs`): Short (6 seconds, 2 shots) settles one thing, Medium (10 seconds, 3 shots) shows the proof, Long (20 seconds, 5 shots) lets the buyer see it in their day. Picking an angle picks its length, and its goal is set by code. The voice always stops 0.9 s before the end (`TAIL`), and how fast it talks is the shop's choice (`PACES`). Each video is one Muse request at the same price per second.

A Medium or Long video offers a demo: its hook and its proof shot, up to 6 seconds (`DEMO_SECONDS`; the proof alone when the two do not fit), filmed as its own request with its own check, approval and price. It is a new generation, not a cut of the full video.

The orchestrator is plain code (`lib/studio.mjs`). Agents have no tools, so they cannot spend or touch files.

| File | What it holds |
|---|---|
| `lib/core.mjs` | rules: prices, spend ledger, video states, prompt assembly |
| `lib/types.mjs` | the video types |
| `lib/agents.mjs` | the writing agents (Muse Spark and DeepSeek) and their briefs |
| `lib/usage.mjs` | the usage card: where a product goes, how it is used, the items of a pack; every worker follows it and the wrong-use check reads it |
| `lib/skeleton.mjs` | what each shot is for, its limits and its blanks; the shots are written fresh for every product |
| `lib/filming.mjs` | the distances, the camera, the face and the body, and 5 ways to say the line |
| `lib/places.mjs` | the ready-made places: what is in them, their picture prompt and their measured layout |
| `lib/link.mjs` | reading a product page safely (no private addresses, size and time limits) |
| `lib/intake.mjs`, `lib/input.mjs` | turning what the shop dropped into one draft, and checking what it sent |
| `lib/jev.mjs` | Jev typed decisions (picks and checks, never writes) |
| `lib/media.mjs` | Seedream and Muse calls |
| `server.mjs`, `public/` | the web app |

## Money

- List prices on 2026-12-29: video $0.08 per second; sheet $0.02 plus $0.008 per attached place photo. A model photo is read by DeepSeek only and never sent to Seedream. Jev is $0.021 per million input tokens. DeepSeek V4.1 Flash is $0.015 per million input tokens and $0.06 per million output tokens. Neither is counted against the cap.
- `MAX_SPEND_USD` is a hard cap, kept in `data/spend.json`.
- A request whose answer is lost is counted as spent and never resent by itself.

## Not verified

- The text steps (DeepSeek and Jev) were run once for real on 2026-12-29. No real Seedream or Muse request has been made. The request shapes follow OpenRouter's docs.
- The intake agent, the three angles and the post text have only been tested with stand-ins, not the real models.
- Saving a finished video was tested in Chromium only, not in Safari, Firefox or on a phone.
- Muse's page shows no naming syntax for reference images; the prompt calls them "Reference image 1", "2"...
- How well Muse keeps a product unchanged, and how it speaks Darija, are unknown.

## Before selling this to shops

- Add accounts, payments, and a database and file storage in place of the `data/` folder.
- Add an "AI-generated" label to the output and check the rules of the countries you sell in (the EU AI Act, Article 50, applies from 2 August 2026).

## Gate and learning

- The product's look comes only from your photos, named `@Image1`, `@Image2` in the prompt. Muse's docs show no naming syntax, so whether it follows the tags is untested.
- `core.lint` holds one rule per defect seen in earlier runs. It runs when a script is written or edited, and again just before payment. `test/invariants.test.mjs` damages good scripts at random and checks none can be paid for.
- When an agent script is refused, it is rewritten once with the reasons, and DeepSeek turns the mistake into a short rule kept in `data/lessons.json` (20 at most). A "bad" rating with a note does the same. Lessons only steer the writer: they cannot change the checks or the code.

## The skeleton: one main idea, its workers, and a reviewer for each

    Quick: photo + text -> type -> orchestrator (3 ideas with their line) -> you pick -> scenes -> you approve -> video
    Pro:   photo + text -> 6 angles -> you pick -> strategy (and who is in it) -> script + shots together -> you approve -> video

- The main idea is set once (`mainIdea` in `lib/story.mjs`) and handed unchanged to every worker and every reviewer.
- Each option names the question its first sentence opens (`asks`) and the one stated fact that answers it (`answer`). That fact leads the video while the shop's text states it word for word (`factOf`), else the main fact.
- The line writer (`lines`) gets everything found about the product and writes for one length. Its line is reviewed on every path and written once more when a fault is seen (with angles, only the line you pick is reviewed and proofread, after you pick it, so its words can differ a little from the card; a line the code refuses is rewritten at once). What the reviewer looks for depends on the length and the shop's wish (`reviewOf` in `lib/charters.mjs`).
- Product facts are closed: only what the shop wrote or the photo shows. The moment, the mood and the story are open.
- `lib/charters.mjs`: one charter per worker (job, do, don't, `review`, model, time limit). Edit behaviour there.
- `review` is the reviewer's list: each entry is one fault, asked of Jev as a typed question (about 0.3 s). Only the worker at fault does its part again, once, with that fault named. A reviewer never writes and never blocks. The checks in code (`core.lint`) still refuse what must not be paid for.
- `lib/orchestrator.mjs` starts each Quick worker once those it needs have succeeded. `lib/pro.mjs` runs the Pro brief.
- A photo that does not show the product stops the job before any image is paid for.
- Sheet prompts are checked before the image is paid for, and never name the product.

## Darija

- `lib/loanwords.mjs`: French words Moroccans really say (vanille, sérum) keep their French sound, each with one Arabic spelling. Newsreader words are swapped for Moroccan ones.
- `lib/darija.mjs`: `spell` fixes the spelling before a line is saved. `sayingLine` adds a short note to the video prompt on how to say the French words and the letters ع ق ج ح in that line.
- The chosen line is read once more by a second model (Gemini) for words a Moroccan would not say. The edit passes the same checks as any line, else the line stays. Words the shop typed are left alone, and so are the shot-by-shot lines of a Pro brief.
- `lib/harakat.mjs`: the words the video model says get vowel marks in the prompt. The lines the shop sees stay plain. Marks come from a small lexicon, then from one model call for the other words, and each marked word is checked to have the same letters. `HARAKAT=0` turns this off.
- Whether the video model follows those notes or the vowel marks has not been checked by ear yet, and no Moroccan has checked the lexicon.

The idea of narrow workers with their own limits comes from [Raven](https://github.com/EverMind-AI/Raven); none of its code is used.
