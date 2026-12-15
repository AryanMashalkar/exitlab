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
- The chosen pillar is a 0.3 m column 1 m in front of the door and 1.2 m off its axis, selected from 21 candidates.
- Stuck agents are unexplained (no investigation: a third change was not allowed). They may be a flow-field trap near the door posts.
- At 1000 agents a 16 ms frame costs 16.6 ms: no headroom.
- Speed 1 m/s runs hit the cap legitimately (about 270 s needed).

## 10. Self-score (of 250)
Execution 160, Originality 90, Value 40, Demo and iteration 90. Kill-switch: **FAIL**.


---

# Addendum: stuck-agent check, seeds 81-100 (after the first FAIL above)

**Diagnosis (seeds 66 and 69, run to 300 s):** the auditor's flow-field hypothesis is false. Flow vectors at the stuck agents point into the door (e.g. (0.71, 0.71) at (14.53, 7.10) and (0.71, -0.71) at (14.52, 7.91)). The 6 stuck agents were 3 pairs, one agent each side of the 1 m door at x about 14.5, speed 0, pressure 0. Drive toward the door (about 340 N per component) is balanced by the door-post repulsion (about 350 N) and by the two agents repelling each other (about 390 N). That is a static two-agent arch; the 0.1 m/s^2 noise (about 8 N) cannot break it.
**Fix:** not a routing change. A deadlock breaker, new to the model and not in the paper: an agent below 0.05 m/s and under 100 N/m for 2 s gets a 5 m/s^2 push in a random direction for 0.3 s. Regression test: the exact stuck pair (failed first: escaped 0 at t=80) now escapes. A second test records that flow vectors beside the posts already pointed into the door. Committed (20d0130) before the run. `sim/locked.json` and all Helbing constants untouched.
**Gate for this check:** 0 stuck, 0 NaN, 0 wall escapes over 60 runs, and the locked pillar beats empty and control on time with 14/20 or more and a median gain of 3% or more. **PASS.**
The benchmark prints RESULT FAIL because it still applies the earlier retry rule that also asks for lower pressure and injuries. The locked pillar does not lower pressure (8/20 seeds, p=0.50).

## Raw output: node --test
```
✔ same seed gives the same state hash, another seed does not (147.8708ms)
✔ a lone agent relaxes toward desired speed over tau (184.3314ms)
✔ overlapping agents push apart and register pressure (185.7516ms)
✔ tangential friction opposes sliding of pressed bodies (370.2675ms)
✔ a wall stops an agent running into it (180.1478ms)
✔ a pillar stops an agent running into it (193.7708ms)
✔ flow field routes around a barrier instead of into it (20.3922ms)
✔ run counts exits and reports stuck agents at the time cap (66.407ms)
✔ spawn positions do not depend on the obstacles (59.6623ms)
✔ a brief contact spike is not a sustained crush injury (191.857ms)
✔ an agent squeezed for half a second is a sustained crush injury (182.3792ms)
✔ the step size can be halved (183.1429ms)
✔ flow vectors beside the door posts point into the door (44.565ms)
✔ two agents arched at the door mouth do not stay there for ever (34.9956ms)
ℹ tests 14
ℹ suites 0
ℹ pass 14
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2156.0682
```

