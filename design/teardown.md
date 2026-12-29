# Reference teardown and landing page spec

Part A takes the reference design apart. Part B turns it into the UGC studio landing page. The app screen, the severity-ranked findings and the binding rules are in `layr-review.md`. Where the two files differ, `layr-review.md` wins.

**How it was measured.** The four slides were rotated upright. The page is 705 px wide in the files, so every size below is scaled ×2.04 to an assumed 1440 px design width. Expect ±3 px on boxes, ±2 px on type, ±1° on angles. Colours are sampled from compressed JPEGs: flat areas are reliable to about ±2 per channel, thin strokes (sparks, arrows) are washed out, so those are given as my best estimate and marked "est.". Font names are my judgement by eye; nothing in the files names them.

---

# Part A. The reference

## A1. Page order

Total length about 5,850 px at 1440 wide (the last watermark is cut off by the slide).

| # | Section | Height | Background | Alignment |
|---|---|---|---|---|
| 0 | Nav, inside the hero | 41 px pills, 46 px from the top | hero mesh | logo left, links centre, button right |
| 1 | Hero: headline, line, button, fan of 5 cards, watermark | ~1,026 | pastel mesh | centred |
| 2 | "Commitment": headline, line, button, 3 staggered pastel cards | ~895 | white | centred, cards left-aligned inside |
| 3 | "Global": headline, line, button, big cut-out portrait with floating items | ~1,200 | `#f9f9f9` | centred |
| 4 | "World": headline, line, button, 3 gradient feature cards | ~1,010 | white | centred, cards left-aligned inside |
| 5 | Testimonial: watermark behind one stacked card | ~585 card | white | centred |
| 6 | Closing: one tilted profile card, two avatars with bubbles | ~570 | white fading into mesh | centred |
| 7 | Footer: logo, 3 link columns, copyright, watermark | ~290 visible | pastel mesh | logo left, columns right |

Rhythm: **colour, white, grey, white, white, colour**. The mesh opens and closes the page; the middle stays nearly colourless so the photos do the work.

## A2. Grid and spacing

- Page frame 1440, side margins **95**, content width **~1,250**.
- Three-column rows: cards **394** wide, gutters **33**. That is a 12-column grid with 4-column cards.
- Text column for headline and line: ~610 max for the headline, ~505 for the line under it.
- Vertical steps seen: 87 (section top to headline), 20 to 24 (headline to line), 20 (line to button), 60 to 90 (button to objects), 82 (cards to section end), 80 (between white sections).
- Inside pastel cards: 30 px padding. Inside gradient cards: 30 px, with inner panels also at 30 px.
- Everything tidy sits on the grid. Everything playful (pills, bubbles, polaroids) is off it on purpose, within ±260 px of the headline or the portrait.

## A3. Type

Four voices, each with one job.

| Voice | Where | Size / line | Weight | Tracking | Notes |
|---|---|---|---|---|---|
| Display serif | H1 | ~66 / 76 (1.15) | medium-bold single weight | about −0.02em | High contrast, wedge serifs, discretionary ligatures (*th*, *ct*, *st*, *fi*, *ti* joined). Pure black |
| Display serif | H2 | ~56 / 67 (1.18) | same | −0.02em | Always two lines, balanced |
| Display serif | feature card H3 | ~36 / 44 | same | −0.01em | Two lines |
| Display serif | pastel card H3 | ~29 / 35 | same | −0.01em | Two lines |
| Display serif | numbers | ~42 to 46; 100+ on the testimonial | same | −0.02em | Figures are treated as headlines |
| Display serif | footer column titles, "Following" pill | ~23 | same | 0 | |
| Brush script | logo, "Follow this profile", eyebrow above a number | 18 to 32 | regular | 0 | Looks like a felt-tip hand. Never longer than three words |
| Geometric sans | body lines | ~15 to 16 / 21 to 25 | regular | 0 | Round, single-storey *a* |
| Geometric sans | nav, buttons, names on cards, bubbles | 15 to 18 | medium | 0 | |
| Ultra-condensed heavy sans | watermarks | cap height ~280 (hero), ~360 (testimonials) | black | tight | Uppercase, fills the page width edge to edge |

