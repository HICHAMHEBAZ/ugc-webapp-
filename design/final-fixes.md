# Final fix list (30 December 2026)

Judged with the Layr scorecards (public-pages-docs, dashboards-workspaces) and the Impeccable audit and craft floor,
on the demo at 1440x900 and 375x812. The Impeccable detector binary was not run. Not tested: screen reader,
keyboard only, Safari, Firefox, real phone.

Scores are judgment, not measurement. Before these fixes: landing 84, studio 82. Impeccable audit: 15/20.

Rules for whoever applies this: no inline styles or scripts (CSP), no new libraries or files to serve, light theme,
plain copy without exclamation marks, the landing page keeps following design/reference/*.jpg, every element id
that app.js or landing.js reads stays, `node --test` in app/ stays green.

| # | Where | Finding | Fix |
|---|---|---|---|
| 1 | Landing, phone (<760px) | The fixed "Pause videos" pill covers headings and footer text | Make it a 44x44 round button with a CSS-drawn pause or play shape. Keep the text for screen readers |
| 2 | Landing, phone | Card chips are 10px and card names 11px | At least 12px below 760px |
| 3 | Both | Logo link is 19 to 30px high on the landing page | min-height 44px |
| 4 | Studio | `summary` rows are 41px | min-height 44px |
| 5 | Studio, phone | "Make my script · no image cost" wraps to two lines at 375px | Less side padding, 15px type below 640px |
| 6 | Studio, phone | Header takes about 250px before the task starts | Below 860px: logo, New video and Sign out on one row (hide the name), history strip below with 32px thumbnails. Aim for 130px or less. Nothing may overflow at 320px |
| 7 | Landing, phone | The three commitment cards repeat the logo and leave a gap | Below 760px hide the card logo and remove the min-height |
| 8 | Studio | The "Auto" description starts lower case | Capital letter |
| 9 | Studio | The page `h1` is the logo, not the task | Rail logo becomes `<p class="brand">`, "What are you selling?" becomes `h1` (keep id="h1"). Both must look exactly as before |
