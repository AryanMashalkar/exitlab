# ExitLab

Headless crowd-evacuation model (Helbing, Farkas, Vicsek 2000) for comparing barrier layouts.
Not certified life-safety engineering.

## Workbench (Phase 3)

    node serve.js        # http://localhost:8080, static, strict CSP, no dependencies

Place 1-2 movable barriers, replay the same crowd with and without them, or press **Evolve layout** to search in a pool of Web Workers (`ui/`). The proof drawer lists the held-out seeds 211-220 results, including the venue where barriers do not help.

    node --test
    node sim/benchmark.js

Result so far: a pillar near the door lowered mean peak contact pressure but did **not**
speed up evacuation. See HANDOFF.md.