The recipe is **big soft serif, small quiet sans, one handwritten aside**. The size jump from headline to body is about 4:1 with nothing between, which is what makes it look editorial.

## A4. Colour

| Role | Sampled | Used for |
|---|---|---|
| Ink | `#000000` | Headlines |
| Nav text | `#1f1f1f` | Links |
| Body grey | `#828282` to `#858585` | Lines under headlines, card text |
| White | `#ffffff` | Sections, bubbles, card borders |
| Section grey | `#f9f9f9` | Section 3 |
| Nav pill | `#f1f1f1` | Nav track |
| Button | `#3e3e40` top, `#242424` bottom, `#2b2b2d` ends | All buttons |
| Accent orange | about `#f07f1c` est. (`#f17810` max in the footer mark) | Logo mark, sparks, arrow. Never a fill |
| Leaf green | `#b9d088` to `#bcd18e` | Rating pill, "Following" pill, small card |
| Pink | `#ffc0cb` | Number panel, deck card |
| Sky teal | `#b9e0e5` | Testimonial front card |
| Lavender | `#dcd6fa` | Deck card behind |
| Pastel mint card | `#f7f9f8` | Card 1 |
| Pastel peach card | `#fff6f1` | Card 2 |
| Pastel blue card | `#f2f7fb` | Card 3 |
| Spark blue | about `#3f63d8` est. | One card only |
| Spark green | about `#c3d58f` est. | One card only |
| Status dot | `#7cc55a` | "Online" |

Rule behind it: **black does the work, orange does the drawing, pastels do the grouping.** Saturated colour only arrives through photos.

## A5. Gradients

**Hero mesh**, sampled by position (x, y as % of the hero):

| | Left | Middle | Right |
|---|---|---|---|
| Top (5%) | `#f3f7f8` | `#f9f9f9` | `#ededef` |
| 40 to 48% | `#f2f3ee` | `#fcf3ec` | `#dddde7` |
| 70% | `#d6e6e5` | peach | `#ccd5da` |
| Bottom | `#dce3d3` | `#f8decd` to `#f0d6c9` | `#cdd4cd` |

So it is near-white at the top, where the text is, and gains colour downward: teal at lower left, peach at bottom centre, lavender at mid right, sage at lower right. A faint vertical seam runs through the centre and right (soft light bands).

**Footer mesh**: the same family, `#ddeae1` left, `#fde3cc` centre-left, `#f6ebd6` centre-right, `#d4dcdf` right, `#e3e3eb` upper right. It fades up to white over ~400 px.

**Card gradient**: the hero mesh in miniature. Cards 1 and 3 have it at the bottom (`#f4e2ca`, `#f8e5d6`, `#e3e4dc`, with `#fbfbfb` at the top). Card 2 is flipped, with colour at the top. That flip gives the row a wave.

## A6. Radii, borders, shadows

- Pills and buttons: fully round.
- Hero cards: ~20. Pastel cards: ~30. Gradient cards: ~18 with a ~22 inner panel. Page frame: ~20.
- **The double border** on hero cards: a ~1.5 px black line on the photo edge with a ~3 px white line outside it. It reads as a sticker or die-cut print. The closing card has the black line only; polaroids have only white (~10 px sides, ~45 px foot).
- **Button shadow** is the signature: long, soft, thrown to the lower right (about `22px 26px 34px` at 25 to 30% black) as if lit from the upper left. The button also has a lighter top edge.
- Bubble shadow: soft and centred, about `0 12px 30px` at 8%.
- Hero cards: a coloured glow under the fan, not a dark shadow.

## A7. Components

**Nav.** Logo mark (24 px) + script word. A grey track 505×41 with five links ~50 px apart. The dark button on the right is 115×41. No active state, no border.

**Dark button.** 143×51, round, 16 px label, vertical gradient, light top edge, long shadow. Label is always two words. One per section, always centred under the text.

**Rating pill.** 160×47 green pill, five black stars, rotated −6°, ~45 px left of the headline, level with its second line.

