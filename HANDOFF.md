# Cross-verification handoff: Phase 0 + 1

**Recommendation: FAIL the kill-switch.** The pillar does not reduce evacuation time.

## 1. Skills used
find-skills (searched, installed nothing), superpowers test-driven-development. Phase map in PLAN.md.

## 2. Files
      111 sim/benchmark.js
      238 sim/engine.js
       84 sim/engine.test.js
       48 SPEC.md
       16 PLAN.md
        7 TESTING.md
       10 README.md
      514 total

engine.js: physics, Dijkstra flow field, seeded RNG. benchmark.js: pillar search and gates
over worker threads. SPEC.md and the tests were committed before the engine existed.
TDD note: the only red run was "engine.js missing"; all 9 tests passed on the first engine version.

## 3. Raw output of `node --test`
```
✔ same seed gives the same state hash, another seed does not (183.4344ms)
✔ a lone agent relaxes toward desired speed over tau (216.6384ms)
✔ overlapping agents push apart and register pressure (210.5108ms)
✔ tangential friction opposes sliding of pressed bodies (458.4161ms)
✔ a wall stops an agent running into it (203.6335ms)
✔ a pillar stops an agent running into it (209.8959ms)
✔ flow field routes around a barrier instead of into it (21.6055ms)
✔ run counts exits and reports stuck agents at the time cap (70.9895ms)
✔ spawn positions do not depend on the obstacles (62.4969ms)
ℹ tests 9
ℹ suites 0
ℹ pass 9
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1718.7418
```

## Raw output of `node sim/benchmark.js`
```
workers 14, node v26.15.0

== Pillar search, tuning seeds 1-20 ==
empty room: time 88.1 s, peak 11399 N/m, unstable 0
r=0.3 dist=1 off=0: time 95.5 s, peak 9691 N/m, unstable 0
r=0.3 dist=1 off=0.5: time 202.0 s, peak 11387 N/m, unstable 11
r=0.3 dist=1.5 off=0: time 87.2 s, peak 9447 N/m, unstable 0
r=0.3 dist=1.5 off=0.5: time 87.2 s, peak 9643 N/m, unstable 0
r=0.3 dist=2 off=0: time 86.6 s, peak 9263 N/m, unstable 0
r=0.3 dist=2 off=0.5: time 84.8 s, peak 9751 N/m, unstable 0
r=0.3 dist=2.5 off=0: time 84.8 s, peak 9379 N/m, unstable 0
r=0.3 dist=2.5 off=0.5: time 84.5 s, peak 9896 N/m, unstable 0
r=0.5 dist=1.5 off=0: time 98.7 s, peak 9091 N/m, unstable 0
r=0.5 dist=1.5 off=0.5: time 86.6 s, peak 9056 N/m, unstable 0
r=0.5 dist=2 off=0: time 84.7 s, peak 8474 N/m, unstable 0
r=0.5 dist=2 off=0.5: time 85.3 s, peak 9164 N/m, unstable 0
r=0.5 dist=2.5 off=0: time 86.8 s, peak 9264 N/m, unstable 0
r=0.5 dist=2.5 off=0.5: time 87.2 s, peak 9058 N/m, unstable 0
chosen: r=0.3 dist=2.5 off=0.5

== Verdict, held-out seeds 21-40 ==
seed | time s: empty pillar control | peak N/m: empty pillar control | injured: empty pillar control
21 | 91.4 94.4 86.0 | 12056 10720 11271 | 184 180 177
22 | 83.5 86.8 89.1 | 11839 9815 12671 | 181 180 185
23 | 73.9 83.5 76.1 | 12815 9242 13063 | 174 181 187
24 | 89.5 84.7 78.0 | 10859 10796 10606 | 183 188 179
25 | 88.1 90.8 92.5 | 11985 7835 12515 | 187 181 185
26 | 87.8 84.2 89.7 | 11374 9146 13076 | 181 182 183
27 | 98.3 87.6 93.4 | 12158 13559 12086 | 183 179 186
28 | 90.7 76.7 85.1 | 11100 10382 12716 | 183 182 185
29 | 90.9 88.2 87.8 | 12281 9989 11183 | 185 176 179
30 | 85.5 86.8 89.3 | 11399 9223 11507 | 177 176 181
31 | 83.1 89.4 78.9 | 11980 11500 11693 | 178 185 180
32 | 92.1 78.7 91.6 | 13523 9250 11344 | 180 180 180
33 | 79.7 82.5 82.2 | 11582 9372 11936 | 184 176 184
34 | 88.2 96.5 84.2 | 13035 10154 11701 | 191 176 184
35 | 91.9 82.6 88.4 | 11604 10582 11218 | 180 175 174
36 | 90.6 82.6 87.5 | 11722 9473 10652 | 181 182 183
37 | 83.1 82.8 83.8 | 12345 9149 13622 | 175 176 184
38 | 83.9 88.2 83.2 | 14331 10702 13991 | 177 180 184
39 | 80.3 89.1 80.5 | 12076 10029 10291 | 178 178 176
40 | 87.4 88.9 88.0 | 11058 8176 12595 | 177 179 185

Gate 1 stability: 60 runs, NaN 0, wall escapes 0, stuck 0  PASS
Gate 2 vs empty    evac time s  mean 86.2 vs 87.0  median 86.8 vs 87.9  sd 4.8 vs 5.5  wins 9/20  p=0.82  FAIL
Gate 2 vs empty    peak N/m     mean 9954.6 vs 12056.2  median 9902.3 vs 11982.8  sd 1234.3 vs 853.6  wins 19/20  p=0.000040  PASS
Gate 3 vs control  evac time s  mean 86.2 vs 85.8  median 86.8 vs 86.8  sd 4.8 vs 4.9  wins 10/20  p=1.0  FAIL
Gate 3 vs control  peak N/m     mean 9954.6 vs 11986.8  median 9902.3 vs 11818.5  sd 1234.3 vs 1021.4  wins 18/20  p=0.00040  PASS

== Gate 4 faster-is-slower, empty room, seeds 21-30 ==
speed 1 m/s: time 125.8 s (sd 3.2), injured 14, unstable 0
speed 1.5 m/s: time 91.5 s (sd 3.9), injured 82, unstable 0
speed 2 m/s: time 83.2 s (sd 2.6), injured 135, unstable 0
speed 2.5 m/s: time 82.9 s (sd 4.6), injured 165, unstable 0
speed 3 m/s: time 87.9 s (sd 6.3), injured 182, unstable 0
speed 3.5 m/s: time 88.3 s (sd 5.0), injured 190, unstable 0
speed 4 m/s: time 115.7 s (sd 65.1), injured 194, unstable 1
speed 5 m/s: time 219.9 s (sd 103.6), injured 198, unstable 6
minimum at 2.5 m/s  PASS

== Gate 5 performance, single thread, first 2000 steps ==
200 agents: 0.266 ms/step, 8 steps (one 60 FPS frame at 0.96x real time) 2.1 ms
1000 agents: 1.458 ms/step, 8 steps (one 60 FPS frame at 0.96x real time) 11.7 ms

RESULT stability=true pillar=false control=false faster-is-slower=true performance=true
total 506 s
```

