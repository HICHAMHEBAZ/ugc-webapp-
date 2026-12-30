# Layr review 6: studio on the Astryx neutral theme (31 December 2026)

Change: the studio uses the tokens and Figtree font of `@astryxdesign/theme-neutral` 0.7.36 (`app/public/astryx.css`).
No React components (Astryx Core needs React 19 and a build step). Landing page unchanged.
Kept from the studio's own rules: 44px targets, 3:1 field edges (darker than the theme's control border), orange logo.

Playbooks: dashboards-workspaces, forms-settings. Scope: Design, UX, Accessibility, QA. Depth: Standard.

Checked in demo mode: 1440, 375 and 320px; empty form error, waiting, ready, and server-unreachable states;
no horizontal overflow; script screen scanned for text contrast under 4.5:1 and targets under 44px (none found);
focus ring after Tab. 261 tests pass. No paid call.
Not checked: screen reader, full keyboard-only run, Safari, Firefox, a real phone.

| Main scorecard | Score | Dashboard scorecard | Score |
|---|---|---|---|
| UX clarity and task fit | 13/15 | Information hierarchy | 13/15 |
| Flow and friction | 12/15 | Scan path and task fit | 13/15 |
| Visual design and hierarchy | 13/15 | Data state coverage | 13/15 |
| Accessibility | 13/15 | Interaction and feedback | 13/15 |
| Trust, safety, privacy | 9/10 | Accessibility and keyboard | 8/10 |
| Action strength | 9/10 | Performance and stability | 9/10 |
| Content and copy | 9/10 | Permission and risk clarity | 8/10 |
| Technical quality and QA | 8/10 | Responsive and QA readiness | 8/10 |
| **Total** | **86, pass** | **Total** | **85, pass (at the line)** |

Still open: eleven "Kind of video" cards are a long list on a phone; the length control starts below the fold at 900px
height; the checks above that were not run.
