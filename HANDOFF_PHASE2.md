# ExitLab Phase 2 handoff (SPEC v3.1)

Verdict: **FAIL on gate 2 (speed). Gates 1, 3, 4 pass.** Nothing was tuned after the held-out run. Raw output: `phase2-output.txt`. Code at the commit that holds SPEC v3.1 amendment (`f09ef2c`).

## What changed since the killed run

- `engine.js`: allocation-free hot loop, far walls/circles skipped by bounding box. Physics constants untouched. State hashes after 5000 steps identical on 8 probe setups (4 presets, empty + 1 barrier). **0.285 -> 0.120 ms/step** (200 agents). 34/34 tests pass.
- `optimizer.js`: search runs stop at a 35 s window (`tr = 1 + (empty exits - layout exits)/crowd`). Finalists and all held-out seeds are full evacuations. Baselines run beside the first population. The empty layout is never re-simulated.
- `benchmark_phase2.js`: progress line per generation and per preset/mode. Gate 4 now times a 1 preset x 1 mode live search.
- Budgets. Offline replay: pop 8, 5 generations, seeds 1-2, finalists top 2 + empty, checked on seeds 11-12. Live: pop 6, 3 generations, seed 1, top 2 checked on seed 11.

## Browser-equivalent timing (hall + speed, live budget)

| Workers | First progress | Total |
|---|---|---|
| 4 | 2.9 s | 12.5 s |
| 6 | 4.0 s | 13.4 s |

Node `worker_threads` stand in for Web Workers (same engine, same optimizer code, message passing). **A real browser Web Worker pool is not written or tested.** `sim/worker.js` still runs one serial evaluator; a pool in `app` is Phase 3 work. One full 200-agent run alone: 1.9-2.9 s. User layout vs empty room (2 full runs, 1 thread): 5.4 s. Offline search of all 12 preset x mode combos together on 14 workers: about 6 min.

## Held-out, seeds 201-210, full evacuations, v0 = 2.0 m/s

160 runs, 0 NaN, 0 wall escapes, 0 agents inside at 300 s. **Gate 1 PASS.**

| Preset | Empty: time / smoothed / injured | Speed: time, seed wins | Safety: smoothed, wins; injured wins; time vs empty |
|---|---|---|---|
| hall | 124.6 s / 4283 / 37.2 | 2.0% faster, 6/10 | 27.0% lower, 10/10; 10/10; +1.6% |
| auditorium | 111.7 s / 8565 / 108.2 | 14.7% faster, 9/10 | 37.2% lower, 10/10; 10/10; -15.4% |
| bend | 110.2 s / 4440 / 41.5 | -2.3% (slower), 3/10 | 11.2% lower, 8/10; 8/10; -1.3% |
| pinch | 118.0 s / 5130 / 37.2 | -1.1% (slower), 6/10 | 3.9% lower, 6/10; 6/10; +1.2% |

(Time vs empty: negative = faster. Balanced mode is in `phase2-output.txt`.)

- **Gate 2 speed: FAIL.** Beats empty (>= 3% and >= 7/10 seeds) only on auditorium. Hall is 2.0% and 6/10, below both thresholds. Needed 3 of 4 presets and 8/10 on hall.
- **Gate 3 safety: PASS (3 of 4).** Hall, auditorium, bend pass. Pinch fails (3.9% pressure cut, below 5%).
- **Gate 4 browser: PASS** (13.4 s on 6 workers, first progress 4.0 s; the pass needs total <= 15 s or first progress <= 3 s).

## Reading, not tuning

- Evacuation time on the hall, bend and pinch barely moves with barriers. Barriers cut pressure and injuries there, not time.
- Speed mode: verify scores (full runs, seeds 11-12) were 0.912 on hall, 0.936 bend, 0.931 pinch, i.e. 6-9% faster, but held-out gave 2%, -2%, -1%. The search overfits its 2 seeds. The 35 s window is a second suspect, not shown to be the cause: this run did not test a full-run search.
- No change was made after seeing these numbers. Options for the auditor: (a) accept "speed" as a claim only for the auditorium and drop it from the spec, (b) pre-register a new budget/proxy and rerun on fresh seeds (211-220; 201-210 are now spent for this design), (c) ship pressure/injury reduction as the headline.
