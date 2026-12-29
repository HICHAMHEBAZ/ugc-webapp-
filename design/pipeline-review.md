# Pipeline review: every agent, up to the Muse prompt

Real DeepSeek and Jev calls. No Seedream or Muse call: the runner refused every other address.
Cost reported by OpenRouter for the text calls: about $0.03 in total.

One limit: the place sheet was a placeholder, so the writer saw only the place text, not a place picture.

| Case | Input | Result |
|---|---|---|
| Necklace (sample product) | 7 s, 9:16 | Prompt made, 9,710 characters, passed all checks |
| Earring on a chain (saved shop text) | 4 s, 9:16 | Prompt made, 9,113 characters, passed all checks |
| Face balm (old test upload) | 8 s, 1:1 | **Failed at the writer** |

Raw calls and final prompts: `design/pipeline-run/`.

## Agent by agent

| Step | Verdict | What it did |
|---|---|---|
| Brief (DeepSeek) | Good | Correct facts, nothing invented. "Honey salve" was read from the jar label. |
| Jev: video type | Good | Right in all three (confidence 0.94 to 1.0). |
| Jev: filming style | Mostly good | Necklace 0.76, balm 0.96. Earring picked "lift a glass" at only 0.52: a prop that pulls the eye off a 3 cm pendant. |
| Orchestrator | Weak | Balm idea needs three hands (one holds the jar, one carries the dab, one presses it). Its "character" rules are about movement, and are thrown away when the ready-made character is used. Asks about on-screen price, which the pipeline forbids. |
| Place sheet agent | Weak | Necklace: says she stands facing the wall so the wall is behind her, and puts camera and person on the same spot. Leaks motion ("daylight travels once") into a still picture. |
| Writer | Weak | See below. |
| Jev: claim check | Good | All passed, correctly: no claims or price spoken. It does not check physics or contradictions. |

## Problems, most serious first

1. **The presenter already wears jewellery.** Her sheet shows the sample necklace itself (amber strand plus charm chain), large earrings and a cuff. For the earring product, the prompt hangs the pendant on her neck and never mentions the two necklaces the sheet will put there. Expect the wrong product, or three necklaces.
2. **The writer can spiral and fail.** Balm: two attempts each used all 24,000 tokens, almost all on reasoning, and returned no usable answer. It cost six times more than a successful job. The earring run took 130 s and used 19,400 reasoning tokens, close to the same limit. Likely trigger for the balm: the impossible three-hand idea.
3. **The 8,500-character minimum causes padding and contradictions.** The necklace writer was sent back only for being short (7,770), which doubled its time. The longer version says the camera pushes 4 cm, drifts 2 cm, and ends on the same framing it started with. A 4-second clip got a lift, set-down, lean, two blinks, a smile and a nod.
4. **Jewellery is framed too wide.** The rule "head to mid-chest" applies to every person shot. A 3 cm pendant becomes roughly 5% of the picture height (estimate).
5. **Code cuts and joins text badly.** The earring size line ends "; chain." (cut at 60 characters, the 50 cm is lost). The sound line reads "quiet room, Room tone" and "no speech. No music."
6. **A person in the product photo is not flagged.** The balm photo is a video frame with a real face and another brand. The pipeline accepted it as the product picture.

## Suggested fixes

1. Make a second presenter sheet with bare neck, ears and wrists for jewellery (one paid picture, about $0.03).
2. Lower the writer's reasoning effort, drop the minimum length to about 3,000 to 4,000, and reduce beats for 4 to 5 seconds.
3. Add a two-hands rule to the orchestrator, and do not ask it for character rules when the sheet is ready-made.
4. Frame jewellery from chin to chest.
5. Fix the size clip and the sound line in `lib/core.mjs`.
6. Have the brief agent flag a person or another brand in the product photo.

## After the fixes

Same three products, text only. New prompts and calls: `design/pipeline-run/after/`.

| Case | Before | After |
|---|---|---|
| Necklace | 9,710 characters | 4,503 |
| Earring | 9,113 characters, chain length lost | 4,029, "chain 50 cm" kept |
| Face balm | failed | 4,834, passes |

Changed:
- The camera gets one move, chosen as a field and worded by code. A prompt that says both "move" and "stay still" is refused.
- Each hand gets one job. Jewellery has a framing line set by where it is worn.
- A window on two walls, or a chin-up close-up that mentions eyes or a full body, is refused.
- Detail is asked field by field. A thin field asks for a rewrite but never blocks, and a failed rewrite keeps the first draft.
- Writer thinking is set to low; a cut-off answer is retried with less.
- Size parts are kept whole; the sound line no longer repeats itself.
- Property tests in `app/test/prompt.test.mjs`. The older property tests did not await their result, so a failure was not counted against the test; they do now.

Still open:
- The presenter still wears her own necklaces, earrings and cuff.
- Balm: the camera is 18 cm from the hand yet is asked to show the cheek and one eye. The checks do not measure geometry.
- Earring: a glass is lifted 2 cm in front of the chest, near the product.
- The checks catch the listed clashes only, not every possible one.
- No video was made, so the effect on Muse's output is untested.
