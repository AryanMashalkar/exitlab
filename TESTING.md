# What testing changed

Every row is something that actually happened: a run or a check that found a problem or a result, and what we changed (or deliberately did not change) because of it. Raw outputs are in the files named in each row. The last section is for real outside testers and is empty until they have tested.

## Phase 1: does a barrier help at all? (physics core and pre-registered gates)

| Run | Result | Change after it |
|---|---|---|
| First benchmark (`benchmarks/benchmark-output.txt`) | Peak pressure gate passed, evacuation time gate failed | None. No parameter was tuned after seeing held-out results |
| Retry verdict, seeds 61-80, door 1.0 m (pre-registered in `PLAN.md`; positions locked before the run) | Time gate passed (19/20, 14.9% faster vs empty; 18/20, 6.3% vs control). Stability gate failed: 6 agents inside at the 300 s cap (seeds 66, 69). Pressure gain small (1.8%, 14/20, p=0.12) | None. A second failure was final under the rule we wrote: ExitLab stopped |
| Diagnosis of seeds 66 and 69 | **v1 door deadlock.** 3 pairs of agents were locked in a static arch at the door mouth, with the flow field correct | Deadlock breaker (random push after 2 s of stillness) with a regression test. Result on held-out seeds 81-100: 0 stuck in 60 runs |

## Phase 2: can a search find barriers, fast enough for a browser?

| Found by | Problem | Change |
|---|---|---|
| Timing a live search (192 full runs per mode at 3-10 s each) | An "Evolve" click would take minutes, far over a 15 s interactive limit | **Engine speedup:** allocation-free hot loop, far walls and circles skipped by bounding box. State hashes after 5,000 steps identical on 8 probe setups (4 presets, empty and one barrier); 0.285 to 0.120 ms/step for 200 agents (2.4x); 34 of 34 tests still pass. Search scored on a 35 s jam window instead of full evacuations; finalists and every held-out run stay full evacuations (commit f09ef2c) |
| Held-out seeds 201-210 (v3.1) | Stability and safety passed; **speed gate failed**: only the auditorium beat the empty room (hall 2.0%, bend -2.3%, pinch -1.1%). Verify-seed scores had looked 6-9% faster, so the search overfit its 2 seeds | Nothing tuned on those seeds. New design pre-registered before the next run: doorway-relative probes instead of random placement, jam-window signal from 8 s, 3 training seeds, abstention if no finalist beats the empty room by 3% |
| Held-out seeds 211-220 (v3.2), `benchmarks/phase2-output.txt` | Gates 1, 3, 4 passed; **speed gate failed again** (hall 2.7%, auditorium 4.5%). Not reproduced: the roughly 12% hall gain seen in Phase 1 | No more tuning. Claim narrowed to what the data supports |
| Same table, read as a whole | **Speed vs safety trade-off.** Exit-time-only layouts were the weakest product. Safety mode cut crush 20-39% and injuries 31-60% on three venues but could make evacuation slower (auditorium -4.6%). **Balanced mode** gave the best time gains (auditorium 6.7%, 9/10; bend 5.4%, 8/10) and large crush and injury cuts together | The workbench opens on Balanced, and Speed is described in the interface as "small and venue-dependent" |
| Same table, pinch gate | Layouts that passed the check seeds helped on only 3-4 of 10 held-out seeds | Kept as an honest negative-control venue instead of dropping it |

## Phase 3: the workbench, checked in headless Chrome

| Found by | Problem | Change |
|---|---|---|
| Heatmap check at 1x, 2x, 4x | The heatmap counted frames above 1600 N/m, so it filled in faster at 4x than at 1x | Heat is now accumulated in agent-seconds, so every speed gives the same picture. Unit test added |
| Pool test with a busy worker | `terminate()` did not reach workers that were mid-job | The pool tracks every worker it creates and terminates all of them; test added |
| Playwright `wait_for_function` blocked | The strict CSP (no eval) blocks it, which also confirmed the CSP is enforced | Polling helper used instead; CSP kept strict (no inline script or style, no `innerHTML`, tests enforce it) |
| Screenshots at 1440 px and 390 px | Side-by-side captions wrapped, canvases were small, the evolve and results panels were swapped at tablet width, and the `hidden` attribute did not hide the verdict box | Layout restructured; global `[hidden]` rule; results moved next to the canvases |
| Impeccable detector | Cream page background; pressed 1x/2x/4x button went near-white on hover (1.2:1); proof chart touching its frame | Cool slate palette, hover keeps the dark fill, chart inset. Detector now returns no findings |
| Own contrast script over every visible text node | Disabled "Remove" button at 3.96:1 | Darkened to meet 4.5:1; final run 0 failures |
| 390 px check | Tap targets under 44 px | Venue radios, segments, steppers and buttons raised to 44 px |
| Verdict wording | "crush -12%, injuries 52%" was confusing; mixed results were shown as "Worse" | Plain-word phrasing and a separate "Mixed result" outcome |
| Live Evolve on Hall + Safety and Pinch, seed 211 | Evolved layouts were sometimes worse than the empty room on one seed | Not hidden: the verdict says so, and the Pinch Gate verdict says it is the control venue |

