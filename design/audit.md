# UGC studio audit and presenter controls (29 December 2026)

Method: read the code, tests and earlier reviews; ran `npm test` equivalent (`node --test`, 63 of 63 pass);
probed suspected bugs with a script; looked at two persona sample sheets and 8 frames of the creatine video.
Not done: no paid call, no new render, no browser walk-through, audio and lip sync not checked.
Layr used from the local copy in `experiments/portfolio-refresh/layr` (AI features playbook;
prompt-input-design, human-control, ai-evaluation, progressive-disclosure, default-bias).

## 1. The idea

A shop pastes a description and a photo; the studio returns one short vertical video it approved before paying.
The strong part is not "AI video". It is: facts only from the shop, a price shown before payment, and a gate
that code enforces. The creatine take shows it can work: the BioTechUSA label stays readable and unchanged
in the frames checked, one presenter stays the same person, both face and product are clear.

Weak parts of the idea:
- One 4 to 10 s take per payment. A shop that dislikes it pays again, so control before paying matters most.
- The shop cannot choose or keep the person. A brand usually wants the same face across videos.
- Evidence of quality is thin: one full video in this repo, no record of accept or reject rates.

## 2. Who does what in one job

| Step | Model | Produces | Verdict |
|---|---|---|---|
| Brief | DeepSeek | name, fact, size, price, language, type | Good in the 3 logged cases |
| Video type and filming style | Jev | two typed choices | Good; visible and changeable |
| Orchestrator | DeepSeek | idea, extra do/don't rules, unknowns | Partly wasted (below) |
| Presenter sheet | Code (`persona.mjs`) then Seedream | 3-panel person or hands | Realistic; ignores the video type |
| Place sheet | DeepSeek then Seedream | prompt, measured room | Works |
| Writer (up to 3 tries) | DeepSeek | 15 fields; code assembles the prompt | Good after the earlier fixes |
| Claim check | Jev | 5 yes/no rules | Text only; no physics check |
| Learner | DeepSeek | up to 2 rules | Near-duplicates, shared by all shops |
| Video | Muse Video 2 | the take | Paid only after approval |

These "subagents" are single model calls with no tools. `studio.mjs` is the real orchestrator. That is a good
design: no model can spend or approve. The Character sheet agent now runs only when a model photo is attached.

Waste: the orchestrator still writes `character` rules that the code-written presenter never reads, and it
decides the idea without knowing who the person will be.

## 3. Property tests

They do not intervene during a job. They run when a developer runs `npm test` and check that code rules hold
for many random inputs. At run time the guards are: `lintSheet`/`cleanSheet` before a picture is paid,
`core.lint` + `conflicts` + `riskyWords` + Jev on the script, and the approval key at payment.

Covered well: money cap, single submit, unknown state, approval key, hosts and paths, beat timing, sound line,
camera and window conflicts, damaged scripts.

Not covered, and each hides a real defect (section 5): `riskyWords`, persona against video type and product,
persona prompt against `lintSheet`, spoken word budget, lesson sharing between shops.
The persona test only checks age, three panels and that the shop's words set the sex.

## 4. Prompt Master

At run time it is six fixed lines in `lib/writer-rules.mjs`, added to the writer only. The full copy in
`vendor/prompt-master` is never read. It does not touch the brief, orchestrator, place sheet, persona or checker.
It is a style note, not a step: nothing verifies the output against it (code does that separately).
Its rule "never name an object to say it is absent" is broken by `persona.mjs`.

## 5. Defects found

| # | Severity | Defect | Evidence | Fix |
|---|---|---|---|---|
| 1 | High | Clothing try-on: the presenter gets random clothes although the garment is the product | `newPerson` takes no video type | Pass the type; dress the sheet neutrally, or in the garment from its photo |
| 2 | High | Earrings can get a hijab that covers them (24.9% of 4,000 draws) | probe | No head cover for ear products unless the shop chose it |
| 3 | High | `100%` is never caught by the risky-word gate | `riskyWords('100% natural')` is null: `\b` after `%` | Fix the pattern, and allow it when the shop text has it ("100% Creatine" is the product name) |
| 4 | Medium | Wish and random look contradict ("aged 38 ... a woman aged 60"); age words are ignored | probe | Structured sex and age replace the random ones |
| 5 | Medium | Persona prompt says "No earrings, necklace..." and "studio light"; `lintSheet` would refuse both; the same text goes to the writer | probe | Say what is there: "bare ears, neck, wrists and fingers" |
| 6 | Medium | Spoken line limit is only asked for, not enforced: creatine has about 18 words, limit 16 | `prompt.txt` | Count words in code, ask for a rewrite |
| 7 | Medium | Lessons are one list for all shops, fed by any shop's reject note; any key can delete them | `studio.mjs`, `/api/lessons/forget` | Keep lessons per key, or let only the owner add and delete |
| 8 | Low | "Exactly two hands" while one holds the phone out of frame | creatine prompt | Count only visible hands |
| 9 | Low | Orchestrator reports the English default line as "the approved line" | creatine `job.json` | Do not show it the format's default line |

## 6. Controls for the shop

Layr's rules applied: every control has a working default (Auto), extras stay folded, the input fits a
non-expert, and costly steps stay approved by a person.

Always visible, only what fits the video type:

| Control | Choices | Person | Hands | No people |
|---|---|---|---|---|
| Who | Auto, Woman, Man | yes | yes | hidden |
| Age | Auto, 20s, 30s, 40s, 50+ | yes | yes | hidden |
| Place | Auto, Kitchen, Bathroom, Bedroom, Shop, Workshop, My photo | yes | yes | yes |

Under "More about the person":

| Control | Choices | When |
|---|---|---|
| Skin tone | Auto + 6 swatches (the list already in `persona.mjs`) | person, hands |
| Head | Auto, Hair, Hijab | person |
| Outfit | Auto, Casual, Smart, Traditional Moroccan | person, not clothing try-on |
| Nails | Natural, Polished | hands |
| What they say | free text, word counter | talking video |

After the picture is drawn:
- **Try another person** (exists, paid, price shown).
- **Use this person again** (new): saves the sheet for the key. Free on later videos and keeps one brand face.

Left out on purpose: eye colour, face shape, body type, camera distance, light. They add choices a shop will
not care about; "Anything else?" covers the rare case.

Rules: adults only (20 and over), invented people only, and a model photo stays a style guide.
With a model photo, the chips still apply and are passed to the sheet agent.
With Kind on Auto, show Who, Age and Skin; they apply to hands or a person.

## 7. Build order

1. Defects 1 to 5, each with a property test.
2. `job.presenter = { sex, age, skin, head, outfit, nails }`, validated against fixed lists, passed to `newPerson`.
3. The controls in `public/index.html` and `app.js`, shown by `types[].who`.
4. "Use this person again".
5. Evaluation: store pattern, presenter settings and Good / Not right with each job (Layr ai-evaluation).
