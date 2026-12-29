# Layr review and build decisions

Read after `teardown.md`. Part 1 is what is wrong today. Part 2 (D1 to D12) is what the builder must do. Where the two files differ, this one wins.

**Run settings.** Scope: Auto. Depth: Deep. Surfaces: landing page, key gate, AI generation workspace.
**Playbooks:** `ai-features` (the app), `public-pages-docs` (landing), `signup-onboarding` (key gate).
**Modules:** UX, Design, Accessibility, Security, AI Product, Copywriting, CRO, Performance.
**Methods (14):** contrast-minimums, error-identification, focus-management, reduced-motion, auth-session-safety, rate-limiting, progressive-disclosure, form-conversion, social-proof, human-control, error-message-copy, state-design, asset-optimization, imagery-art-direction.

**Evidence.** The app was run in demo mode on a spare port with its own temporary data, and a job was taken from an empty form to a finished demo take at 1280×900. The page height and panel position were also measured at 375×812. Line references are to `public/app.js`, `server.mjs`, `lib/studio.mjs` as of 29 December 2026. Not tested: a real (paid) run, a screen reader, Safari, Firefox.

---

# Part 1. Findings

## High

**H1. "Redo" on the place picture spends money without saying so, and throws away the script.**
`sheetCard()` shows a plain "Redo" link. In a real run it reserves `sheetPrice(...)` ($0.02 to $0.044) and `makeSheet()` sets `job.script = { status: 'none' }`, so any edits are lost and the script is written again. The same applies to "Try again" on a failed picture (new charge). Breaks human-control: paid and destructive actions must say so. Fix: D8.

**H2. The finished video sits below a button that pays for another one.**
Order in the result panel: picture sheets, script, **"Make another take"** (the primary style), then the video. At 1280×900 the video starts at y = 885, so the user sees "Your video is ready" and a pay button, but no video. Fix: D6, state *done*.

**H3. The approval is hidden inside a scrolling panel.**
With a script ready, the panel holds 1,290 px of content in an 866 px box with its own scrollbar, and the approve button is at y = 1,211. The status says "Read the script, then approve the video" with nothing on screen to approve. Fix: D6, remove the inner scroll and pin the approve bar.

**H4. Form errors appear far from the form.**
Submitting without a photo writes "Add a photo of the product…" into the other column. On a phone that column starts at 996 px, below the form, and the page does not scroll on failure, so the button seems to do nothing. Disabling the button also drops keyboard focus to `<body>`. Fix: D7.

**H5. When the session ends, the user is stuck.**
Sessions live in memory, so every server restart signs everyone out. After sign-out, pressing a button prints "Enter your access key." in the panel, with no field, no link, and all buttons still active. If a job is running, `follow()` also keeps asking every second for ever. Fix: D5, "Session ended inside the app".

**H6. The app promises more than it can.**
"The video copies the product from these. Nothing about it is made up." The README says how well Muse keeps a product unchanged is unknown, and the app's own list asks the user to check for changes. Fix: D9 copy.

**H7. One key can spend everyone's money.**
The cap and the "Spent $x of $y" figure belong to the whole studio, not to the key. Each shop sees the total of all shops and reads it as its own. Interface fix: say "Studio spend" (D9). A limit per key is a product decision for the user, listed at the end.

## Medium

**M1. Known gaps are folded away before the approval.** "Unresolved (3)" is closed by default, yet it holds things like "No size given, so the scale may be wrong". Show them open next to the price.

**M2. The script is hard to read.** A real one is 8,500 to 10,000 characters in a 12-row monospace box. Approval of text nobody can read is not control. Add a short readable summary above it (D8).

**M3. Every redraw resets the panel.** `draw()` replaces all of `#result`. Pressing "Good to post" restarts the video, clears the ticked checks and drops focus. Fix: D8.

**M4. Internal words on screen.** "Sheets", "Yelli girl sheet", "orchestrator", "agents", "Jev, Seedream, Muse", "Unresolved", "What the writer has learned from mistakes". Fix: D9.

**M5. No sense of place.** Four stages exist (product, script, video, check) but only one status sentence changes. Add a stepper (D6).

**M6. No name and no way out.** With keys, the app must show whose key is in use and offer sign-out.

**M7. The wrong-key limit is shared by everyone.** `access.enter()` counts wrong keys in one list. Ten bad guesses by one visitor lock out all shops for a minute, including those with the right key. Harmless on one computer, a problem once hosted.