## 4. Model

f_ij = [A exp((r_ij - d)/B) + k g(r_ij - d)] n + kappa g(r_ij - d) dv_t t, g(x)=max(x,0)
dv_i/dt = (v0 e(x) - v_i)/tau + sum f/m + noise. Walls and pillars use the same terms.
e(x): Dijkstra downhill direction on a 0.1 m grid.
Pressure: sum of body-contact (k g) force magnitudes / (2 pi r). The social A term is excluded.

Checked against the paper (arXiv cond-mat/0009448): m=80, tau=0.5, A=2000, B=0.08, k=1.2e5,
kappa=2.4e5, injury 1600 N/m, 15x15 m room with 200 people.
Our choices, not from the paper or not checked: radius 0.25-0.35 m, dt 0.002 s, social cutoff
0.5 m, noise 0.1 m/s^2, door 1.2 m (paper figure: 1 m), flow-field costs 200 and 8, spawn x<=10.

The paper says asymmetric columns improve outflow and prevent fatal pressures. We reproduce
the pressure part only. It gives no setup to copy in the text.

## 5. Known weaknesses
- Time gate failed: 86.2 s pillar vs 87.0 s empty (9/20 wins, p=0.82); control 85.8 s.
- At 4-5 m/s some runs have agents still inside at 300 s, so "0 stuck in all runs" holds only
  for the 3.0 m/s gate runs.
- Peak pressure is a single-step maximum, about 7 times the injury threshold. It may be a
  transient artifact. It needs a dt-halving check and a percentile metric.
- About 180 of 200 agents count as "injured" at 3 m/s. Not credible as a real-world number.
  Injured agents keep moving; in the paper they become obstacles.
- The pillar search covers 14 candidates, chosen by mean time only.
- Speed 3.0 m/s is near the flat part of the speed curve (minimum 2.5), so clogging is mild.
- Performance timing covers only the first 4 simulated seconds, before the densest jam.

## 6. Self-score (of 250)
Execution 140, Originality 90, Value 40, Demo and iteration 80. Kill-switch: **FAIL**.
