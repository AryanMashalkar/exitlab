# What testing changed

| Run | Result | Change after it |
|---|---|---|
| First benchmark (benchmark-output.txt) | Peak pressure gate passed, evacuation time gate failed | None. No parameter was tuned after seeing held-out results |

Outside testers: none yet.

## Retry (pre-registered in PLAN.md, commit 8249a83; positions locked in commit 011e7ec)

| Run | Result | Change after it |
|---|---|---|
| Retry verdict, seeds 61-80, door 1.0 m | Time gate passed (19/20, 14.9% faster vs empty; 18/20, 6.3% vs control). Stability gate failed: 6 agents inside at the 300 s cap (seeds 66, 69). Pressure gain small (1.8%, 14/20, p=0.12) | None. A second failure is final: ExitLab stops |

## Stuck-agent check (seeds 81-100)

| Found by | Problem | Change |
|---|---|---|
| Diagnosis of seeds 66 and 69 | 3 pairs of agents locked in a static arch at the door mouth, with the flow field correct | Deadlock breaker (random push after 2 s of stillness), with a regression test. Result: 0 stuck in 60 runs |