## Phase 4A: honesty, mobile polish, deploy prep

| Found by | Problem | Change |
|---|---|---|
| Comparing the proof table with the Evolve button | The proof table came from the 3-seed offline search; the Evolve button runs a smaller 1-seed search. The two were not the same thing | Ran the exact live budget on seeds 211-220 in Safety and Balanced (`sim/benchmark_live.js`, `benchmarks/live-output.txt`, `sim/live-211-220.json`). Result: it keeps most of the safety benefit but is noisier (Hall evacuation 3-9% slower; Pinch layouts worse). The proof drawer now shows both tables, labelled "Offline search (3 training seeds)" and "Live browser search (1 training seed, about 14 s)" |
| Visual audit of the running page | Loading a verified layout left no barrier selected, so the radius slider showed a stale 0.40 m and Remove was disabled | The first barrier is selected on load, on venue or objective change, and on Load verified layout; radius shows 0.50 m |
| Same audit | Right column was mostly empty while Results sat under the canvases, below the fold | Results moved into the right rail under Evolve; the whole workbench now fits 1440x900 without scrolling |
| Same audit | "Recorded" read like a pre-recorded video | Renamed "Verified layout" and "Verified balanced layout (10-seed offline)"; a **Load verified layout** button sits beside **Evolve live** |
| Same audit | A full-width "limited by this device" warning appeared on default load; 4x was the default | Default is 2x. A small "Device-limited to ~N x" note appears only if the user picks a speed the device cannot keep up with |
| Same audit | Text said the proof was "in the drawer below" but the drawer opens from the top right | Text now links to it and names it |
| Wiring auto-evaluation | A result that arrived after the venue, seed or layout had changed could have been stored under the new settings | Each run records what it depended on and is discarded and redone if that changed |
| 390 px proof tables | The two proof tables squeezed their numbers onto several lines, and a long table pushed the page 345 px wider than the screen | Cells stay on one line and the table scrolls sideways inside its own box; page width is exactly 390 px |
| 1440x900 height check | The page was 6 px taller than the screen because the header is 63 px, not 57 px | Minimum height corrected; no vertical scroll |

## Outside Human Testers

Planned: 2-3 people, 3 minutes each, on their own laptop or phone, with no help. Ask them to place 1-2 barriers in front of the door to reduce injuries, run it, then click Evolve live to see whether the optimizer beats them, and to say anything that confused them, felt slow or looked broken. A row is added only after a real session. Wording is the tester's where it is quoted; where the builder relayed it, the row says so.

| Tester | Device and browser | Date | What they did | What confused, felt slow or looked broken (their words) | Change we made | Status |
|---|---|---|---|---|---|---|
| Friend of the builder (name withheld); first outside tester | Not recorded | 15 Dec 2026 | Opened the live workbench | Relayed and paraphrased by the builder, not verbatim: **the gameplay is attractive but the look is bland and needs more colour; the theory should go on a second page.** | (1) Colour: indigo header with a cobalt / violet / green stripe; cobalt for the person's barriers and violet for the search's; a pale floor and colour per venue; a green exit sign with a safe-zone glow; raised buttons; a gold-to-crimson crush heatmap, on by default; a ring on people above 1600 N/m. Pressure colours stay reserved for crush. (2) The theory, held-out tables and model limits moved to their own page, `proof.html`, as a second tab. | Done; checked in headless Chrome |
| Not from a tester: the builder's own first-use check | n/a | 15 Dec 2026 | Reviewed what a stranger sees in the first 15 seconds | Two plans and many buttons, with no stated order. Not attributed to the friend above, because they were not recorded saying it. | A 3-step strip above the plans; a tag on each plan ("Baseline, fixed", "Yours: click or drag", "Search result, fixed"); one-line hints under Evolve live and Load verified layout; one-line stat headers. | Done; to be re-tested with a real person |
| Not from a tester: the builder's check of the live site | n/a | 15 Dec 2026 | Opened the Concourse Pinch Gate, seed 213, balanced | The result banner was green "Clear gain" while crush was 0% lower and injuries 2% lower (the time cut alone was enough to turn it green). Found by the builder; not a tester quote. | The control venue now always shows a neutral "Control venue — no reliable gain" banner, and any result with no crush benefit and under 2% injury benefit is neutral on every venue. Checked on seed 213 in all three objectives. | Done |
|  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |
