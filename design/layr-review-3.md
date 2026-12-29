# Layr review 3: landing page and studio (29 December 2026)

Run: Layr, Scope UX, Design, Accessibility, Copywriting, CRO, SEO, Performance, AI Product. Depth Standard.
Playbooks: public-pages-docs, dashboards-workspaces, ai-features.
Evidence: both pages in demo mode at 1440x900 and 375x812. Not tested: screen reader, keyboard only, Safari, Firefox.

## Scores (pass is 85)

| Page | Score | What holds it down |
|---|---|---|
| Landing `/` | 68 | No result of your own to show, no way to get a key, light grey text, thin metadata |
| Studio `/studio` | 77 | No per-shop spend, header crowds the phone screen, filming style is hidden |

Scores are my judgment against the Layr scorecards, not a measurement.

## One logic for both pages
The studio already runs in four steps: **Product → Script → Video → Check**. Make the landing page promise those
same four steps, with the same names and the same order, so a visitor has seen the studio before entering it.

| Step | Landing shows | Studio does | Element that links them |
|---|---|---|---|
| Product | A sample product photo and 3 lines of text | Upload and description | "Try the sample product" button in the studio |
| Script | A short real script, cut to 3 beats | Read, edit, approve price | Same card design on both |
| Video | The video that came out of that script | Make the video | Same 9:16 frame and waiting animation |
| Check | The three checks: label, size, hands | Check list and rating | Same three icons |

Ten formats: each format card on the landing page should open the studio with that format already chosen
(`/studio?type=unboxing`), and each needs one thumbnail used in both places.

## Landing page, in order of value
1. **Your own proof.** One strip: photo in → script → video out. Make 3 (mug, cream jar, bag). About $0.32 to $0.80 each.
2. **Replace the other creators' videos with your own renders** before the page is public. You have no permission on record
   to republish them, and the footer list is now gone, so the small @handles are the main credit left.
3. **A way to get a key.** "No key yet?" currently ends in nothing. Add your WhatsApp or email.
4. **Contrast.** The intro grey `#828282` on white is about 3.8:1; text this size needs 4.5:1. Use `#6b6b6b`.
5. **Four-step strip** (table above), in place of one of the three "commitment" cards' repeated logos and sentences.
6. **Short FAQ** (keep it below the reference sections): How long? What does it cost? Who owns the video? What happens to my photos? Is it labelled as AI?
7. **Privacy and terms page**, linked in the footer under "Your data".
8. **Metadata:** canonical link, Open Graph title, description and a 1200x630 image, apple-touch-icon.
9. **Targets:** footer and credit links are 16 to 34 px high; give them 44 px on touch.
10. **Phone:** the floating "Pause videos" button covers text. Put it on the video strip.
11. **Weight:** about 2 MB on first load. Load posters first and videos after the hero is visible.

## Studio, in order of value
1. **Show the filming style Jev picked**, one line on the Script step: "Filming style: Warmth behind · Try another".
   Today the choice is invisible and cannot be changed.
2. **Sample product button** on the empty form, so a first visit shows a full run without typing.
3. **Spend per shop:** "You have used $1.20 of $5". The cap is shared by every key today.
4. **Phone header:** logo, name, Sign out and history take about 200 px. Move history behind a "Your videos" button.
5. **Empty thumbnail:** a product icon instead of a black square.
6. **Page heading:** the `h1` is the logo. Make the current task the `h1`.
7. **Download and caption:** on the done screen, a download button and a ready post caption with the AI label.
8. **Rating feeds the bank:** store the pattern id with each rating, then drop patterns that keep getting "bad".

## Assets to produce
| Asset | Count | Where |
|---|---|---|
| Sample product photos (yours) | 3 | Proof strip, sample button |
| Videos rendered in this studio | 3 to 5 | Hero fan, examples |
| Format thumbnails | 10 | Format cards, format picker |
| Social share image 1200x630 | 1 | Metadata |
| apple-touch-icon 180x180 | 1 | Metadata |
| Placeholder thumbnail (SVG) | 1 | History |
| Check icons: label, size, hands | 3 | Both pages |

## Keep
One primary action per screen, price on the paid button, script approval, the AI label reminder, reduced motion, pause control.
