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