**M8. The look has two themes, the reference has one.** The current CSS has an automatic dark theme. The new design depends on light paper. Decision D3: light only.

## Low

- **L1.** Photo remove buttons are 28×28; the minimum is 40, or 44 for touch.
- **L2.** Choosing an earlier video or a new script can discard unsaved script edits without asking.
- **L3.** `say()` rewrites the live region every second while a job runs. Only write when the text changes.
- **L4.** Descriptions can be Arabic or Darija, but the fields are always left-to-right.
- **L5.** Jobs saved before keys existed are visible to every key. This is deliberate in the code, but worth clearing before shops are invited.
- **L6.** Result blocks have no headings, so screen reader users cannot jump between them.

## Already good, keep it

The price on the approve button; the server-side approval key; the "unknown, may have been billed" state with a free re-check; upload by click, drop or paste; labels on every field; visible focus; colour contrast (6.4:1 or better on the pairs checked); no sideways scrolling at 375 px; the spending cap; the reminder to turn on the AI label.

## Findings on the landing design (all settled in `teardown.md`, Part B)

| Risk in the reference | Severity if copied | Settled by |
|---|---|---|
| Six vague buttons, no real action | High | One key form, links to it |
| Stars, percentages, quotes | High (false proof) | Facts from the code |
| Grey text at 3.5:1 | High | D3 tokens |
| Moving objects beside a form | Medium | No looping motion |
| Pictures that look like results | Medium | Visible "illustrations" caption |
| Four font families | Medium (Layr allows two) | D4 |

## Score

**Current app: 60/100, fail (85 needed).** UX and task fit 9/15, flow 8/15, visual hierarchy 9/15, accessibility 10/15, trust and safety 5/10, action strength 5/10, copy 6/10, technical 8/10. Hard gates failed: errors identifiable and recoverable (H4, H5), sensitive actions clear (H1), primary action visually dominant (H2, H3), honest about uncertainty (H6).

**Landing page: not scored.** Layr scores built pages, not intentions. Score it after the build with the checks in D12. Target for both: 85.

---

# Part 2. Decisions the builder must follow

## D1. Files

| File | Job |
|---|---|
| `public/landing.html`, `landing.css`, `landing.js` | Landing page (names fixed by the server) |
| `public/tokens.css` | Variables, `@font-face`, reset, buttons, inputs, focus. Loaded first by both pages |
| `public/index.html`, `style.css`, `app.js` | The app, restyled in place |
| `public/fonts/`, `public/img/` | Self-hosted files with their licence texts |

No framework, no build step, no CDN. Do not touch `lib/`. Backups of the originals are in `design/backup/`.

## D2. Server changes needed

`server.mjs` serves only listed files, so without these the new files return 404:
- Add `/tokens.css` to `STATIC` (it is served to signed-out and signed-in visitors alike).
- Add a small map for fonts and images, checked **before** the key check, with full types: `font/woff2`, `image/webp`. List each file by name; never serve a folder by path.
- Leave the CSP as it is. It already allows same-origin fonts.
- Add a test that a signed-out visitor gets 200 for each of these and still gets 401 for `/api/config`.

## D3. Tokens

Light only: set `color-scheme: light` and remove the dark block from `style.css`.

```css
:root {
  color-scheme: light;
  /* surfaces */
  --paper: #ffffff;  --paper-2: #f7f7f8;  --track: #f1f1f3;
  --mint: #f3f8f5;   --peach: #fff6f1;    --sky: #f1f6fb;
  /* solid pastels: ink text only */
  --leaf: #bcd38f;   --pink: #ffc0cb;     --teal: #b9e0e5;  --lav: #dcd6fa;
  /* text */
  --ink: #111113;    --text: #4b4b52;     --muted: #5f5f67;
  /* lines */
  --line: #e4e4e8;   --field: #85858e;
  /* pen: drawings only, never text or fills behind text */
  --orange: #e07a1f;
  /* meaning */
  --focus: #2f56d6;  --bad: #a3162a;      --bad-bg: #fff0f1;
  --ok: #2f6b1f;     --warn-bg: #fff4d6;
  /* button */
  --btn-top: #3e3e42; --btn-bottom: #1c1c1f;
  /* shape */
  --r-s: 12px; --r-m: 20px; --r-l: 28px; --r-full: 999px;
  /* shadow */
  --sh-btn: 14px 20px 30px -8px rgb(17 17 19 / .30), inset 0 1px 0 rgb(255 255 255 / .16);
  --sh-card: 0 12px 30px rgb(17 17 19 / .08);
  /* space: 4 8 12 16 24 32 48 64 80 96 */
  --serif: "Gloock", "Iowan Old Style", Georgia, serif;
  --sans: "Plus Jakarta Sans", system-ui, "Segoe UI", sans-serif;
  --pen: "Caveat", "Segoe Print", cursive;
  --huge: Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif;
}
```