**Reaction bar.** 170×43 white pill, five emoji ~32 px apart, rotated +6°, right of the headline, level with the first line. The two pills lean outward like brackets and hold the headline between them.

**Fanned cards.** Five, each ~256×287 (about 8:9).

| Card | Rotation | Centre x (of 1440) | Centre drop vs middle card |
|---|---|---|---|
| 1 | −14° | ~311 | +67 |
| 2 | −6° | ~530 | +20 |
| 3 | +5° | ~733 | 0 |
| 4 | +12.5° | ~926 | +42 |
| 5 | +14° | ~1,128 | +102 |

Spacing is ~200 px, so cards overlap ~20%. Card 3 sits over 2, 4 over 3 and 5 over 4: the stack rises to the right. The arc is uneven, which makes it feel placed by hand. Anatomy: photo, bottom third blurred and darkened, name and age in white 18 px sans at lower left, white "Online" chip with green dot at upper left.

**Watermark word.** One or two words, full width, behind the objects, clipped by the section's bottom edge in hero and footer. In the hero it is only ~6 to 8% darker than the mesh; on white it is `#f2f2f2`.

**Pastel cards.** Three, 394×327, radius ~30. The middle one sits **156 px higher**. Logo at top, ~90 px gap, spark, two-line serif title, two-line grey text.

**Cut-out portrait.** ~577 px wide and ~770 tall, no frame, cropped by the section floor, hair overlapping the space near the button. Around it: two chat bubbles (285×~58, −4° to +4°) and three framed photos (two polaroids with like, comment and share counts, one white-edged print cut by the floor). Layers: background, portrait, polaroids and bubbles in front.

