# ExitLab Phase 2 handoff

## v3.2 result on fresh seeds 211-220 (code and gates committed in `cc7f4db` before the run). Verdict: **gate 2 (speed) FAIL again. Gates 1, 3, 4 pass.**

Nothing was changed after the run. Raw output: `phase2-output.txt`. Seeds 211-220 are now spent for this design.

| Gate | Result |
|---|---|
| 1 stability, 160 runs | PASS: 0 NaN, 0 wall escapes, 0 agents inside at 300 s |
| 2 speed >= 5% and >= 8/10 seeds on hall AND auditorium | **FAIL**: hall 2.7% (7/10), auditorium 4.5% (7/10). Both miss both thresholds. |
| 3 safety, >= 3 of 4 presets | PASS (3 of 4): hall, auditorium, bend pass; pinch fails |
| 4 browser, 6 workers total <= 15 s and first <= 4 s | PASS: 7.7 s total, first progress 1.4 s. 4 workers: 11.4 s, first 2.7 s. |

Held-out, full evacuations, v0 = 2.0 m/s. Time gain: positive = faster than empty, negative = slower. Seeds = seeds better than empty out of 10.

| Preset (empty: time / smoothed N/m / injured) | Mode | Layout | Time gain (seeds) | Smoothed pressure cut (seeds) | Injured (seeds better) |
|---|---|---|---|---|---|
| hall (124.3 s / 4570 / 39.6) | speed | 1 barrier | 2.7% (7/10) | 2.0% (6/10) | 28.0 (9/10) |
| | safety | 2 barriers | -0.7% (5/10) | 24.8% (9/10) | 15.8 (10/10) |
| | balanced | 2 barriers | 2.0% (6/10) | 31.1% (10/10) | 17.1 (10/10) |
| auditorium (104.9 s / 7943 / 103.2) | speed | 1 barrier | 4.5% (7/10) | 22.0% (10/10) | 67.6 (10/10) |
| | safety | 1 barrier | -4.6% (6/10) | 19.7% (10/10) | 70.8 (10/10) |
| | balanced | 1 barrier | 6.7% (9/10) | 26.5% (10/10) | 73.2 (10/10) |
| bend (114.4 s / 4868 / 43.5) | speed | **abstained** (no barrier) | 0.0% | 0.0% | 43.5 |
| | safety | 2 barriers | 1.5% (6/10) | 39.1% (10/10) | 17.7 (10/10) |
| | balanced | 2 barriers | 5.4% (8/10) | 27.4% (9/10) | 21.2 (10/10) |
| pinch (117.2 s / 4402 / 31.8) | speed | 1 barrier | 2.2% (9/10) | -0.6% (0/10) | 33.9 (3/10) |
| | safety | 2 barriers | 0.3% (6/10) | -2.5% (3/10) | 35.2 (3/10) |
| | balanced | 1 barrier | 1.3% (5/10) | 0.8% (3/10) | 32.1 (4/10) |

Abstention: 1 of 12 searches (bend + speed: verify score 1.000, no finalist beat the empty room by 3%). Pinch never abstained but delivered nothing reliable: its safety and balanced layouts cleared the 3% verify bar on seeds 11-13, then pressure and injuries were better on only 3-4 of 10 held-out seeds. So the verify-seed check still lets some noise through on pinch.

Live-budget speed layouts on the same held-out seeds (informational, not gated; 19 runs each): hall 2.2% (7/10), auditorium abstained, bend 6.5% (9/10), pinch -2.4% (3/10).

Timing (Node `worker_threads` stand in for Web Workers; a real browser pool is not written or tested). Live hall + speed: 6 workers 7.7 s (first 1.4 s), 4 workers 11.4 s (first 2.7 s). A probe on training seeds before the run gave 14.2 s (6 workers) and 24.8 s (4 workers). The benchmark run was faster, so the honest range on 6 workers is 8-14 s and on 4 workers 11-25 s. Single full runs 2.0-4.6 s. Offline search of 12 combos on 14 workers: about 6.5 min.

What the data says (no tuning done):
- The speed optimizer does not reach the 5% bar on hall or auditorium. Hall gains are small and sit near seed noise: 2.7%, 2.2% (live), 2.0% (v3.1 seeds). I did not reproduce the Phase 1 hall figure of about 12% here; I have not re-checked what setting that figure used.
- **Balanced mode gave the best time gains on two presets** (auditorium 6.7%, 9/10; bend 5.4%, 8/10) with large pressure and injury cuts too. Speed mode alone is the weaker product.
- Safety is the solid result: smoothed pressure down 20-39% and sustained injuries down 31-60% on hall, auditorium, bend. Pinch gets no benefit from any mode.
- Claim the data supports: pressure and injury reduction on 3 of 4 venues; time gains small, except auditorium and bend in balanced mode.

Options for the auditor: (a) ship with that claim, speed marked "small, mode-dependent", held-out table in the README; (b) pre-register a v3.3 gate on balanced mode and test on fresh seeds 221-230; (c) another speed-search redesign, which I rate low odds on hall given three runs at or under 3%.

---

# Earlier: v3.1 on seeds 201-210 (superseded, kept for the record)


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
