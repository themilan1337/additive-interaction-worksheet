"""How do 95% delta-method intervals for RERI, AP and S behave when the cells are small?

A parametric simulation, nothing more: group counts are drawn from binomials with known risks,
each table goes through `addint.from_counts` (the Python implementation in src/addint),
and we count how often the interval contains the true value. Tables with an empty or full cell are
skipped, as from_counts refuses them, and their share is reported.

Run: uv run python scripts/small_cells.py   (about 1 minute; writes results/small_cells.csv)
"""

from __future__ import annotations

import csv
from pathlib import Path

import numpy as np

from addint import from_counts

ROOT = Path(__file__).resolve().parents[1]
REPS = 10_000
SEED = 20261124

# risks in the groups 00, 10, 01, 11 and group sizes (before scaling)
SCENARIOS = {
    # risks of the nitrates example (Stata manual, example 1), where RERI is about 0.4
    "nitrates risks": ([0.158, 0.196, 0.176, 0.281], [709, 138, 380, 57]),
    # exactly additive: RR10 = 2, RR01 = 3, so RR11 = 4 and RERI = 0, AP = 0, S = 1
    "additive truth": ([0.05, 0.10, 0.15, 0.20], [300, 150, 150, 100]),
    # strong super-additivity, RR11 = 12 with RR10 = RR01 = 3: RERI = 7
    "strong synergy": ([0.02, 0.06, 0.06, 0.24], [400, 150, 150, 100]),
}
SCALES = [0.25, 0.5, 1, 2, 5]


def truth(r):
    r00, r10, r01, r11 = r
    rr10, rr01, rr11 = r10 / r00, r01 / r00, r11 / r00
    reri = rr11 - rr10 - rr01 + 1
    s = (rr11 - 1) / (rr10 + rr01 - 2) if rr10 + rr01 > 2 else None
    return {"reri": reri, "ap": reri / rr11, "s": s}


def main() -> None:
    rng = np.random.default_rng(SEED)
    out = []
    for name, (risks, n0) in SCENARIOS.items():
        t = truth(risks)
        for scale in SCALES:
            n = np.maximum(np.round(np.array(n0) * scale).astype(int), 1)
            draws = rng.binomial(n, risks, size=(REPS, 4))
            hit = {"reri": 0, "ap": 0, "s": 0}
            rej = {"reri": 0, "ap": 0, "s": 0}
            used = s_used = 0
            for a in draws:
                if (a == 0).any() or (a >= n).any():
                    continue
                used += 1
                r = from_counts(a, n, "risk")
                for m in ("reri", "ap"):
                    e = getattr(r, m)
                    hit[m] += e.lower <= t[m] <= e.upper
                    rej[m] += e.p < 0.05
                if r.s is not None and t["s"] is not None:
                    s_used += 1
                    hit["s"] += r.s.lower <= t["s"] <= r.s.upper
                    rej["s"] += r.s.p < 0.05
            out.append(
                {
                    "scenario": name,
                    "scale": scale,
                    "group_sizes": "/".join(map(str, n)),
                    "expected_cases": "/".join(f"{x:.1f}" for x in n * np.array(risks)),
                    "tables_used_share": round(used / REPS, 4),
                    "true_reri": round(t["reri"], 4),
                    "true_ap": round(t["ap"], 4),
                    "true_s": round(t["s"], 4) if t["s"] else "",
                    "coverage_reri": round(hit["reri"] / used, 4) if used else "",
                    "coverage_ap": round(hit["ap"] / used, 4) if used else "",
                    "coverage_s": round(hit["s"] / s_used, 4) if s_used else "",
                    "s_defined_share": round(s_used / used, 4) if used else "",
                    "p_below_005_reri": round(rej["reri"] / used, 4) if used else "",
                    "p_below_005_ap": round(rej["ap"] / used, 4) if used else "",
                    "reps": REPS,
                }
            )
            print(out[-1])
    with open(ROOT / "results/small_cells.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0]))
        w.writeheader()
        w.writerows(out)


if __name__ == "__main__":
    main()
