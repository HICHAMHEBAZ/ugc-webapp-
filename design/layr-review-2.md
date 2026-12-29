# Layr review 2 (29 December 2026)

Surfaces: public landing page (conversion, key login) and AI workspace (dashboard).
Playbooks: public-pages-docs, dashboards-workspaces, ai-features. Modules: UX, Design, Accessibility, AI Product, Copywriting, Performance. Depth: Standard.

## Constraints from the owner
- Landing must look like the four reference images. That overrides "add How it works / FAQ" style advice from review 1.
- Montserrat for text. Gloock (headlines) and Caveat (script notes) match the reference; downloaded with permission.
- No Three.js. Remove details a shop owner does not need.

## Findings on what was built (by priority)

| # | Surface | Finding | Fix |
|---|---|---|---|
| F1 | Landing | Layout only borrows the reference's style; sections, order and photography differ. No proof of what AI UGC looks like (drawings and one still). | Rebuild section by section after the reference. Real X videos in the card slots. |
| F2 | Landing | Videos from other people could read as this studio's own output or as customers. | Every card shows the creator's @handle and links to the post. One line says they were not made here. No stars, ratings, earnings or quotes about this product. |
| F3 | Landing | 12+ video slots can stall the page. | Short silent 480px loops, posters first, play only while on screen, no autoplay with reduced motion, a pause button. |
| F4 | Dashboard | One long column mixes input, script, pictures, history and rules; the next step gets lost. | App shell: side rail (New video, Videos) and one stage that shows only the current step. |
| F5 | Dashboard | Noise a shop owner cannot act on: studio spend, idea line, layout and measurements, rules learned, raw script shown as a form. | Remove spend, idea, measurements and rules from view. Raw script stays behind "Edit the script". |
| F6 | Dashboard | Waiting is a pulsing grey box with one line of text. | Writing: typed-out lines and step list. Generating: a 9:16 frame with moving light, the current step and elapsed time. |

## Keep (hard gates)
- One primary action per screen, with the price on any paid button.
- "May have been billed" and unknown-status choices.
- Checks before posting and the AI label reminder.
- Field errors, focus handling, key re-entry dialog, reduced motion.
- Where text and photos are sent.