**Gradient feature cards.** 394×501. Top ~60%: a small collage (tilted photo + green profile card + script note + arrow; white panel with script eyebrow, serif number, hairline, five overlapping 58 px avatars; pink number panel with two photos breaking out of the card's top edge). Bottom: grey line first, then spark and serif title. Text above title is the reverse of section 2.

**Stacked testimonial.** Front card 531×583, teal, square to the page. Behind it a pink and a lavender card of the same size, rotated about +3° and −3°, showing as 15 to 20 px slivers. Inside: a tall photo with a black outline on the left (217 wide), and on the right a 100+ px number, the star pill, and a 9-line quote at 15 px.

**Closing.** One card 368×398 at +5°, black outline, and on either side a 141 px round avatar with a bubble covering its lower third, tilted −6° and +4°.

**Footer.** Logo (~1.4× the nav one), copyright at lower left, three columns starting at 62% of the width with ~228 px between them, 35 px line pitch, icons before the social and store links, watermark clipped at the bottom.

## A8. Hand-drawn accents

- **Spark**: three short strokes fanning from the upper-left of a title's first letter, ~26 px, 2.5 px round caps. Used on seven of eleven titles.
- **Curved arrow**: one hook with an open head, ~20×42, pointing from the script note to a card.
- **Script note** beside the arrow, like a comment on a printout.

They are always orange except one green and one blue, always attached to something, never free decoration.

## A9. Imagery

Bright editorial portraits, one strong colour per picture, faces close to the camera, direct gaze or big expression, hands in frame. Two crops only: tight portrait card, and waist-up cut-out. Pictures always break a boundary (overlap, tilt, spill out of a card).

## A10. Implied motion (the slides are still)

- Fan opens from a stacked deck on load, 60 ms apart.
- Pills and bubbles bob 4 to 8 px, slowly, out of phase.
- Cards straighten and lift on hover.
- Watermark drifts at a slower scroll speed.
- Testimonial cards shuffle.
- Sections fade up 16 to 24 px.

## A11. Responsive behaviour (inferred, no mobile design was shown)

- Under ~1,024: links move into a menu, side margins 40, rows of three become two plus one or a scroll row.
- Under ~640: H1 40 to 44, H2 34 to 36, margins 20; flanking pills move above and below the headline or disappear; the fan shows three cards or becomes a swipe row; stagger is removed; bubbles overlap the portrait's lower half.

## A12. The path it wants you to take

Promise, people, values, more people, money, someone's word, goodbye. Every section repeats the same block: headline, line, dark button, objects. The repetition makes it easy to scan, but six buttons say only "Discover More" or "Explore Now" and none says what happens next.

## A13. The DNA in seven rules

1. A soft high-contrast serif at 4× body size, two balanced lines, centred.
2. Near-white pages with a pastel mesh only at the start and the end.
3. One near-black glossy pill button with a long shadow to the lower right.
4. Calm grid, loose objects: tilt between 4° and 14°, overlap ~20%, white edges.
5. Orange pen marks: spark, arrow, three-word note.
6. Huge pale condensed words behind the objects.
7. Every section has one thing you want to touch.

If only three survive, keep 1, 3 and 4.

## A14. Weaknesses not to copy

| Problem | Evidence | What we do |
|---|---|---|
| Body grey too light | `#828282` on peach is 3.5:1, `#858585` on white 3.7:1; 4.5 is needed | `#4b4b52`, 5.3:1 or better on every surface it is used on |
| Small text | 15 px body on a 1440 page, ~11 px "Online" chips | 17 px body, 13 px minimum |
| Spark green on mint | 1.3:1 | Orange pen everywhere |
| White names on photos | Unreadable where the photo is light | Solid scrim measured at 4.5:1 or better |
| Watermark reads as noise | "SOCIAL HUB" hidden by cards, "TESTIMONIALS" loses its middle | One short word, hidden from screen readers, never carries information |
| Vague buttons | Six near-identical labels | One action: enter the key |
| Section 4 is off the grid | Its cards start 13 px left of the section 2 cards and end 15 px short of the right edge | One container |
| Text order flips | Title then text in one row, text then title in the next | Title first everywhere |
| Fake-looking proof | "40.5% USD", "4.5%", stars, the same avatar twice, another product's name in the quote | Facts from the code only |
| Nested tilt | Nearly every object leans | At most one tilted group per section; never controls or paragraphs |
| No visible focus, error or loading states | Not shown | Specified in `layr-review.md` |

---

# Part B. UGC studio landing page

**Borrowed:** the seven rules above. **Not borrowed:** their name, four-petal mark, photos, copy, or anything traced from them.

## B1. What the page must do

One reader: a shop owner who was given a key. One action: type it and enter. Second reader: someone without a key who wants to know what this is and what it costs.

The key field is **in the hero, where the reference has its "Discover More" button**. It appears once. Every other call to action is a link to it.

## B2. Fixed technical contract (already in the server)

The key gate was added to `server.mjs` and `lib/access.mjs` while this was being written. Build to it:

| Call | Result |
|---|---|
| `GET /` | `public/landing.html` |
| `GET /landing.css`, `/landing.js` | same names in `public/` |
| `GET /api/session` | `{ name, ready }`: `name` is null when signed out; `ready` is false when no key exists yet |
| `POST /api/enter` with JSON `{ key }` | `200 { name }` and a 7-day HttpOnly cookie; `401` wrong key; `429` after 10 wrong keys in a minute |
| `POST /api/leave` with JSON `{}` | signs out |
| `GET /studio` | the app, or a redirect to `/#enter` when signed out |

Only allow-listed files are served. **Fonts, `tokens.css` and any image need new entries in `server.mjs`** (details in `layr-review.md`, D2).

CSP consequences: no `style="…"` in HTML, no `<style>`, no inline script or `on…` attributes, also not inside SVG. SVG presentation attributes (`fill`, `transform`) are fine. Setting `el.style.x` from a script file works. Same-origin fonts work because `default-src 'self'` covers them.

## B3. Assets that replace the photos

1. **Presenter picture.** `app/presets/yelli-girl.jpg` was looked at: a 1280×720 sheet with a front view, a back view, and on the right half a calm, well-lit portrait on plain grey. The portrait suits this layout. Crop x 720 to 1220, y 0 to 700, resize to 480×672, export WebP under 45 KB as `public/img/presenter.webp`. Use it twice at most (hero middle card, closing card). Its colours are muted, so put it on a warm frame rather than retouching it. Caption it as an invented presenter. *This depends on the user confirming it is an invented person and may be shown publicly.* If not, use the "Talking creator" illustration.
2. **Product scenes.** Four inline SVG illustrations, flat shapes and soft gradients, one strong background colour each: a ring on a dressing table, a jar and bread, an open box with tissue, a folded shirt on a hanger. Background: ochre `#e9b44c`, sky `#8ec5d6`, pink `#ffc0cb`, leaf `#bcd38f`. No faces. Draw them as scenes with a floor line and one light direction (upper left), not as icons.
3. **Pen marks.** Two inline SVG symbols, `#spark` and `#hook`, redrawn from scratch: 2.5 px stroke, round caps, `--orange`.
4. **Logo.** Our own mark: an upright rounded rectangle (9:16, the shape of the video) in `--orange` with a small white play triangle, next to "UGC studio" in the display serif. Same mark as the favicon. No script logo: that is the reference's.

Never present an illustration as a video this app made. Each picture group has a visible caption: "Illustrations, not videos made here."

## B4. Section-by-section spec with final copy

Container 1,250 max, margins `clamp(20px, 6.6vw, 95px)`. Tokens are in `layr-review.md`, D3.

`<title>`: **UGC studio: turn a product description into a short video**
Meta description: **Paste a product description and a photo. Read the script, approve the price, and get a vertical video of 4 to 10 seconds.**
Add `<meta name="robots" content="noindex">` until the app is really hosted.

### 0. Nav
- Left: mark + "UGC studio", links to `/`.
- Centre track (46 px high): **How it works** `#how`, **Formats** `#formats`, **Cost** `#cost`, **Questions** `#questions`.
- Right, dark button 44 px high: **Enter your key** `#enter`. When signed in it becomes **Open the studio** `/studio`.
- Not sticky. Under 900 px the track is hidden (the footer repeats the links); logo and button stay.

### 1. Hero (`id="top"`)
- Spark at the H1's first letter. **H1: "Paste your product. / Get a short video."**
- Line: **"Add a description and a photo. You read the script, approve the price, and get a vertical video of 4 to 10 seconds."**
- Left pill (green, −6°, in place of the stars): **"You approve the price"**.
- Right pill (white, +6°, in place of the emoji): five one-colour line icons (ring, jar, shirt, bag, cup), decorative and hidden from screen readers.
- **Key form, `id="enter"`**, where the button was. One white pill, 520 max × 64, holding the input and the dark button. Label above it, hint below:
  - Label: **"Your access key"**
  - Button: **"Enter the studio"**
  - Hint: **"Each shop has its own key. No key yet? Ask the person who runs this studio."**
  - All states and messages: `layr-review.md`, D5.
- **Fan of five cards**, 9:16 because that is the real output shape: 208×370 at 1440. Rotations −13, −6, +4, +10, +14; centres 205 px apart; drops 70, 22, 0, 38, 96. Double border as in A6. Label at lower left, chip at upper left:

| Card | Picture | Label | Chip |
|---|---|---|---|
| 1 | ring scene | Jewellery close-up | One person |
| 2 | box scene | Unboxing | Hands only |
| 3 (middle) | presenter | Talking creator | One person |
| 4 | jar scene | Food and drink | One person |
| 5 | shirt scene | Clothing try-on | One person |

  Labels and chips match `label` and `who` in `lib/types.mjs`.
- Pen note under the fan with the hook pointing up: **"pick one, or let it choose"**.
- Caption: **"Illustrations, not videos made here. The presenter is invented."**
- Watermark, clipped at the bottom: **"YOUR PRODUCT"**.
- At 1440×900 the headline, form and the tops of the cards must all be visible. At 1280×720 the whole form must be.

### 2. What you get (white, three staggered pastel cards)
- **H2: "You stay in charge / of the video"**
- Line: **"The agents write and check. You decide what gets made."** No button.
- Cards, middle one 72 px higher (156 leaves a hole when the cards have no photos). A small line drawing at the top replaces the repeated logo:
  1. Mint, page drawing. **"A script / you can read"**. "You see every word sent to the video model. Edit it, or ask for a new one."
  2. Peach, price-tag drawing. **"A price / before the video"**. "The button shows what the video costs. It is not made until you press it."
  3. Blue, checklist drawing. **"A list to check / before posting"**. "Each format has its own list: the label, the size, the hands."

### 3. How it works (`id="how"`, grey, big centre object)
- **H2: "From one photo / to one video"**
- Line: **"Four steps. The third is yours."**
- Centre object in place of the portrait: a phone frame, 320×569, tilted 0°, showing the jar scene cropped by the section floor. Around it, two polaroids in place of the like counts, with real captions: **"Your product photo"** (−7°, left) and **"The place, drawn for you"** (+6°, right).
- The steps are a real `<ol>`, two on each side of the phone on desktop, set as white rounded cards (not tilted, they carry reading text):
  1. **Paste.** "Your product text and one to four photos."
  2. **Plan.** "The agents pick a format, draw the place and write the script."
  3. **Approve.** "You read it, change it if you like, and accept the price."
  4. **Check.** "Watch the take, go through the list, then download it."
- On phones: the list first, the phone picture after it.

### 4. Cost (`id="cost"`, white, three gradient cards, middle one flipped)
- **H2: "What one video costs"**
- Line: **"List prices on 29 December 2026, in US dollars."**
- Each card has a panel with a script eyebrow and a serif number, then title and text:
  1. White panel. *shortest* **$0.32**. Title **"A 4-second video"**. "The default length, and the cheapest take."
  2. White panel. *longest* **$0.80**. Title **"A 10-second video"**. "$0.08 for each second."
  3. Pink panel. *each picture* **$0.02**. Title **"The picture of the place"**. "Paid when you ask for the script, and again if you have it redrawn. Each place photo you add is $0.008 more."
- Under the row, full width, body size: **"Every new take is paid again. The studio has a spending limit, and nothing is made past it."**
- These come from `videoPrice` and `sheetPrice` in `lib/core.mjs`. Add a test that reads `landing.html` and fails if its prices no longer match.

### 5. Formats (`id="formats"`, white, watermark + stacked deck, replaces testimonials)
- Watermark: **"FORMATS"**.
- One front card, teal, 920 wide, with a pink card (+2.5°) and a lavender card (−2.5°) behind it.
- Left part: **H2 "Ten kinds of video"**, a very large serif **10**, and the line **"Pick one yourself, or let the studio choose from your text."**
- Right part, a two-column `<ul>` with the ten labels from `lib/types.mjs`: Hands-only demo; Clothing try-on showcase; Jewellery close-up; Unboxing; Beauty application; Food and drink; Talking creator with product; Problem then solution; Bags, shoes and accessories; ASMR product close-up (no people).
- Not interactive. Shuffling adds work and hides content.

### 6. Questions (`id="questions"`, white, 760 wide, five `<details>`)
**H2: "Before you start"**
1. **"Will my product look exactly right?"** "Not always. The video model gets your photos and is told to copy them, but it can change details. That is why every video comes with a list to check."
2. **"What does the video look like?"** "Vertical 9:16, 720p, 4 to 10 seconds."
3. **"Is the person real?"** "No. The presenter is invented and appears in every video that shows a person's face or hands."
4. **"Where do my text and photos go?"** "They are saved on the computer that runs this studio and sent to Claude and OpenRouter, which make the script, pictures and video."
5. **"Do I have to say it is AI?"** "Turn on the AI-generated label when you post. The app reminds you."

### 7. Closing (fades into the mesh)
- Tilted presenter card, 300×420, +5°, black outline. Two round product drawings with bubbles, −5° and +4°: **"Read it first"**, **"Then press make"**.
- **H2: "Got your key?"** and a dark button **"Enter your key"** linking to `#enter`.

### 8. Footer (mesh)
- Left: mark + name, and **"© 2026 UGC studio"**.
- **On this page**: How it works, Formats, Cost, Questions.
- **Made with**: Claude, Jev, Seedream 5.5, Muse Video 2 (plain text, no links).
- No social, store or legal links: those pages do not exist. Do not add placeholders.
- Watermark, clipped: **"YOUR PRODUCT"**.

## B5. Pattern map

| Reference | Here |
|---|---|
| "Discover More" ×3 | The key field once, links to it elsewhere |
| Five stars | "You approve the price" |
| Emoji bar | Five product line icons |
| People with ages, "Online" | Formats, with who is in the frame |
| Values cards | What you control |
| Laughing portrait, like counts | Phone frame and captioned inputs |
| $250.00, 40.5% | $0.32, $0.80, $0.02 |
| Quote and stars | The ten formats |
| Store and social links | Page links and the tools used |

## B6. Motion

All of it is CSS, plus one small script. Under `prefers-reduced-motion: reduce` nothing moves and everything is in its final place.

| What | How |
|---|---|
| Fan opens | From stacked to fanned, 600 ms `cubic-bezier(.2,.8,.2,1)`, 60 ms apart, once. **Final position is the CSS default**, so nothing is missing if the script fails |
| Card hover (mouse only) | Lift 10 px and straighten halfway, 200 ms |
| Fan tilt (mouse only, wide screens) | `perspective: 1200px`, up to 4° toward the pointer, one `requestAnimationFrame` per move |
| Sections | 16 px rise and fade, 400 ms, once, only for items below the fold |
| Watermark | No movement |
| Pills | No looping bob: endless motion beside a form distracts from it |
| Button | Press: down 1 px, shorter shadow |

## B7. Phone and tablet

- **900 to 1,199:** three-column rows stay, 24 px gutters; pills move to the headline's corners; steps become 2×2 under the phone picture.
- **600 to 899:** nav track hidden; pastel and price cards in one column, 560 max, no stagger; fan shows cards 2, 3, 4.
- **Under 600:** H1 40/44, H2 34/38; green pill above the H1 at −3°, white pill hidden; input and button become two full-width 52 px rows inside one 28 px rounded box; fan shows three cards at 132×235, rotations −8, 0, +8; watermark height 22vw; deck cards behind rotate 1.5° and must not cause sideways scrolling; footer one column.
- Test at 320, 375, 768, 1024, 1440, and at 200% zoom.

## B8. Which techniques apply

| Technique | Use | Why |
|---|---|---|
| CSS transforms with `perspective` | Yes | The whole reference is flat cards, rotation and overlap. This reproduces it fully |
| Layered `radial-gradient` | Yes | The mesh, with no image and no canvas |
| Inline SVG | Yes | Scenes, pen marks, logo. Sharp, small, CSP-safe |
| `IntersectionObserver` | Yes | Fade-ups |
| Layr | Yes | Run on this spec and the app, see the other file |
| Web Animations or CSS keyframes | Yes | The fan opening |
| GSAP, Lenis | No | Vendored on the earlier project (116 KB and 41 KB); nothing here needs a timeline or smooth scrolling. Lenis was unused there too |
| Three.js | **No** | See below |

**Does Three.js earn its weight? No.** On the earlier "ads harness" landing page it drew a moving 3D stage on a dark page, and the page still had to be complete without WebGL. Here the look is paper prints on a light page. Three.js would add about 750 KB of script (the copy on disk is 753 KB before compression) to draw five flat rectangles that CSS draws with sharper text, real links and no graphics card use, on a page whose one job is a text field. Shop owners will often open it on phones.

**If the user wants it anyway**, a contained version: only the fan, only on wide screens with a mouse, WebGL present and reduced motion off. Copy `three.min.js` and `LICENSE-three.txt` from `D:\claude pro\ads harness fresh-landing\site\vendor\` into `app/public/vendor/`, add an allow-list entry for it in `server.mjs`, and load `/fan3d.js` as a module after the page is idle. The CSP does not need loosening: same-origin scripts are allowed and WebGL shaders do not use `eval`. Avoid loaders that start `blob:` workers, which this CSP blocks. Keep the CSS fan underneath and hide it only after the first frame has drawn, pause when off screen, and cap the pixel ratio at 2.
