# Cross-verification handoff: ExitLab Phase 1 retry

**Result: FAIL under the pre-registered rule, so ExitLab stops.**
The evacuation-time effect is real (19/20 seeds). The run still fails on stability (6 agents inside at the 300 s cap) and the pressure gain is small and not significant.

## 1. Skills used
find-skills (no installs), superpowers test-driven-development (3 new tests written and failing first), verification-before-completion. Phase map in PLAN.md.

## 2. Order of events (audit trail)
1. 8249a83: pre-registration in PLAN.md, engine changes with tests, committed before any retry run.
2. 69b1ccb: benchmark with `tune` and `verdict` modes.
3. `tune` on seeds 41-60 picked the pillar. First attempt was cut off by my own 580 s timeout and rerun unchanged.
4. 011e7ec: `sim/locked.json` committed **before** the verdict run.
5. `verdict` on seeds 61-80. No parameter changed after seeing it.

## 3. Files
      136 sim/benchmark.js
      242 sim/engine.js
      106 sim/engine.test.js
      484 total

## 4. Model and constants

Force on agent i: f_ij = [A exp((r_ij - d_ij)/B) + k g(r_ij - d_ij)] n_ij + kappa g(r_ij - d_ij) dv_t t_ij, g(x) = max(x, 0).
Walls and pillars use the same terms with zero velocity for the obstacle.
dv_i/dt = (v0 e(x_i) - v_i)/tau + sum f/m + noise. Explicit Euler, no sub-steps, dt = 0.002 s (0.001 s for the check).
e(x): unit vector downhill on a Dijkstra distance field, 0.1 m cells, cell cost 1, 8 inside 0.35 m of an obstacle, 200 inside 0.1 m.

| Constant | Value | Source |
|---|---|---|
| m, tau | 80 kg, 0.5 s | paper (checked) |
| A, B | 2000 N, 0.08 m | paper (checked) |
| k, kappa | 1.2e5 kg/s^2, 2.4e5 kg/(m s) | paper (checked) |
| injury threshold | 1600 N/m | paper (checked) |
| room, crowd, door | 15 x 15 m, 200, 1.0 m | paper (checked) |
| agent radius | 0.25-0.35 m | ours, not checked |
| noise | 0.1 m/s^2 Gaussian, seeded | ours |
| social cutoff | 0.5 m surface gap | ours |
| flow-field costs | 1 / 8 / 200 | ours |
| desired speed in the gate | 3.0 m/s | ours |
| smoothing / hold time | 0.25 s / 0.25 s | ours |

**Pressure** = sum over contacts of k*g(overlap) divided by 2*pi*r. Social repulsion is not included (it never was). Agents, walls and pillars count.
**Smoothed pressure** = exponential average, time constant 0.25 s; the reported peak is its maximum.
**Sustained injury** = pressure above 1600 N/m for 0.25 s running.
**Departures from the paper:** injured agents keep moving (the paper turns them into obstacles); no impatience term.

## 5. Raw output: `node --test`
```
✔ same seed gives the same state hash, another seed does not (141.0319ms)
✔ a lone agent relaxes toward desired speed over tau (177.5413ms)
✔ overlapping agents push apart and register pressure (181.229ms)
✔ tangential friction opposes sliding of pressed bodies (367.1796ms)
✔ a wall stops an agent running into it (184.94ms)
✔ a pillar stops an agent running into it (187.4219ms)
✔ flow field routes around a barrier instead of into it (20.7097ms)
✔ run counts exits and reports stuck agents at the time cap (66.3316ms)
✔ spawn positions do not depend on the obstacles (79.0145ms)
✔ a brief contact spike is not a sustained crush injury (186.3545ms)
✔ an agent squeezed for half a second is a sustained crush injury (183.2514ms)
✔ the step size can be halved (182.6299ms)
ℹ tests 12
ℹ suites 0
ℹ pass 12
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2030.5169
```

