"""Crude versus confounder-stratified RERI and AP in four constructed cohorts.

A binary confounder C changes the risk by a fixed factor in every exposure group, so the risk ratios of exposures A and
B are the same in both strata of C and the true RERI is known. C is associated with both exposures through
P(C = 1 | group). The crude table collapses C. These are exact expected values (no sampling), so any difference between
the crude and the true RERI is confounding, not chance. The worksheet's Python twin (addint.from_counts) is run on the
crude table and on each stratum, at 10 million people per group, to confirm the closed-form values.

Writes results/crude_vs_stratified.csv.
Run from the repository root: uv run python scripts/crude_vs_stratified.py
"""

from __future__ import annotations

import csv
from pathlib import Path

from addint import from_counts

ROOT = Path(__file__).resolve().parents[1]
N = 10_000_000  # people per exposure group, only to feed integer counts to from_counts

# name -> (risk of C = 0 stratum, risk of C = 1 stratum, risk ratios of groups 00/10/01/11, P(C = 1 | group))
SCENARIOS = {
    "No confounding": (0.01, 0.04, (1, 2, 2, 5), (0.4, 0.4, 0.4, 0.4)),
    "Confounder raises risk, more common when exposed": (
        0.01,
        0.04,
        (1, 2, 2, 5),
        (0.2, 0.4, 0.4, 0.6),
    ),
    "Confounder lowers risk, more common when exposed": (
        0.04,
        0.01,
        (1, 2, 2, 5),
        (0.2, 0.4, 0.4, 0.6),
    ),
    "Exact additivity, confounder raises risk": (0.01, 0.04, (1, 2, 2, 3), (0.2, 0.4, 0.4, 0.6)),
}


def measures(risks):
    """RERI, AP from four risks ordered 00, 10, 01, 11."""
    r10, r01, r11 = (r / risks[0] for r in risks[1:])
    reri = r11 - r10 - r01 + 1
    return reri, reri / r11


def counts(risks):
    cases = [round(r * N) for r in risks]
    return cases, [N] * 4


def scenario(name):
    p0, p1, rr, pc = SCENARIOS[name]
    stratum = [[p * r for r in rr] for p in (p0, p1)]  # risks by stratum and group
    crude = [(1 - c) * stratum[0][g] + c * stratum[1][g] for g, c in enumerate(pc)]
    true_reri, true_ap = measures([float(r) for r in rr])
    crude_reri, crude_ap = measures(crude)
    # worksheet twin on the crude table and on each stratum's own table
    got = from_counts(*counts(crude), "risk")
    s0, s1 = (from_counts(*counts(s), "risk") for s in stratum)
    return {
        "scenario": name,
        "risk_c0": p0,
        "risk_c1": p1,
        "risk_ratios_00_10_01_11": "/".join(str(r) for r in rr),
        "p_c1_by_group_00_10_01_11": "/".join(str(c) for c in pc),
        "true_reri": true_reri,
        "true_ap": true_ap,
        "crude_reri": crude_reri,
        "crude_ap": crude_ap,
        "worksheet_crude_reri": got.reri.est,
        "worksheet_crude_ap": got.ap.est,
        "worksheet_stratum0_reri": round(s0.reri.est, 9),
        "worksheet_stratum1_reri": round(s1.reri.est, 9),
    }


def main():
    rows = [scenario(n) for n in SCENARIOS]
    with open(ROOT / "results" / "crude_vs_stratified.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        for r in rows:
            w.writerow({k: (f"{v + 0.0:.6f}" if isinstance(v, float) else v) for k, v in r.items()})
    for r in rows:
        print(
            f"{r['scenario']}: true RERI {r['true_reri']:.2f}, crude {r['crude_reri']:.2f}; "
            f"true AP {r['true_ap']:.2f}, crude {r['crude_ap']:.2f}"
        )


if __name__ == "__main__":
    main()