**Measured contrast.** Follow the "allowed on" column; the gaps are real failures.

| Colour | On white | Worst allowed surface | Allowed on |
|---|---|---|---|
| `--ink` | 18.9 | 11.5 (leaf) | Everything |
| `--text` | 8.7 | 5.3 (leaf) | Everything, including the mesh |
| `--muted` | 6.3 | 5.6 (track) | White, greys, mint, peach, sky. **Not** the mesh (4.2 at its darkest) or solid pastels |
| `--bad` | 7.8 | 7.0 (`--bad-bg`) | White, `--bad-bg` |
| `--ok` | 6.5 | 5.9 (sky) | White, greys, mint, peach, sky |
| `--focus` | 6.1 | 3.8 (leaf) | Rings anywhere (3 needed) |
| `--field` | 3.7 | 3.4 (sky) | Input borders on light surfaces, with a white fill inside |
| `--orange` | 3.0 | n/a | Drawings only. It fails for text everywhere |
| White on button | 10.7 to 17 | | Button label |

**Mesh** (hero and footer), text zone kept nearly white:

```css
.mesh { background:
  radial-gradient(60% 55% at 50% 100%, #f8decd 0, transparent 70%),
  radial-gradient(45% 60% at 0% 85%, #d3e6e5 0, transparent 70%),
  radial-gradient(45% 60% at 100% 55%, #dddde7 0, transparent 70%),
  radial-gradient(40% 45% at 100% 100%, #cdd4cd 0, transparent 70%),
  #fafafa; }
```
In the app, use the mesh only behind the header and on the empty result panel. Never behind paragraphs or fields.

## D4. Type

- **Serif: Gloock** (one weight; the closest free match I know of to the reference). **Sans: Plus Jakarta Sans**, variable 200 to 800, already on this computer at `D:\claude pro\ads harness fresh-landing\site\fonts\PlusJakartaSans-latin.woff2` (27 KB) with its open licence file: copy both. **Pen: Caveat**, landing page only.
- Gloock and Caveat are not on this computer. They need a download the user agrees to (`@fontsource/gloock` and `@fontsource/caveat` on npm, or Google Fonts). Check the licence file that comes with each. **Until then the fallbacks apply and the build must look right with Georgia.**
- Watermarks use the system stack `--huge`. It is decoration, so no font is loaded for it.
- Layr allows two families. The pen face is an exception: landing only, at most five short notes, never needed to understand anything.
- Preload the serif and sans, `font-display: swap`. Keep font files under 100 KB in total.
- The Jakarta file has no "→" character. Draw arrows as SVG.

| Style | Size / line | Use |
|---|---|---|
| Display | `clamp(40px, 4.6vw, 66px)` / 1.14, −0.02em | Landing H1 |
| H2 | `clamp(34px, 3.9vw, 56px)` / 1.18, −0.02em | Landing sections |
| Title | `clamp(26px, 2.2vw, 32px)` / 1.2 | App panel titles, landing cards |
| Figure | 44 / 1.1 | Prices |
| Body | 17 / 1.55 | Landing |
| UI | 16 / 1.5, 500 to 600 for labels | App, all inputs (16 stops iOS zooming in) |
| Small | 14 / 1.45; never below 13 | Hints, chips |

Serif is for headings and prices only, never for labels, buttons or running text. Use `text-wrap: balance` on headings.

## D5. The key gate

**Markup.** A real form with a visible label, `id="enter"`, `method="post"`, `action="/api/enter"`. The method matters: without it, a page whose script failed would put the key in the address bar. Input: `id="key"`, `name="key"`, `type="password"`, `autocomplete="current-password"`, `autocapitalize="off"`, `spellcheck="false"`, `required`, `aria-describedby="key-hint key-error"`. Next to it a 44 px "Show" button (`type="button"`, `aria-pressed`, changes to "Hide"). Allow paste. Do not check the key's shape: demo keys look different from real ones. Use `novalidate` and show our own messages. `<noscript>`: "This page needs JavaScript to check your key."

The error element is in the page from the start, empty, with `role="alert"`.