## 6. Raw output: `node sim/benchmark.js tune` (seeds 41-60)
```
workers 14, node v26.15.0, dt 0.002
== Pillar search, tuning seeds 41-60 ==
empty room: time 130.5 s, smoothed 9709, unstable 0
r=0.3 dist=1 off=0.4: time 207.4 s, smoothed 9636 N/m, unstable 9
r=0.3 dist=1 off=0.8: time 117.7 s, smoothed 9294 N/m, unstable 0
r=0.3 dist=1 off=1.2: time 116.1 s, smoothed 9309 N/m, unstable 0
r=0.3 dist=1.5 off=0.4: time 128.1 s, smoothed 8009 N/m, unstable 0
r=0.3 dist=1.5 off=0.8: time 128.7 s, smoothed 8698 N/m, unstable 0
r=0.3 dist=1.5 off=1.2: time 125.4 s, smoothed 9396 N/m, unstable 0
r=0.3 dist=2 off=0.4: time 139.8 s, smoothed 7831 N/m, unstable 1
r=0.3 dist=2 off=0.8: time 131.4 s, smoothed 8224 N/m, unstable 0
r=0.3 dist=2 off=1.2: time 137.7 s, smoothed 8566 N/m, unstable 1
r=0.3 dist=2.5 off=0.4: time 132.0 s, smoothed 8057 N/m, unstable 0
r=0.3 dist=2.5 off=0.8: time 141.0 s, smoothed 8536 N/m, unstable 1
r=0.3 dist=2.5 off=1.2: time 130.0 s, smoothed 8683 N/m, unstable 0
r=0.5 dist=1.5 off=0.4: time 149.3 s, smoothed 7704 N/m, unstable 1
r=0.5 dist=1.5 off=0.8: time 127.6 s, smoothed 8525 N/m, unstable 0
r=0.5 dist=1.5 off=1.2: time 135.4 s, smoothed 8866 N/m, unstable 1
r=0.5 dist=2 off=0.4: time 132.1 s, smoothed 7609 N/m, unstable 0
r=0.5 dist=2 off=0.8: time 132.3 s, smoothed 7833 N/m, unstable 0
r=0.5 dist=2 off=1.2: time 129.4 s, smoothed 8504 N/m, unstable 0
r=0.5 dist=2.5 off=0.4: time 138.1 s, smoothed 7555 N/m, unstable 1
r=0.5 dist=2.5 off=0.8: time 131.9 s, smoothed 7900 N/m, unstable 0
r=0.5 dist=2.5 off=1.2: time 149.2 s, smoothed 8314 N/m, unstable 2
locked: r=0.3 dist=1 off=1.2 -> sim/locked.json
total 828 s
```

`sim/locked.json`:
```
{
 "pillar": {
  "x": 14,
  "y": 8.7,
  "r": 0.3
 },
 "control": {
  "x": 12.5,
  "y": 3,
  "r": 0.3
 },
 "tuningSeeds": "41-60"
}
```

