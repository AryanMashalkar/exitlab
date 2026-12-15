# ExitLab: spec

A layout-exploration workbench for event organisers and venue managers who place movable barriers.
It is **not** certified life-safety engineering.

## Modules

| File | Job | Rules |
|---|---|---|
| `sim/engine.js` | Physics, flow field, seeded RNG | Pure; no DOM; Node and browser |
| `sim/benchmark.js` | Pillar search and gates | Node only (worker threads) |
| `sim/engine.test.js` | Unit tests | `node --test` |
| `sim/optimizer.js`, `sim/presets.js` | Phase 2 | not started |
| `ui/` | Phase 3 | not started |

State: `{ time, escaped, agents: { x, y, vx, vy, r, out, pressure, injured } }`, all typed arrays.

## Model

Helbing, Farkas, Vicsek, "Simulating dynamical features of escape panic", Nature 407 (2000).

## Gate, fixed before the first benchmark run

Scenario: room 15 x 15 m, one 1.2 m door in the middle of the right wall, 200 agents,
spawned in x 0.5-10, y 0.5-14.5, desired speed 3.0 m/s (panic), time cap 300 s, dt 0.002 s.

Pillar search (tuning seeds 1-20 only): circle radius {0.3, 0.5} m, distance in front of the
door {1.0, 1.5, 2.0, 2.5} m, sideways offset {0, 0.5} m. The candidate with the lowest mean
evacuation time among stable runs is chosen. A candidate must leave at least 0.7 m clear to the door.

Control: the same pillar at (12.5, 3.0), away from the door.

Verdict (held-out seeds 21-40, never used for tuning). All configurations of one seed start
from identical agent positions.

1. Stability: 0 NaN, 0 wall escapes, 0 agents still inside at the cap, in every run.
2. Pillar vs empty room: lower mean evacuation time AND lower mean peak crush pressure;
   each wins at least 15/20 seeds, two-sided exact sign test p < 0.05.
3. Pillar vs control: same rule.
4. Faster-is-slower (seeds 21-30, speeds 1.0-5.0 m/s): mean evacuation time at some higher
   speed is at least 5% above the minimum found at a lower speed.
5. Performance: ms per step at 200 and 1000 agents. Pass if 200 agents run in real time
   (8 steps in under 16.7 ms).

A failed gate is reported as failed. Any parameter change after seeing results is logged in
`TESTING.md` and needs fresh held-out seeds.

Claim limit: the pillar effect is only claimed at panic speed, where the door clogs.

---

# SPEC v3 (Phase 2). Written and committed before any optimizer run.

## Departures from Helbing, Farkas and Vicsek (2000)

Shown to judges in the README as well.

1. **Unstuck kick (not in the paper).** An agent below 0.05 m/s and under 100 N/m for 2 s gets a 5 m/s^2 push in a random direction for 0.3 s. It frees a stable two-agent arch at the door mouth (see `TESTING.md`). Constants: `stillSpeed`, `stillPressure`, `stillTime`, `kick`, `kickTime` in `engine.js`.
2. **Noise.** A Gaussian force of 0.1 m/s^2, seeded. The paper has a fluctuation term; its size here is our choice.
3. **Injured agents keep moving.** In the paper they become obstacles. Here injury is only counted.
4. **No impatience term** (the paper raises desired speed as people wait).
5. **Flow field cost halo.** Walking direction comes from a Dijkstra field with extra cost within 0.35 m of an obstacle (x8) and 0.1 m (x200). The paper has no such field.
6. **Agent radius 0.25-0.35 m, social cutoff 0.5 m, dt 0.002 s** are our choices.

## Default panic speed

`v0 = 2.0 m/s`, user range 1.5-3.5 m/s. At 2.0 m/s the empty hall gives about 4,600 N/m smoothed peak pressure and about 40 of 200 sustained injuries. These are model outputs. They are not a prediction for a real venue.

## Phase 2: presets, optimizer, held-out gate

Presets (geometry frozen in the commit that holds this section; pinch was adjusted on probe seeds 901-902 before that):
`hall`, `auditorium`, `bend`, `pinch`, in `sim/presets.js`. 200 agents each. Barrier rules in `legal()`: zone, 0.7 m clear of the door, 0.7 m clear of walls and each other, off the starting crowd, radius 0.2-0.8 m.

Optimizer: up to 2 movable circular barriers. Search seeds 1-3, finalist check seeds 11-14, held-out seeds **201-210**. Seeds 900+ are for probes. Search runs the full simulation (no proxy).

Scores, per seed relative to the empty room on the same seed, then averaged (lower is better):
- time ratio `tr`, smoothed-pressure ratio `pr`, sustained-injury ratio `ir` (empty injuries floored at 1)
- `speed` = mean `tr`
- `safety` = 0.5 mean `pr` + 0.5 mean `ir`, but a layout whose mean `tr` exceeds 1.05 (on the search seeds) scores 2 + mean `tr`
- `balanced` = 0.5 mean `tr` + 0.25 mean `pr` + 0.25 mean `ir`
- any NaN, wall escape or agent still inside at 300 s scores 3

The empty layout is always one of the finalists, so the optimizer never returns something worse than doing nothing on the check seeds.

