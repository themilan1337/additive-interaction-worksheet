"""The port of Zou's SAS code against interactionR's MOVER, and the rate design against epiR.

Reference numbers: results/r_validation.json, written by scripts/r/validate.R (epiR 3.0.1, interactionR 0.1.7).
"""

import json
from pathlib import Path

import pytest

from addint import from_counts, log_ratios, zou_from_log_ratios

R = json.loads((Path(__file__).resolve().parents[1] / "results" / "r_validation.json").read_text())


def _second(c):
    # the R script stores non-cases for cohort tables; addint wants group totals there
    if c["design"] == "risk":
        return [a + b for a, b in zip(c["cases"], c["other"], strict=True)]
    return c["other"]


@pytest.mark.parametrize("c", [c for c in R["cases"] if not c["recode"]], ids=lambda c: c["id"])
def test_zou_port_matches_interactionr_mover(c):
    beta, cov = log_ratios(c["cases"], _second(c), c["design"])
    z = zou_from_log_ratios(beta, cov)
    for m in ("reri", "ap"):
        assert z[m] == pytest.approx(c["interactionR_mover"][m], rel=1e-6)


@pytest.mark.parametrize("c", [c for c in R["cases"] if not c["recode"]], ids=lambda c: c["id"])
def test_delta_matches_epir(c):
    r = from_counts(c["cases"], _second(c), c["design"])
    for ours, key in ((r.reri, "reri"), (r.ap, "apab"), (r.s, "s")):
        if (
            ours is None
        ):  # addint leaves S out when both excesses are negative; the worksheet does not
            continue
        assert (ours.est, ours.lower, ours.upper) == pytest.approx(c["epiR"][key], rel=1e-6)


def test_rothman_keller_mover_by_hand():
    # Zou's MOVER on the Rothman and Keller table (cases 3, 6, 8, 225; controls 20, 12, 18, 166)
    beta, cov = log_ratios([3, 6, 8, 225], [20, 12, 18, 166], "odds")
    z = zou_from_log_ratios(beta, cov)
    assert z["reri"] == pytest.approx((3.73985, -11.42977, 21.87222), abs=1e-5)
    assert z["ap"] == pytest.approx((0.41388, -0.37751, 0.81132), abs=1e-5)


def test_zou_port_undefined_or_huge_s():
    # R10 + R01 = 2 leaves S undefined; RERI and AP limits must still come back (simulation tables hit this)
    beta, cov = log_ratios([10, 10, 10, 20], [100, 100, 100, 100], "rate")
    z = zou_from_log_ratios(beta, cov)
    assert z["s"] is None
    assert z["reri"][1] < z["reri"][0] < z["reri"][2]
