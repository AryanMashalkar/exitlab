# Phase 3 handoff: the ExitLab workbench

Status: built and checked in headless Chrome. Phase 4 (outside testers, deployment, video) has not been started.
`sim/engine.js`, `sim/presets.js` and `sim/optimizer.js` were not touched in this phase.

Run it with `node serve.js` and open http://localhost:8080.

## 1. Skills used, and what they caught

- `impeccable` context load, then `.impeccable.md` written before any HTML or CSS (Operate mode, drafting-paper world, crush colour scale, accessibility rules). IBM Plex Sans and Mono were fetched with `font-fetch` and are served from `ui/fonts`, so nothing loads from outside the app.
- `impeccable` detector, run on the finished files. First run found three warnings, all fixed; the last run returns `[]`.
  - Cream page background flagged as a default "tasteful" AI surface. Moved to a cool slate paper (`#edf0f2`, panel `#f8fafb`) and matched the canvas colours in `ui/renderer.js`.
  - Pressed 1x/2x/4x button turned near-white on hover (1.2:1). Hover now keeps the dark fill.
  - The proof-chart SVG sat flush against its frame. Added inset.
  - `--scope type` and `--scope layout` both return `[]`.
- audit pass (accessibility, responsive, contrast). My own computed-contrast script over every visible text node found one failure: the disabled "Remove" button at 3.96:1. Darkened to 4.5:1 or better. Final run: 0 failures. Focus rings are present on every control (2 px solid), tab order follows the visual order, the skip link works, and heading and landmark structure is sound. Focus now moves to "Stop and use best" when a search starts and back to "Evolve layout" when it ends, so keyboard users are not dropped.
- arrange (layout) pass. Defects fixed:
  - Results and the evolve rail had been mixed up in the 1100 px and 760 px breakpoints, so at tablet width the evolve panel was in the wrong place.
  - The `hidden` attribute did not hide the verdict box because a display rule beat it; fixed with a global `[hidden]` rule.
  - The verdict box sat below the results table; it is now above it.
  - The side rails stretched unevenly; the grid now stretches them to the same height.
  - Compare mode (side by side) was cramped on a 390 px screen; it stacks and stays readable.
- typeset pass. Numeric cells use tabular figures in Plex Mono. Chart labels in the proof drawer overlapped the axis tick labels ("time (s)" over "220"); moved clear of them. The "Random seed" label wrapped to two lines; it is now "Seed".
- polish pass. Mobile tap targets raised to 44 px (venue radios, objective segments, seed buttons, Add/Remove). Heatmap redesigned (see section 3). Verdict wording rewritten in plain words, with a "Mixed result" case for when an evolved layout helps one measure and hurts another.

Other skills: `ui-ux-pro-max:design` and `brand` were loaded with the brief; neither had a task beyond what `impeccable` covered, so I did not generate logos or tokens. `webapp-testing` style checks were done with Python Playwright against Chrome rather than the skill's helper.

## 2. Files created

| File | Lines |
|---|---|
| `index.html` | 191 |
| `style.css` | 222 |
| `serve.js` | 31 |
| `ui/app.js` | 531 |
| `ui/renderer.js` | 178 |
| `ui/pool.js` | 76 |
| `ui/worker.js` | 16 |
| `ui/proof.js` | 9 |
| `ui/ui.test.js` | 166 |
| `.impeccable.md` | 37 |
| `ui/fonts/*.woff2` | binary, 6 files |

`ui/proof.js` is generated data (seeds 211-220 table, recorded layouts, the Phase 1 faster-is-slower curve), so it is nine long lines. Screenshots are in `.impeccable/`, which is gitignored.

Security posture: CSP is set both in the HTTP header and in a meta tag, `default-src 'self'; worker-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'`. No inline script, no style attribute, no `innerHTML` or similar, no network calls from the page. The server only answers an allow-list of paths and returns 404 for anything else (`serve.js`, `SPEC.md`, `.git`, test files, `..` tricks). A test enforces each of these rules.

## 3. Real browser verification (headless Chrome 1440x900, machine reports 20 cores, 6 workers used)

Tests: `node --test` reports 46 passing, 0 failing (34 earlier tests plus 12 new ones: the pool against a fake Worker, renderer helpers, heat accumulation, server allow-list and CSP, no-inline and no-innerHTML rules, proof-data sanity).

