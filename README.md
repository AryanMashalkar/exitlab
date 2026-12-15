# ExitLab

**Live demo: [exitlab.vercel.app](https://exitlab.vercel.app)**

[![tests](https://github.com/AryanMashalkar/exitlab/actions/workflows/test.yml/badge.svg)](https://github.com/AryanMashalkar/exitlab/actions/workflows/test.yml)

![ExitLab mid-evacuation: the empty room on the left, a layout with barriers on the right, same crowd, same seed. The crush heatmap is on.](docs/screenshot.png)

ExitLab is an event-layout workbench for movable barriers. It simulates a panicking crowd leaving a room through one door, lets you place one or two round barriers in front of it, and shows, on the same random crowd, what the barriers do to evacuation time, peak crush pressure and sustained crush injuries. A search can also try to beat your layout, in your browser, using a pool of Web Workers.

It is a research model of crowd panic. It is **not** certified fire-code, structural or life-safety engineering, and nothing here should be used to design a real venue.

## What it shows

- **Cut crush (Safety).** On three of four invented venues, barriers found by the offline search cut sustained crush injuries by 31-60% and smoothed peak crush pressure by 20-39% on 10 held-out crowds.
- **Balanced** also shortened evacuation on the jammed venues: Auditorium 6.7% faster (9 of 10 crowds), Nightclub Bend 5.4% faster (8 of 10).
- **Exit-time-only gains are small** and depend on the venue (Hall 2.7%, 7 of 10, below our own 5% bar).
- **The Concourse Pinch Gate is a negative control.** No objective gave a reliable gain there, and the interface says so.
- **Faster is slower.** In an empty Standard Hall (a Phase 1 measurement), evacuation time is lowest near 2 m/s panic speed and rises above it, while injuries keep rising (curve on the Lab proof & limits page).

## Run it

    node serve.js            # http://localhost:8080 (PORT=3000 node serve.js to change it)
    node --test              # 50 tests: physics, optimizer, worker pool, server, CSP, proof data
    node sim/benchmark_phase2.js   # held-out benchmark (about 9 minutes on 14 threads)
    node sim/benchmark_live.js     # live-budget search on seeds 211-220 (about 3 minutes)

Nothing to install: no dependencies, no build step, no network calls. Open the page, and it starts playing the Campus Fest Auditorium with the verified layout beside the empty room.

**Deploying as static files.** Every URL is relative (including the worker and its imports), so it works from a sub-path such as GitHub Pages. `vercel.json` sends the same strict Content-Security-Policy as `serve.js`; `index.html` carries the same policy in a `<meta>` tag for hosts that cannot set headers.

## How it works

1. **Engine (`sim/engine.js`).** The social-force model of Helbing, Farkas and Vicsek (2000): each person is a circle driven toward a desired velocity, pushed by neighbours, walls and barriers with repulsion plus body and sliding-friction forces when touching. Explicit Euler, dt = 0.002 s, seeded noise, so a seed always gives the same crowd and the same result.
2. **Walking direction.** A Dijkstra distance field on a 0.1 m grid, with extra cost near obstacles, gives each person a shortest-path direction to the door.
3. **Measures.** Evacuation time (last person out); pressure on each person (body-contact force divided by their circumference), smoothed with a 0.25 s average, with the run's peak reported; sustained injury = pressure above 1600 N/m for 0.25 s.
4. **Venues (`sim/presets.js`).** Four invented rooms, 180-200 people, one door each, with a legality rule that keeps barriers inside a hatched zone and at least 0.7 m from the door.
5. **Optimizer (`sim/optimizer.js`).** Doorway-relative probe layouts, then local refinement. Candidates are scored on a jam window (from 8 s to about 40-45 s), finalists are re-checked with full evacuations on separate seeds, and the search **abstains** (returns the empty room) if nothing beats it by 3%.
6. **Web Worker pool (`ui/pool.js`, `ui/worker.js`).** `min(hardwareConcurrency, 6)` real Web Workers, one simulation per job, streamed progress, and a Stop and use best button.
7. **UI (`index.html`, `style.css`, `ui/app.js`, `ui/renderer.js`).** A drafting-sheet canvas workbench: agents coloured by pressure (calm below 600 N/m, strained 600-1600, injury zone above 1600), a heatmap in agent-seconds so it looks the same at any playback speed, and synchronized side-by-side replay.

## Held-out results, seeds 211-220

Seeds 211-220 were never used to tune anything. All runs are full evacuations at 2.0 m/s panic speed. "Time gain" is positive when faster than the empty room; "seeds" is how many of the 10 crowds were better than the empty room; injured is the mean number of people per run (lower is better). Raw output: `benchmarks/phase2-output.txt` and `live-output.txt`.

### Offline search (3 training seeds): these are the "verified" layouts

| Venue (empty room: time / crush N/m / injured) | Objective | Layout | Time gain (seeds) | Crush cut (seeds) | Injured (seeds better) |
|---|---|---|---|---|---|
| Standard Bottleneck Hall (124.3 s / 4,570 / 39.6) | Exit time | 1 barrier | 2.7% (7/10) | 2.0% (6/10) | 28.0 (9/10) |
|  | Cut crush | 2 barriers | -0.7% (5/10) | 24.8% (9/10) | 15.8 (10/10) |
|  | Balanced | 2 barriers | 2.0% (6/10) | 31.1% (10/10) | 17.1 (10/10) |
| Campus Fest Auditorium (104.9 s / 7,943 / 103.2) | Exit time | 1 barrier | 4.5% (7/10) | 22.0% (10/10) | 67.6 (10/10) |
|  | Cut crush | 1 barrier | -4.6% (6/10) | 19.7% (10/10) | 70.8 (10/10) |
|  | Balanced | 1 barrier | 6.7% (9/10) | 26.5% (10/10) | 73.2 (10/10) |
| Nightclub Corridor Bend (114.4 s / 4,868 / 43.5) | Exit time | abstained (no barrier) | 0.0% (0/10) | 0.0% (0/10) | 43.5 (0/10) |
|  | Cut crush | 2 barriers | 1.5% (6/10) | 39.1% (10/10) | 17.7 (10/10) |
|  | Balanced | 2 barriers | 5.4% (8/10) | 27.4% (9/10) | 21.2 (10/10) |
| Concourse Pinch Gate (control) (117.2 s / 4,402 / 31.8) | Exit time | 1 barrier | 2.2% (9/10) | -0.6% (0/10) | 33.9 (3/10) |
|  | Cut crush | 2 barriers | 0.3% (6/10) | -2.5% (3/10) | 35.2 (3/10) |
|  | Balanced | 1 barrier | 1.3% (5/10) | 0.8% (3/10) | 32.1 (4/10) |

The offline search abstained once in 12 (Bend, Exit time). On the Pinch Gate the layouts looked good on the check seeds and then helped on only 3-4 of 10 held-out crowds, so the search can still pass noise.

### Live browser search (1 training seed, about 14 s): what "Evolve live" finds

Same seeds, same measures. Budget: 5 probes, 6 candidates, 3 generations, trained on seed 1, checked on seed 11. Safety and Balanced only.

| Venue (empty room: time / crush N/m / injured) | Objective | Layout | Time gain (seeds) | Crush cut (seeds) | Injured (seeds better) |
|---|---|---|---|---|---|
| Standard Bottleneck Hall (124.3 s / 4,570 / 39.6) | Cut crush | 2 barriers | -8.5% (0/10) | 13.7% (8/10) | 25.9 (10/10) |
|  | Balanced | 1 barrier | -3.3% (3/10) | 20.0% (9/10) | 26.3 (10/10) |
| Campus Fest Auditorium (104.9 s / 7,943 / 103.2) | Cut crush | 1 barrier | 7.4% (8/10) | 25.0% (9/10) | 63.8 (10/10) |
|  | Balanced | 1 barrier | 8.9% (9/10) | 25.4% (10/10) | 66.3 (10/10) |
| Nightclub Corridor Bend (114.4 s / 4,868 / 43.5) | Cut crush | 2 barriers | -0.2% (4/10) | 34.5% (10/10) | 19.6 (10/10) |
|  | Balanced | 2 barriers | -0.2% (4/10) | 34.5% (10/10) | 19.6 (10/10) |
| Concourse Pinch Gate (control) (117.2 s / 4,402 / 31.8) | Cut crush | 2 barriers | -6.6% (1/10) | 1.3% (6/10) | 33.9 (3/10) |
|  | Balanced | 2 barriers | -6.6% (1/10) | 1.3% (6/10) | 33.9 (3/10) |

How to read the two tables together:

- The live search keeps most of the safety benefit on Hall, Auditorium and Bend (injuries down 34-55%, crush down 14-35%) but it is noisier: on the Hall it made evacuation 3-9% slower, and on Bend Safety and Balanced found the same layout.
- On the Pinch Gate the live search returned layouts that were **worse** (6.6% slower, more injuries). That is why the interface shows a verdict badge ("Clear gain", "Mixed result", "Marginal / noisy gain", "Worse than the empty room") after every run, and why **Load verified layout** exists next to **Evolve live**: judge a single live result by its badge, not by these averages.
- Measured in a real browser (Chrome, 6 workers, 20-core machine): first progress in about 3 s, search done in 14-15 s, final numbers about 4 s later.

## How sure is the held-out result, and does the door flow look right?

These are computed from the held-out table above, with no new runs (live on the Lab proof & limits page).

- **Win counts have wide intervals.** With 10 seeds, a layout that wins 9 of 10 has an exact 95% interval of 55-100% for its true win rate; 7 of 10 gives 35-93%. We kept only win counts and mean values, not per-seed values, so we give no confidence interval on the mean gains. A new run would be needed for that.
- **Door flow is plausible, not calibrated.** Specific flow J = N / (w x T) from the empty-room mean evacuation time comes out at 1.61 (Hall), 1.73 (Auditorium), 1.57 (Bend) and 1.71 (Pinch) people per metre per second. T includes the walk to the door, so these are lower bounds on the busy-door flow. The planning values we found are about 1.5 to 2.25 (a Dutch study in Fire Technology, doi 10.1007/s10694-010-0202-9). All four are inside that range. We did not tune the model to it and did not check the figures against the original sources.

## Share a layout

**Copy challenge link** puts the venue, objective, seed, panic speed and barriers in the URL hash. Whoever opens it gets the same setup. The hash is validated and clamped on load, and a barrier that is not legal in the venue is dropped. **Crowd surge 3.0 m/s** is exploratory: the proof and the verified layouts are at 2.0 m/s.

## Departures from Helbing et al. (2000) and other limits

- **Unstuck nudge (not in the paper).** A person who has barely moved for 2 s and is not being crushed gets a 5 m/s2 push for 0.3 s. It frees a stable two-person arch at the door; without it some seeds left people inside at the 300 s cap.
- **Injured people keep moving.** In the paper they become obstacles. Here injury is only counted.
- **No rising impatience** as people wait.
- Agent radius (0.25-0.35 m), the noise force (0.1 m/s2), the 0.5 m social-force cutoff and the walking-direction cost field are our choices, not the paper's.
- Four invented venues, 180-200 people, one door each, fixed 2.0 m/s for the proof. Real rooms, real people and real fire codes are outside this model.
- The barrier search is exploratory: up to 2 round barriers, a short budget, one random search seed. It can miss good layouts and can return noise.
- The evaluation was on 10 crowds per venue. The per-venue gains are measured, not proven in general.

## Credits

Built solo by Aryan Mashalkar for the Silicon Valley Buildathon, using Claude and the Impeccable design workflow. Physics after Helbing, D., Farkas, I. and Vicsek, T. (2000), "Simulating dynamical features of escape panic", Nature 407, 487-490. Fonts: IBM Plex Sans and IBM Plex Mono, and Lilita One for headings (all SIL Open Font License), served from `ui/fonts`.

## Where the history is

`SPEC.md` (pre-registered gates), `PLAN.md`, `TESTING.md` (every change a test or a tester caused), and `benchmarks/` (raw output of every benchmark run).
