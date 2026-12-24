"""Coverage of the delta-method and MOVER 95% intervals for RERI and AP in small four-by-two tables.

Extends scripts/small_cells.py (delta only) with Zou's MOVER limits, the second interval the worksheet
shows, and with one case-control scenario. Cohort tables: group counts drawn from binomials with known
risks (the three small_cells.py scenarios). Case-control tables: fixed numbers of cases and controls,
exposure groups drawn from multinomials whose probabilities are the Rothman and Keller (1972) proportions,
so the true odds ratios equal that table's (RERI 3.740). Tables with an empty cell (or, for cohorts, a
full one) are skipped and their share reported. For each interval: coverage, the share of misses on each
side, and the median width.

Run: uv run python scripts/coverage_delta_mover.py   (about 1 minute; writes results/coverage_delta_mover.csv)
"""

from __future__ import annotations

import csv
from pathlib import Path

import numpy as np

from addint import from_counts, log_ratios, zou_from_log_ratios

ROOT = Path(__file__).resolve().parents[1]
REPS = 10_000
SEED = 20261205

COHORT = {
    "nitrates risks": ([0.158, 0.196, 0.176, 0.281], [709, 138, 380, 57]),
    "additive truth": ([0.05, 0.10, 0.15, 0.20], [300, 150, 150, 100]),
    "strong synergy": ([0.02, 0.06, 0.06, 0.24], [400, 150, 150, 100]),
}
COHORT_SCALES = [0.25, 0.5, 1, 2, 5]

# Rothman and Keller (1972) as coded on the epiR help page: groups 00, 10, 01, 11
RK_CASES = np.array([3, 6, 8, 225])
RK_CONTROLS = np.array([20, 12, 18, 166])
CC_SCALES = [1, 2, 5, 10]


def truth_from_ratios(r10, r01, r11):
    reri = r11 - r10 - r01 + 1
    return {"reri": reri, "ap": reri / r11}


def cohort_truth(risks):
    r = np.asarray(risks)
    return truth_from_ratios(*(r[1:] / r[0]))


def cc_truth():
    odds = (RK_CASES / RK_CASES.sum()) / (RK_CONTROLS / RK_CONTROLS.sum())
    return truth_from_ratios(*(odds[1:] / odds[0]))


def summarize(name, design, scale, sizes, expected, intervals, used, t):
    row = {
        "scenario": name,
        "design": design,
        "scale": scale,
        "sizes": sizes,
        "expected_00_10_01_11": expected,
        "tables_used_share": round(used / REPS, 4),
        "true_reri": round(t["reri"], 4),
        "true_ap": round(t["ap"], 4),
    }
    for m in ("reri", "ap"):
        for method in ("delta", "mover"):
            lo = np.array([iv[m][method][0] for iv in intervals])
            hi = np.array([iv[m][method][1] for iv in intervals])
            below = np.mean(hi < t[m])  # whole interval below the truth
            above = np.mean(lo > t[m])
            row[f"{m}_{method}_coverage"] = round(1 - below - above, 6)
            row[f"{m}_{method}_miss_low"] = round(below, 6)
            row[f"{m}_{method}_miss_high"] = round(above, 6)
            row[f"{m}_{method}_median_width"] = round(float(np.median(hi - lo)), 4)
    row["reps"] = REPS
    return row


def both(a, second, design):
    d = from_counts(a, second, design)
    beta, cov = log_ratios(a, second, design)
    z = zou_from_log_ratios(beta, cov)
    return {
        "reri": {"delta": (d.reri.lower, d.reri.upper), "mover": z["reri"][1:]},
        "ap": {"delta": (d.ap.lower, d.ap.upper), "mover": z["ap"][1:]},
    }


def main() -> None:
    rng = np.random.default_rng(SEED)
    out = []
    for name, (risks, n0) in COHORT.items():
        t = cohort_truth(risks)
        for scale in COHORT_SCALES:
            n = np.maximum(np.round(np.array(n0) * scale).astype(int), 1)
            draws = rng.binomial(n, risks, size=(REPS, 4))
            ivs = [both(a, n, "risk") for a in draws if not ((a == 0).any() or (a >= n).any())]
            out.append(
                summarize(
                    name,
                    "cohort",
                    scale,
                    "/".join(map(str, n)),
                    "/".join(f"{x:.1f}" for x in n * np.array(risks)),
                    ivs,
                    len(ivs),
                    t,
                )
            )
            print(out[-1])
    t = cc_truth()
    p_case = RK_CASES / RK_CASES.sum()
    p_ctrl = RK_CONTROLS / RK_CONTROLS.sum()
    for scale in CC_SCALES:
        n_case, n_ctrl = int(RK_CASES.sum() * scale), int(RK_CONTROLS.sum() * scale)
        cases = rng.multinomial(n_case, p_case, size=REPS)
        ctrls = rng.multinomial(n_ctrl, p_ctrl, size=REPS)
        ivs = [
            both(a, c, "odds")
            for a, c in zip(cases, ctrls, strict=True)
            if (a > 0).all() and (c > 0).all()
        ]
        out.append(
            summarize(
                "Rothman and Keller proportions",
                "case-control",
                scale,
                f"{n_case} cases/{n_ctrl} controls",
                "/".join(f"{x:.1f}" for x in n_case * p_case),
                ivs,
                len(ivs),
                t,
            )
        )
        print(out[-1])
    with open(ROOT / "results/coverage_delta_mover.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0]))
        w.writeheader()
        w.writerows(out)


if __name__ == "__main__":
    main()