| State | What happens | Text |
|---|---|---|
| Loading | Form is usable at once; `/api/session` runs in the background and never blocks it | |
| Not signed in | Form. If the address ends in `#enter`, focus the field | |
| Already signed in | Replace the form with one dark link and one text button, unless the user has started typing | "Continue as {name}" and "Use another key" |
| No keys exist (`ready: false`) | Form stays, notice above it | "No keys have been made yet. If you run this studio, make one with: npm run key -- "Shop name"" |
| Empty submit | Focus the field, no request | "Type your access key first." |
| Checking | Button keeps its width and gets `aria-disabled="true"`; ignore more submits; field `readonly`. Do not use `disabled`, it drops focus | "Checking…" |
| Wrong key (401) | Keep the text, select it, focus it, `aria-invalid="true"` | "That key is not recognised. Check it and try again." |
| Too many (429) | Keep the text, re-enable after 60 s | "Too many wrong keys. Wait a minute and try again." |
| No answer | Keep the text | "The studio did not answer. Check that it is running, then try again." |
| Anything else | Keep the text | "Something went wrong on our side. Try again." |
| Right key | `location.assign('/studio')` | "Opening the studio…" |

Clear `aria-invalid` and the message on the next keystroke. Never put the key in a URL, `localStorage`, the console or an error message. Show `name` with `textContent`.

**Session ended inside the app.** In `app.js`, any 401 opens one `<dialog id="relock">` with the same field: title "Your session ended", text "Type your key to carry on. What you wrote is still here." On success close it and stay on the page. Then:
- Stop the polling timer on a 401; start it again after the key is accepted.
- **Never repeat the failed action by itself.** It may have been a payment. The user presses the button again.
- If a different key was used (compare `name`), clear the open job: it belongs to the other key.

**Sign out.** App header: "{name}" and a "Sign out" button, which calls `POST /api/leave` and then goes to `/`.

## D6. App screen layout

Set `document.body.dataset.phase` in `draw()` and lay out from CSS.

| Phase | When | Step shown |
|---|---|---|
| `empty` | no job | 1 Product |
| `blocked` | the reading failed, or the photo does not show the product | 1 Product |
| `working` | reading, planning, drawing or writing | 2 Script |
| `review` | script ready or failed, a picture failed, video failed or unknown | 2 Script |
| `rendering` | video submitting or rendering | 3 Video |
| `done` | video finished | 4 Check |

**Header.** Mark and name (serif) at left; a pale track in the middle with the stepper **Product, Script, Video, Check** as an `<ol>` with `aria-current="step"`; at right the spend line, key name and "Sign out". The stepper shows progress, it is not navigation: no links. No percentages; the app does not know them.

**Main.** Container 1,200.
- `empty`: two columns, brief 7 parts, side panel 5. The side panel is a mesh card with the status line, "What happens next" as three short lines, and Earlier videos.
- every other phase: the brief folds into a `<details>` summary ("Handmade olive wood spoon… · 1 photo") above the result, with a **"New video"** button. The result takes the full width, max 1,040.
- `.stage` loses `position: sticky`, `max-height` and `overflow`. One page scroll, no inner scroll except the script box.
- Under 900 px: one column in the same order.

**Order inside the result.** Change the order in which `draw()` pushes blocks, not CSS `order`, so keyboard and reading order match.

- **review:** idea and format chips; "Still unknown" (open); alerts; what happens in the video; full script (`<details>`, open only when something must be fixed); the pictures, two side by side at ≤ 360 px; then the **approve bar**, `position: sticky; bottom: 0`, white with a top line, holding "4 s · 720p · 9:16" and the dark button "Make the video · $0.32". When approval is blocked, the bar says why: "Fix the points above first" or "Save your changes first".
- **rendering:** the 9:16 placeholder in the middle and the status line; everything else folded.
- **done:** two columns: video at left (300 to 340 wide, black outline, white edge); at right the check list, "Good to post" and "Not right", the note field **above** those two buttons, then "Download" as the dark button. "Make another take · $0.32" is a plain outlined button at the very end, with "This is paid again."
- Earlier videos and lessons stay at the bottom, folded.

**One dark button per phase:** Make my script (`empty`), none (`working`, `rendering`), Make the video (`review`), Download (`done`).

**How much of the landing look goes in.** Same tokens, serif titles, dark button, track, pastel cards, double-edged video frame. One spark, beside the status line in `done`. No tilt, no watermark, no pen notes, no floating pills: this is a work screen.

