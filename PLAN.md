# ExitLab: plan

One phase at a time. Each ends with a handoff packet and waits for the user.

| Phase | Work | Skills | Gate | State |
|---|---|---|---|---|
| 0 | Skill check, SPEC, this plan | find-skills | spec committed before first run | done |
| 1 | Physics core, tests, 20-seed benchmark | superpowers test-driven-development, verification-before-completion | SPEC.md gates 1-5 | done, **gate FAILED** |
| 2 | Optimizer worker, 4 venue presets, obstacle editor | test-driven-development, code-review | every claimed gain holds on unseen seeds | locked |
| 3 | UI, heatmap, replay, Human vs. Optimizer | impeccable, ui-ux-pro-max, frontend-design, dataviz | keyboard, WCAG AA, 60 FPS | locked |
| 4 | Browser QA, testers, deploy, video | webapp-testing, agent-skills accessibility-engineering, security-and-hardening, remotion | 0 console errors, 2-3 real testers | locked |

Not installed, with stand-ins: planning-with-files (this file), code-simplifier (ponytail-review),
accesslint (accessibility-engineering), security-guidance (security-and-hardening),
playwright (webapp-testing or CDP). No new skills installed: the search found nothing fitting
with a trustworthy install count.

## Retry pre-registration (one retry only; a second failure aborts ExitLab)

Written and committed before any retry run. Changes from SPEC v1:

- **Door 1.0 m** (the paper's width). Speed 3.0 m/s, 200 agents, 15 x 15 m room, cap 300 s unchanged.
- **Pressure.** Already body contact only: `k * overlap / (2 pi r)`, summed over agent and wall/pillar
  contacts; the social term was never included. New: *smoothed* pressure (time constant 0.25 s)
  and *sustained* injury (above 1600 N/m for 0.25 s running). Raw single-step values are still
  reported, labelled raw.
- **dt.** Stays 0.002 s (already inside the 0.002-0.005 s the plan asked for). New check: seeds 61-65
  rerun at dt 0.001 s; the peak numbers must agree within 10%, or the spike is numerical.
- **Pillar.** Asymmetric only: sideways offset in {0.4, 0.8, 1.2} m, radius {0.3, 0.5} m, distance
  in front of the door {1.0, 1.5, 2.0, 2.5} m, at least 0.7 m clear to the door. Chosen on tuning
  seeds 41-60 by lowest mean evacuation time among stable runs, then written to `sim/locked.json`
  and committed **before** the verdict run. Control: same pillar at (12.5, 3.0).
- **Verdict seeds 61-80**, never used for tuning. Pass needs all of:
  1. pillar beats empty room AND control pillar on mean evacuation time, by at least 3% of the
     empty-room mean, winning at least 14/20 seeds against each (sign-test p is reported, not required);
  2. pillar has lower mean smoothed peak pressure and lower mean sustained injuries than both;
  3. 0 NaN, 0 wall escapes, 0 agents still inside at the cap, in all verdict runs;
  4. dt check agrees within 10%;
  5. 200 agents step in real time (8 steps under 16.7 ms), timed inside the dense jam.
- Faster-is-slower sweep (seeds 61-70) is reported; stuck agents at 4-5 m/s are reported, not a pass condition.
