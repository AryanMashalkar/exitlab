# DEMO: 2-minute video script

Goal: show the product working in the first second, prove the idea in two minutes, and be honest about where it fails. Record the screen at 1440x900 in Chrome. Open `http://localhost:8080` (or the deployed link) fresh, so the page is already playing when the recording starts. No title slide, no logo intro.

Numbers below are the held-out seeds 211-220 results in `README.md`. Say them as written; do not round up.

| Time | On screen | Voice-over (about 150 words per minute) |
|---|---|---|
| 0:00-0:12 | The page as it loads: Campus Fest Auditorium, empty room on the left, verified layout on the right, both already running at 2x. Crimson dots build up at the door on the left. | "Left: an empty room, 200 people, one door. The red dots are people being crushed. Right: the same 200 people, the same random seed, with one barrier in front of the door." |
| 0:12-0:25 | Tick **Crush heatmap**. Pause on the finished frames; point at the injured counts in the two captions. | "The heatmap shows where bodies pressed above 1,600 newtons per metre. On this crowd the barrier cut peak crush by about a fifth and injuries by about a third. One crowd is one crowd, so we test on ten." |
| 0:25-0:55 | **Human vs. Evolution.** Untick Side by side. Click **Clear**, click the plan to place a barrier, drag it near the door, change the radius, try to drop it on the doorway (the hatched zone refuses). Press **Run my layout vs empty room**; the Results table in the right rail fills with deltas. | "Now you try. Click to place a barrier, drag it, change its size. You cannot block the door; the hatched zone is why. Run it and you get time, peak crush and injuries against the empty room, on the same crowd. Mine is [better / worse]; the badge says so." (Say what actually happened. If it is worse, say it is worse.) |
| 0:55-1:20 | Click **Evolve live**. Show the progress, the ghost rings moving on the canvas, workers = 6. When it ends, the side-by-side switches on and the verdict badge appears. | "Now beat my layout. This runs in six real Web Workers in your browser: a short search, about 14 seconds. The rings are candidates being tried. It checks its best on a full evacuation, and it is allowed to say no. The badge tells you whether it really helped on this crowd." |
| 1:20-1:45 | Click **Open the 10-seed proof** (or the link at top right). Scroll to the offline table, then the live table. Linger on the Pinch Gate rows. | "Here is the proof, on ten crowds the search never saw. The offline search cut injuries 31 to 60 percent on three of four venues. The live search keeps most of that but is noisier: on the Hall it made evacuation slower, and on the Concourse Pinch Gate it was simply worse. That venue is our control, and we show it on purpose." |
| 1:45-1:55 | Scroll to the **Faster is slower** chart. Then back to the top. | "And the classic result is reproduced: panic faster than about two metres per second does not get people out faster." |
| 1:55-2:15 (trim to fit) | Real tester fixes, only after real testing: show one before and one after, from the **Outside Human Testers** table in `TESTING.md`. [FILL IN after testers: tester said ..., we changed ...] | "Three outside testers used it for three minutes each. [What they said.] [What we fixed.]" |
| Last 8 s | Model limits on the Lab proof & limits page, then the page header with "not fire-code or structural engineering". | "ExitLab is a research model, not certified safety engineering. Four invented venues, our own departures from the 2000 paper, all listed on the page." |

Total with the tester segment is slightly over two minutes; if it does not fit, cut the Faster-is-slower line first, then shorten the human-vs-evolution step. Do not cut the Pinch Gate or the limits.

## Before recording

- Reload the page so it is mid-run on load. Check the console is clean.
- Make sure the machine is plugged in and not busy: the Evolve timing (about 14 s, first progress about 3 s) was measured on a 20-core machine with 6 workers. On a 4-core laptop it will be slower; use **Stop & use best** if needed and say so.
- Use seed 211 so the numbers match the README; the live-search seeds 1 and 11 are not out of sample.
- Do not claim the live Evolve result is proven. Say "on this crowd".

## Do not say

- "Certified", "safe", "proven in real venues", or "guarantees". The model is invented venues and a published model with our own departures.
- That exit-time optimization works in general. It does not reach our own 5% bar on the Hall.