## D7. Form behaviour

- Before sending, check in this order: description empty ("Paste the product description."), no photo ("Add at least one photo of the product."). Put the message under the field it is about, with `role="alert"`, `aria-invalid` on that input, and move focus there.
- Upload errors ("At most 4 photos there.", "Could not read…") appear inside that drop area, not in the result panel.
- Server errors on submit appear directly above `#start`.
- Use `aria-disabled` while sending, keep focus on the button, label "Saving…".
- Everything typed survives every error.
- `dir="auto"` on the description, the free-text fields, the script box, and the idea and product names in results.
- Drop area states: rest (dashed `--field`), hover, dragging over (`--sky` fill, solid `--focus` border), focus ring on the whole area, full (max reached: say so and hide the prompt).

## D8. Allowed changes to `app.js`

Keep every request, payload and rule. These changes are needed:

1. `phase(job)` and `body.dataset.phase` (D6).
2. Block order in `draw()` (D6).
3. 401 handling, sign out, name (D5).
4. **Prices on paid picture actions.** Label "Redraw the place · $0.02", using `config.prices.sheet[job.photos.environment.length]`, shown only when `config.demo === 'none'`; otherwise "Redraw the place". Below it: "The script is written again for the new picture." If the script box has unsaved edits, ask first.
5. **Readable summary** under "What happens in the video": from the script text, take the lines that match `0s to 1.3s: …` as an ordered list, and the quoted spoken line if there is one. Built with `textContent`. If nothing matches, leave the block out.
6. **Do not rebuild what has not changed.** Keep the `<video>` element when its `src` is the same, keep ticked checks by job and video file, keep open/closed state of `<details>`, and restore focus to the button that was pressed.
7. `say()` writes only when the text changes.
8. `newVideo()`: clear the timer, `job = null`, `drawn = ''`, empty `#result`, phase `empty`, focus the description. The running job continues on the server and stays in Earlier videos.
9. Field-level errors (D7).
10. Ask before throwing away unsaved script edits (new script, other job, new video).

### Do not break: what `app.js` reads

| Kind | Names |
|---|---|
| ids | `money`, `banner`, `brief` (the form), `types`, `needs`, `start`, `status`, `result`, `lessons` (with a `ul` inside), `history` (with a `ul` inside) |
| ids made by the script | `prompt` |
| ids tied to labels in the HTML | `h1`, `f-product`, `f-character`, `f-environment`, `langs` |
| form field names | `description`, `seconds`, `language`, `character`, `environment`, `direction`, `type` (radios made by the script) |
| structure | `.drop[data-group][data-max]` for `product`, `character`, `environment`; the file input must be the **first** `input` inside; a `.thumbs` list inside each |
| must exist even if hidden | `.drop[data-group="character"]`: the script hides it at start and would crash without it |
| classes toggled | `.over` on `.drop`, `.bad` on `#status`; `.stage` is scrolled into view |
| elements whose whole text is replaced | `#start`, `#money`, `#banner`, `#status`: put icons in CSS or a sibling, not inside |
| classes on generated blocks | `sheet` + state, `skeleton`, `tall`, `phone`, `sheets`, `plan`, `actions`, `alert`, `hint`, `link`, `primary`, `button`, `checklist`, `check`, `type`, `x` |
| global rule | `[hidden] { display: none !important; }` |
| behaviour | `#lessons` loads on its `toggle` event, so it stays a `<details>` |

The file is an ES module with top-level `await`: one missing id stops the whole app.

## D9. Copy

Plain words, no exclamation marks, buttons say what happens.

| Now | Use |
|---|---|
| Paste your product | What are you selling? |
| Paste the text from your shop page (placeholder) | Keep, plus a hint under the label: "Size, material and price help. Leave out shipping text." |
| Add product photos (required) / "Nothing about it is made up." | "Product photos (at least one)" / "The video model is told to copy your product from these. You check the result." |
| Change what the agents choose (optional) | More choices (optional) |
| Make my script · about $0.02 | Keep: it is honest |
| Your text and photos are saved on this computer… | "Your text and photos are saved on the computer that runs this studio and sent to Claude and OpenRouter to make the video." |
| Spent $0.00 of $5.00 limit | Studio spend: $0.00 of $5.00 |
| The orchestrator is planning the video… | Planning the video… |
| The agents are drawing the sheets… | Drawing the place… |
| Check the sheets. | A picture needs your attention. |
| Yelli girl sheet / Character sheet / Place sheet | The presenter / The presenter / The place |
| Format chosen by Claude (or Jev) | Format picked from your text |
| Unresolved (3) | Still unknown (3) |
| Script sent to the video model | Full script |
| Write a new one | Write a new script |
| What the writer has learned from mistakes | Rules learned from earlier mistakes |
| Reading… | Reading your description… |
| Empty Earlier videos (nothing shown) | "No videos yet. Your first one will be listed here." |

Keep word for word: the "It may have been billed" messages, "Check again (free)", and "Turn on the AI-generated label when you post it."

## D10. Component states

| Component | Rest | Hover | Pressed | Focus | Busy | Off |
|---|---|---|---|---|---|---|
| Dark button (48 high, 56 for the main one) | gradient, `--sh-btn` | up 1 px | down 1 px, short shadow | 3 px `--focus` ring, 3 px gap | label changes, same width | `--line` fill, `--muted` text (5.0:1), reason beside it |
| Outlined button (44) | white, 1 px `--field` | `--track` fill | darker border | same ring | same | same |
| Text button (44 tall hit area) | underlined ink | thicker underline | | same ring | | `--muted` |
| Input (48) | white, 1 px `--field`, `--r-s` | ink border | | ring | `readonly`, `--track` fill | |
| Input with error | 2 px `--bad` border + icon + text | | | ring stays blue | | |
| Format choice | white card, 1 px `--line` | `--field` border | | ring | | chosen: 2 px ink border, `--leaf` tick chip, not colour alone |
| Remove photo | 28 px circle drawn, **44 px hit area** | ink fill | | ring | | |
| Alert | `--bad-bg`, `--bad` title, ink text | | | | | |
| Notice (demo mode, unknowns) | `--warn-bg`, ink text | | | | | |

The mesh and pastels never signal state.

## D11. Accessibility and performance limits

- One `h1` per page. App: the `h1` is the product name line in the header area; `h2` for What are you selling?, Result, Pictures, Script, Check, Earlier videos.
- Skip link to `#main` on both pages. Landing uses `header`, `nav`, `main`, `footer`.
- Keyboard order on the landing: logo, links, header button, key field, Show, Enter the studio.
- Watermarks, pen marks, fan and mesh: `aria-hidden="true"`; the watermark text comes from CSS `content` or `aria-hidden` markup.
- When the phase changes after a user's action, move focus to the result heading (`tabindex="-1"`); never while they are typing.
- Text must hold at 200% zoom and 320 px wide with no sideways scrolling; clip the fan with `overflow-x: clip` on its section.
- Reduced motion: the skeleton pulse stops too, and still reads as busy because of its text.
- Landing budget, before compression: HTML + CSS + JS under 90 KB, fonts under 100, images under 60, no library. Give images `width` and `height`. No layout shift when `/api/session` answers: both versions of the form have the same height.

## D12. Checks before calling it done

1. `npm test` passes, plus the new tests for prices (`teardown.md` B4.4) and public files (D2).
2. `npm run demo`: wrong key, empty key, right key, sign out, `/studio` signed out goes to the field, and the field has focus.
3. Whole demo job at 1440, 1024, 768 and 375 wide: approve bar visible in `review`, video visible first in `done`.
4. Restart the server mid-job, press a button, re-enter the key: text is still there and nothing was sent twice.
5. Submit with no photo on a phone: the message is on screen.
6. Keyboard only, from the landing page to the download button.
7. Browser console: no CSP errors on either page.
8. Search the new files for the reference's name and for invented numbers.
9. Score both pages with Layr's scorecard, with evidence. Fix until 85.

---

# Needs the user's decision

1. **Is the presenter ("Yelli girl") an invented person, and may she be shown on a public page?** The files suggest she is, but do not say so outright. Default: use her, captioned as invented; do not publish the page until confirmed.
2. **Download two free fonts (Gloock, Caveat)?** Default: build with the fallbacks, add them on a yes.
3. **Show raw provider prices to shops?** They are the real costs, as asked. If shops will pay the user a different price, the Cost section must change.
4. **Is this going online?** Today the server answers only on this computer, so the landing page is "public" in design only. Hosting needs, at least: allowing the real address, HTTPS with a `Secure` cookie, a wrong-key limit per visitor, an Anthropic API key in place of the Claude sign-in, and durable storage.
5. **A spending limit per key?** Today one shop can use up the limit for all.
6. **How does someone without a key reach you?** The hint says "Ask the person who runs this studio". An address or phone number would be better.