## 7. Raw output: `node sim/benchmark.js verdict` (seeds 61-80)
```
workers 14, node v26.15.0, dt 0.002
== Verdict, held-out seeds 61-80. Locked: {"pillar":{"x":14,"y":8.7,"r":0.3},"control":{"x":12.5,"y":3,"r":0.3},"tuningSeeds":"41-60"} ==
seed | time s: empty pillar control | smoothed N/m: empty pillar control | sustained injured: empty pillar control
61 | 130.6 113.3 141.4 | 9813 8862 10368 | 121 122 124
62 | 122.0 116.3 126.9 | 9732 9762 10480 | 123 113 121
63 | 121.5 119.6 128.2 | 11024 9823 12305 | 117 125 117
64 | 144.1 124.8 142.9 | 8551 7375 9419 | 130 126 120
65 | 129.1 113.7 142.3 | 9170 10426 9979 | 124 118 122
66 | 300.0 300.0 129.0 | 9164 10354 8986 | 131 116 121
67 | 129.4 111.8 126.0 | 10436 12044 9943 | 119 124 131
68 | 139.4 111.5 136.5 | 9798 9655 8914 | 125 123 121
69 | 300.0 130.7 144.1 | 9353 8713 9475 | 127 123 128
70 | 129.0 117.3 142.4 | 8614 9633 8671 | 123 118 126
71 | 129.5 123.9 124.3 | 9794 8383 9156 | 121 114 121
72 | 127.9 114.0 137.1 | 9938 9428 9904 | 125 119 124
73 | 125.8 114.5 149.1 | 8702 8457 8963 | 123 113 129
74 | 133.5 115.7 124.3 | 11124 9837 11455 | 128 129 122
75 | 138.2 116.0 145.3 | 9518 10305 9585 | 125 122 128
76 | 155.2 118.6 133.0 | 8288 8176 9635 | 119 114 123
77 | 139.2 125.4 139.2 | 9344 9051 11915 | 128 111 123
78 | 118.6 104.5 138.6 | 8025 7861 8790 | 120 120 115
79 | 143.5 137.2 126.5 | 11060 10244 10561 | 127 122 123
80 | 131.5 114.2 135.4 | 11101 10684 11118 | 128 119 126

Stability: 60 runs, NaN 0, wall escapes 0, stuck 6  FAIL
Injured per run (mean): sustained 122.3, any single step 183.1
vs empty          evac time s     mean 127.1 vs 149.4  median 116.1 vs 131.1  sd 41.3 vs 52.2  wins 19/20  p=0.0000038
vs empty          smoothed N/m    mean 9453.7 vs 9627.5  median 9644.1 vs 9625.0  sd 1111.3 vs 953.2  wins 14/20  p=0.12
vs empty          sustained inj.  mean 119.5 vs 124.2  median 119.5 vs 124.5  sd 4.9 vs 3.9  wins 15/20  p=0.019
vs empty          raw peak N/m    mean 11051.3 vs 10853.3  median 10834.6 vs 10805.9  sd 921.2 vs 914.7  wins 7/20  p=0.26
vs empty: time gain 14.9%  PASS
vs control        evac time s     mean 127.1 vs 135.6  median 116.1 vs 136.8  sd 41.3 vs 7.8  wins 18/20  p=0.00040
vs control        smoothed N/m    mean 9453.7 vs 9981.1  median 9644.1 vs 9769.3  sd 1111.3 vs 1055.9  wins 14/20  p=0.12
vs control        sustained inj.  mean 119.5 vs 123.3  median 119.5 vs 123.0  sd 4.9 vs 3.9  wins 15/20  p=0.041
vs control        raw peak N/m    mean 11051.3 vs 11215.9  median 10834.6 vs 11202.6  sd 921.2 vs 1204.0  wins 10/20  p=1.0
vs control: time gain 6.3%  PASS

== dt check, seeds 61-65, dt 0.001 against 0.002 ==
empty smooth: dt 0.001 9860.9 vs dt 0.002 9658.1 (2.1% apart)
empty peak: dt 0.001 10981.1 vs dt 0.002 11119.8 (1.2% apart)
empty time: dt 0.001 136.1 vs dt 0.002 129.5 (5.2% apart)
pillar smooth: dt 0.001 9373.4 vs dt 0.002 9249.7 (1.3% apart)
pillar peak: dt 0.001 11298.2 vs dt 0.002 11076.1 (2.0% apart)
pillar time: dt 0.001 112.6 vs dt 0.002 117.5 (4.2% apart)
dt check (smoothed pressure and time within 10%): PASS

== Faster-is-slower, empty room, seeds 61-70 ==
speed 1 m/s: time 267.0 s (sd 53.3), sustained injured 0, runs with agents still inside 7
speed 1.5 m/s: time 153.4 s (sd 51.7), sustained injured 3, runs with agents still inside 1
speed 2 m/s: time 125.6 s (sd 4.0), sustained injured 39, runs with agents still inside 0
speed 2.5 m/s: time 128.7 s (sd 5.1), sustained injured 90, runs with agents still inside 0
speed 3 m/s: time 164.5 s (sd 71.7), sustained injured 124, runs with agents still inside 2
speed 3.5 m/s: time 149.0 s (sd 6.7), sustained injured 145, runs with agents still inside 0
speed 4 m/s: time 153.2 s (sd 13.4), sustained injured 158, runs with agents still inside 0
speed 5 m/s: time 194.0 s (sd 56.3), sustained injured 157, runs with agents still inside 2
minimum at 2 m/s; slower beyond it: true

== Performance, single thread, timed after 20 s of simulated jam ==
200 agents: 0.280 ms/step; 8 steps (16 ms of simulated time) 2.2 ms of a 16.7 ms frame
1000 agents: 2.075 ms/step; 8 steps (16 ms of simulated time) 16.6 ms of a 16.7 ms frame

RESULT stability=false vs-empty=true vs-control=true dt=true performance=true  =>  FAIL
total 338 s
```

## 8. Pass rule against result

| Condition | Result |
|---|---|
| Time: beats empty and control, 14/20 or more, 3% or more | PASS: 19/20, 14.9% (median 11.4%) vs empty; 18/20, 6.3% vs control |
| Smoothed pressure and sustained injuries lower than both | Mean lower in both (1.8% and 3.8% vs empty) but 14/20 and 15/20, p=0.12 and 0.019; not a result to claim |
| 0 NaN, 0 wall escapes, 0 stuck in all verdict runs | **FAIL**: 6 agents inside at the cap (seeds 66 empty and pillar, 69 empty) |
| dt 0.001 agrees within 10% | PASS (peak 1-2%, time 4-5%) |
| 200 agents in real time inside the jam | PASS (2.2 ms of 16.7 ms) |

## 9. Known weaknesses
- The vs-empty time gain of 14.9% is inflated by two empty-room runs that hit the 300 s cap; the median gain is 11.4%.
- Sustained injuries are about 120 of 200 and smoothed peak pressure about 9500 N/m, twice the 4450 N/m the paper cites as the highest real value. The dt check shows this is the model at 3 m/s, not a numerical spike. It is still not a number to show a judge.
- The chosen pillar is a 0.3 m column 1 m in front of the door and 1.2 m off its axis, selected from 22 candidates.
- Stuck agents are unexplained (no investigation: a third change was not allowed). They may be a flow-field trap near the door posts.
- At 1000 agents a 16 ms frame costs 16.6 ms: no headroom.
- Speed 1 m/s runs hit the cap legitimately (about 270 s needed).

## 10. Self-score (of 250)
Execution 160, Originality 90, Value 40, Demo and iteration 90. Kill-switch: **FAIL**.