Errors: 0 console errors, 0 page errors, 0 CSP violations across load, playback, barrier editing, run, evolve (four times), stop-early, compare mode, proof drawer, and the mobile run.

Real Web Worker timings (`ExitPool`, 6 workers, 3-generation live budget, measured by the page itself):

| Venue and objective | Time to first progress | Search total | Tested | Result |
|---|---|---|---|---|
| Auditorium + Balanced | 3.5 s (3.0 s on repeat) | 14.9 s (13.8 s) | 21 | recommended; seed 211: crush -35%, injured -38%, time -9% |
| Hall + Safety | 2.8 s (2.8 s) | 14.0 s (14.1 s) | 21 | recommended but "Mixed result" on seed 211: crush +12%, injured -52%, time -10% |

After the search the page also runs the full-evacuation readout, which adds about 4 s, so "click to final numbers" is about 18-19 s. The earlier 3.27 s / 14.06 s and 2.59 s / 13.61 s measurements were in the same range. The Hall + Safety result on a single seed is honest noise, not a bug, and the interface says so. The 4-worker pool was not timed in the real browser; in Phase 2's Node stand-in it was 11-25 s. "Stop and use best" was tested on Bend: it stopped at 3.4 s with 6 candidates tested and labelled the result "stopped early, not verified".

Frame timing (Auditorium, side by side, 1x, full evacuation): 3,070 frames, interval average 8.4 ms, median 8.3, p95 8.6, p99 9.7, max 16.8, no frame over 33 ms. This is a high-refresh display, so the average is about 120 Hz. Simulation work per frame averaged 2.5 ms (p95 5.4, max 13.1). A full side-by-side evacuation takes 25.6 s at 1x. Earlier, single-view 4x played about 99 simulated seconds in 9.4 s, and the page says when the device caps playback.

Interaction checks passed: click adds a barrier, drag moves it, a second click adds another, the two-barrier cap holds, radius slider, keyboard select (tab to the canvas, arrows nudge, brackets switch, Delete removes), "Recorded" restores the recorded layout, "Run my layout vs empty room" (2.2 s; seed 211 gave 98.8 s to 94.4 s, crush -20%, injured -31%, "Clear gain"), compare toggle, heatmap toggle, venue and objective and seed changes.

Heatmap fix worth knowing: the heat map used to count frames above 1600 N/m, so it filled in faster at 4x than at 1x. It now accumulates agent-seconds, so 1x, 2x and 4x give the same picture (tested).

Layout, 1440 px: three columns (setup 248 px, simulation, evolve rail 292 px); the proof drawer opens below. Screenshots checked for default, heatmap, side by side after evolve, proof drawer, pinch venue. Tablet 1024 px: the evolve panel moves under the simulation and everything remains reachable. Mobile 390x844: no horizontal scroll, no offscreen element, the simulation comes first and the evolve panel after it, venue radios and segments are 44 px tall, two sliders are 32 px tall (the thumb is larger than the track; I judged this acceptable), compare mode stacks the two canvases. I viewed the 390 px screenshots (top, full page, compare); I did not hand-verify the 390 px proof drawer screenshot.

## 4. Remaining rough edges

- The evolve rail is nearly empty until a search runs, so the right column looks sparse on a wide screen.
- Search quality is noisy by design (3 generations, one training seed). The verdict says so, but a judge may still see a "Mixed result" or a worse layout on a single seed (Hall + Safety did on seed 211, Pinch did). Proof numbers are across 10 seeds; the live number is one seed.
- Time to first progress is about 3 s and the search takes 14-15 s on a 20-core machine. On a 4-core laptop I expect it to be slower (not measured in a browser); "Stop and use best" exists for that case, but the early result is unverified.
- Playback at 2x and 4x is capped by device speed on slower machines.
- The recorded layouts on the home screen are the offline-searched ones, shown as "Recorded", not as a live Evolve result.
- Not done in this phase, by design: outside human testers, hosting, the demo video, and any real-phone or non-Chrome testing (only Chrome was used; Firefox and Safari Web Worker behaviour is untested).
- Honest framing is in the page: it is a research model of a crowd, not fire-code or structural engineering, and the Pinch Gate row is shown as a negative control.