## Raw output: node sim/benchmark.js verdict (seeds 81-100)
```
workers 14, node v26.15.0, dt 0.002
== Verdict, held-out seeds 81-100. Locked: {"pillar":{"x":14,"y":8.7,"r":0.3},"control":{"x":12.5,"y":3,"r":0.3},"tuningSeeds":"41-60"} ==
seed | time s: empty pillar control | smoothed N/m: empty pillar control | sustained injured: empty pillar control
81 | 139.3 127.1 144.6 | 10745 9655 11060 | 134 122 129
82 | 143.3 116.6 143.4 | 8168 8327 8242 | 114 132 123
83 | 147.2 119.2 127.6 | 9398 10930 9421 | 119 126 125
84 | 118.3 109.9 122.3 | 13944 11745 13446 | 124 120 122
85 | 139.8 130.2 139.8 | 9403 12920 9663 | 126 118 126
86 | 139.8 123.3 140.2 | 8265 8719 8716 | 129 122 124
87 | 139.1 121.7 138.1 | 8881 11249 11012 | 127 122 130
88 | 127.5 113.2 140.9 | 9234 8181 9171 | 121 118 129
89 | 135.0 117.4 119.8 | 9879 12028 9019 | 122 114 112
90 | 140.0 116.9 120.5 | 8266 9675 9079 | 112 123 122
91 | 136.9 104.5 129.5 | 11760 8357 13050 | 120 115 114
92 | 136.1 125.6 150.1 | 9124 10546 9056 | 121 130 120
93 | 121.8 119.7 123.4 | 10496 10862 10406 | 121 128 122
94 | 136.9 115.0 123.7 | 10277 7713 10679 | 129 122 123
95 | 134.1 127.2 139.9 | 9176 9904 8792 | 116 118 129
96 | 133.3 107.0 137.9 | 9628 8385 9545 | 120 118 122
97 | 125.6 110.7 129.9 | 8464 9346 8187 | 122 115 117
98 | 139.7 114.8 123.1 | 8368 11237 8195 | 120 123 122
99 | 131.7 127.9 147.5 | 10196 8280 10153 | 133 110 122
100 | 126.5 118.2 115.8 | 12172 9258 10909 | 118 121 118

Stability: 60 runs, NaN 0, wall escapes 0, stuck 0  PASS
Injured per run (mean): sustained 121.9, any single step 183.4
vs empty          evac time s     mean 118.3 vs 134.6  median 117.8 vs 136.5  sd 7.2 vs 7.4  wins 20/20  p=0.0000019
vs empty          smoothed N/m    mean 9865.8 vs 9792.2  median 9665.1 vs 9400.6  sd 1500.4 vs 1486.4  wins 8/20  p=0.50
vs empty          sustained inj.  mean 120.8 vs 122.4  median 121.5 vs 121.0  sd 5.5 vs 5.8  wins 12/20  p=0.50
vs empty          raw peak N/m    mean 11417.5 vs 11035.7  median 11100.5 vs 10871.3  sd 1568.6 vs 1352.7  wins 8/20  p=0.50
vs empty: time gain mean 12.1% median 13.7%  FAIL
vs control        evac time s     mean 118.3 vs 132.9  median 117.8 vs 133.9  sd 7.2 vs 10.4  wins 19/20  p=0.000040
vs control        smoothed N/m    mean 9865.8 vs 9890.1  median 9665.1 vs 9482.7  sd 1500.4 vs 1475.3  wins 8/20  p=0.50
vs control        sustained inj.  mean 120.8 vs 122.5  median 121.5 vs 122.0  sd 5.5 vs 4.8  wins 11/20  p=0.82
vs control        raw peak N/m    mean 11417.5 vs 11241.7  median 11100.5 vs 11161.1  sd 1568.6 vs 1521.4  wins 12/20  p=0.50
vs control: time gain mean 11.0% median 12.0%  PASS

== dt check, seeds ${V}-${V + 4}, dt 0.001 against 0.002 ==
empty smooth: dt 0.001 9918.2 vs dt 0.002 10331.7 (4.0% apart)
empty peak: dt 0.001 11389.6 vs dt 0.002 11506.2 (1.0% apart)
empty time: dt 0.001 140.0 vs dt 0.002 137.6 (1.7% apart)
pillar smooth: dt 0.001 10070.8 vs dt 0.002 10715.4 (6.0% apart)
pillar peak: dt 0.001 12369.7 vs dt 0.002 12455.6 (0.7% apart)
pillar time: dt 0.001 117.0 vs dt 0.002 120.6 (3.0% apart)
dt check (smoothed pressure and time within 10%): PASS

== Faster-is-slower, empty room, seeds ${V}-${V + 9} ==
speed 1 m/s: time 194.8 s (sd 9.6), sustained injured 0, runs with agents still inside 0
speed 1.5 m/s: time 141.9 s (sd 4.8), sustained injured 4, runs with agents still inside 0
speed 2 m/s: time 124.8 s (sd 7.2), sustained injured 41, runs with agents still inside 0
speed 2.5 m/s: time 128.5 s (sd 5.6), sustained injured 86, runs with agents still inside 0
speed 3 m/s: time 136.9 s (sd 8.3), sustained injured 123, runs with agents still inside 0
speed 3.5 m/s: time 147.8 s (sd 19.1), sustained injured 143, runs with agents still inside 0
speed 4 m/s: time 168.6 s (sd 47.0), sustained injured 160, runs with agents still inside 1
speed 5 m/s: time 206.1 s (sd 65.7), sustained injured 133, runs with agents still inside 3
minimum at 2 m/s; slower beyond it: true

== Performance, single thread, timed after 20 s of simulated jam ==
200 agents: 0.276 ms/step; 8 steps (16 ms of simulated time) 2.2 ms of a 16.7 ms frame
1000 agents: 2.020 ms/step; 8 steps (16 ms of simulated time) 16.2 ms of a 16.7 ms frame

RESULT stability=true vs-empty=false vs-control=true dt=true performance=true  =>  FAIL

== EXTRA, not part of the locked verdict: moderate vs high panic, and a second pillar, seeds 81-100 ==
v0 2 empty                           time 126.4 s (median 127.2), smoothed 4604 N/m, sustained injured 40.7, runs with agents inside 0
v0 2 locked pillar                   time 110.9 s (median 109.5), smoothed 4354 N/m, sustained injured 34.6, runs with agents inside 0
v0 2 breakwater r=0.5 dist=2 off=0.4 time 125.9 s (median 125.8), smoothed 3857 N/m, sustained injured 28.9, runs with agents inside 0
v0 2 breakwater has lower smoothed pressure than empty on 17/20 seeds
v0 3 empty                           time 134.6 s (median 136.5), smoothed 9792 N/m, sustained injured 122.4, runs with agents inside 0
v0 3 locked pillar                   time 118.3 s (median 117.8), smoothed 9866 N/m, sustained injured 120.8, runs with agents inside 0
v0 3 breakwater r=0.5 dist=2 off=0.4 time 131.6 s (median 131.5), smoothed 7531 N/m, sustained injured 109.2, runs with agents inside 0
v0 3 breakwater has lower smoothed pressure than empty on 19/20 seeds
total 528 s
```

The two section titles that show `${V}` are a cosmetic print bug; the seeds used were 81-85 and 81-90.