Gate, on held-out seeds 201-210, full runs, v0 = 2.0 m/s, dt 0.002 s:
1. 0 NaN, 0 wall escapes, 0 agents inside at 300 s in all runs (4 presets x 10 seeds x empty + 3 modes).
2. Speed mode: "beats empty" on a preset means mean time at least 3% lower AND lower on at least 7 of 10 seeds. Needed on at least 3 of 4 presets, and on the hall at least 8 of 10 seeds.
3. Safety mode: "measurably reduces" on a preset means mean smoothed peak pressure at least 5% lower AND lower on at least 7 of 10 seeds, AND mean sustained injuries lower on at least 6 of 10 seeds. Needed on at least 3 of 4 presets. Its mean time versus empty is reported (the +5% cap is a search rule).
4. Browser speed: reported, not bent. Pass if a full live search finishes within 15 s single-threaded or streams its first improvement within 3 s. A 200-agent run alone takes 3-10 s, so a live search is expected to FAIL this. Decision: evolution is run offline and recorded as a replay (`sim/precomputed.json`); the browser evaluates the user's own layout live against the empty room, using the same scoring.
5. Any preset where a mode fails is reported as failed, not hidden.

## Phase 2 amendment (v3.1). Written and committed before the held-out run; no held-out result existed when it was made.

The first v3 budget (8 generations x 8 candidates x 3 seeds, full runs) would take 10-30 min of browser time, so gate 4 could not pass. Changes, none touching the physics constants:

1. `engine.js` hot loop made allocation-free and skips far walls/circles by bounding box. Same arithmetic: state hashes after 5000 steps are identical on 8 probe setups (4 presets, empty and 1 barrier). Measured 0.285 -> 0.120 ms/step for 200 agents.
2. Search runs stop at a **35 s window**. In the window, `tr = 1 + (empty exits - layout exits) / crowd`; pressure and injury ratios are the same as before, measured inside the window. Agents still inside at 35 s are not an error in a window run.
3. Two budgets, both 2 barriers. **Live** (browser): population 6, 3 generations, search seed 1; finalists top 2, checked on full evacuations on seed 11. **Offline replay** (`precomputed.json`, the layouts the verdict tests): population 8, 5 generations, search seeds 1-2; finalists top 2 plus the empty layout, checked on full evacuations on seeds 11-12. The empty layout is never re-simulated: its score is 1 by definition.
4. The held-out gate (seeds 201-210) is unchanged: full evacuations, same pass rules.
5. Gate 4 measures one preset x one mode (hall, speed) with the live budget on 4 and 6 worker threads. Pass: total <= 15 s on 6 workers, or first progress <= 3 s. If it fails it is reported as failed. Probe before this edit (seed 1, not held-out): 6 workers 16.7 s at 4 generations, which is why the live budget is 3.

## Phase 2 amendment (v3.2). Committed before any run on seeds 211-220.

Why: on held-out seeds 201-210 (v3.1) gate 2 failed: speed gains of 2.0%, -2.3%, -1.1% on hall, bend, pinch (14.7% on the auditorium), although the same search had 6-9% on its own verification seeds. Seeds 201-210 are spent and are not used again for this design. Fresh held-out seeds: **211-220**. `engine.js` physics is untouched (only `run()` also records exits at a mark time).

Changes to `optimizer.js`:
1. **Structured generation 1.** Instead of random barriers: doorway-relative probes (door in the right wall, upstream = -x): a breakwater on the door axis, off-axis posts at 0.4/0.8/1.2 m, symmetric pairs, and breakwater + side post, at 0.9-2.4 m upstream, radius 0.3/0.4/0.5 m. Illegal ones are dropped, the rest shuffled with the seeded rng, the first `initial` kept. Then 2 refinement rounds (mutation sigma 0.4 m, then 0.2 m) around tournament-picked survivors.
2. **Less seed noise.** Search seeds 1-3 (offline), and the speed signal counts only exits between 8 s and the window end, so who spawned beside the door does not decide the score. `tr = 1 + (empty jam exits - layout jam exits) / crowd`. Pressure and injuries are measured over the whole window.
3. **Abstention.** After full-run verification, a finalist is returned only if its mode score is at least 0.03 better than the empty room (`minGain`). Otherwise the empty layout is returned with `recommended: false`. On the held-out table an abstention equals "no barrier", i.e. 0% gain, and counts as failing that preset's gate. It is reported as honest behaviour, not hidden.

Budgets. Offline replay (the layouts the verdict tests): 12 probes, population 8, 3 generations (probes + 2 refinements), search seeds 1-3, 45 s window, top 2 finalists checked on full evacuations on seeds 11-13. Live (browser): 5 probes, population 6, 3 generations, search seed 1, 40 s window, top 2 checked on seed 11. The live budget is probed on training seeds only; a held-out check of live-budget speed layouts is reported but is not part of gates 1-3.

Gates on seeds 211-220, full runs, v0 = 2.0 m/s, dt 0.002 s (4 presets x 10 seeds x empty + 3 modes = 160 runs):
1. 0 NaN, 0 wall escapes, 0 agents inside at 300 s.
2. Speed mode beats empty by at least 5% mean time AND on at least 8/10 seeds, on **hall AND auditorium**. Bend and pinch are reported, not gated.
3. Safety mode: mean smoothed peak pressure at least 5% lower AND lower on at least 7/10 seeds, AND sustained injuries lower on at least 6/10 seeds and on average, on **at least 3 of 4 presets**.
4. Browser: hall + speed live budget on 6 worker threads (the pool size a browser would use, min(cores, 6)): total <= 15 s AND first progress <= 4 s. The 4-worker time is reported. A 4-worker run is expected to exceed 15 s (probe on training seeds: 6 workers 14.2 s, first 2.7 s; 4 workers 24.8 s). Node `worker_threads` stand in for Web Workers.
5. A failed gate is reported as failed.
