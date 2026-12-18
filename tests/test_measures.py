"""Checks against numbers published by other tools. No network, no data files."""

import numpy as np
import pytest

from addint import from_coefficients, from_counts

# Stata manual, [R] reri, example 1 (published output), tube defects, drug x nitrate.
STATA = {
    "reri": (0.4222523, -0.466172, 1.310677),
    "ap": (0.2376286, -0.1910276, 0.6662848),
    "s": (2.190483, 0.3548285, 13.52263),
}
# Counts behind that example (computed from nitrates.dta, n = 1,284): cases and totals for
# the groups 00, 10 (drug only), 01 (nitrate only), 11.
NITRATES_A = [112, 27, 67, 16]
NITRATES_N = [709, 138, 380, 57]

# Andersson et al. 2005 Excel sheet, default data (gene x smoking, rheumatoid arthritis).
ANDERSSON_BETA = [0.96205, 0.84574, 1.87127]
ANDERSSON_COV = [
    [0.06893, 0.05172, 0.05188],
    [0.05172, 0.09493, 0.05276],
    [0.05188, 0.05276, 0.07596],
]
ANDERSSON = {  # values the workbook displays for those inputs
    "reri": (2.5497846719328416, 0.1792819557110059, 4.920287388154677),
    "ap": (0.39248337993361043, 0.12959516369648466, 0.6553715961707363),
    "s": (1.8652849850587092, 1.0536052365397353, 3.3022691562469775),
}

# Rothman and Keller 1972 data (alcohol, smoking, mouth and pharynx cancer), groups 00, 10
# (alcohol only), 01 (smoking only), 11. Cases and controls as coded in the epiR help page.
RK_CASES = [3, 6, 8, 225]
RK_CONTROLS = [20, 12, 18, 166]


def close(got, want, tol):
    assert got == pytest.approx(want, abs=tol)


def test_stata_manual_example():
    r = from_counts(NITRATES_A, NITRATES_N, "risk")
    for name in ("reri", "ap", "s"):
        e = getattr(r, name)
        for got, want in zip((e.est, e.lower, e.upper), STATA[name], strict=True):
            close(got, want, 3e-5 * max(1.0, abs(want)))


def test_andersson_workbook_default_data():
    r = from_coefficients(ANDERSSON_BETA, ANDERSSON_COV, z=1.96)
    for name in ("reri", "ap", "s"):
        e = getattr(r, name)
        for got, want in zip((e.est, e.lower, e.upper), ANDERSSON[name], strict=True):
            close(got, want, 1e-6)


def test_hosmer_lemeshow_rothman_keller():
    r = from_counts(RK_CASES, RK_CONTROLS, "odds")
    # published RERI 3.73 or 3.74 with 95% CI -1.84 to 9.32 (rounded to two decimals)
    close(r.reri.est, 3.74, 0.011)
    close(r.reri.lower, -1.84, 0.006)
    close(r.reri.upper, 9.32, 0.006)


def test_gradients_match_numerical_derivatives():
    beta = np.array(ANDERSSON_BETA)
    cov = np.array(ANDERSSON_COV)
    r = from_coefficients(beta, cov)

    def reri(b):
        e = np.exp(b)
        return e[2] - e[0] - e[1] + 1

    h = 1e-6
    g = np.array(
        [
            (reri(beta + h * np.eye(3)[i]) - reri(beta - h * np.eye(3)[i])) / (2 * h)
            for i in range(3)
        ]
    )
    close(r.reri.se, float(np.sqrt(g @ cov @ g)), 1e-6)


def test_ap_is_reri_over_rr11_and_zero_under_additivity():
    # RR10 = 2, RR01 = 3, RR11 = 4 is exactly additive: RERI = 0, AP = 0, S = 1
    r = from_coefficients(np.log([2, 3, 4]), np.eye(3) * 0.1)
    close(r.reri.est, 0, 1e-12)
    close(r.ap.est, 0, 1e-12)
    close(r.s.est, 1, 1e-12)


def test_s_undefined_when_no_positive_effects():
    r = from_coefficients(np.log([0.5, 0.8, 0.6]), np.eye(3) * 0.1)
    assert r.s is None


def test_zero_cell_is_refused():
    with pytest.raises(ValueError):
        from_counts([0, 5, 5, 5], [10, 10, 10, 10])


# --- identities, all three gradients, p-values, simulation ---


def _all_three(b):
    e = np.exp(b)
    reri = e[2] - e[0] - e[1] + 1
    return np.array([reri, reri / e[2], np.log((e[2] - 1) / (e[0] + e[1] - 2))])


def test_every_gradient_matches_central_differences():
    """Delta-method standard errors of RERI, AP and ln S equal those from numerical derivatives."""
    beta = np.log([2.4, 1.9, 5.1])
    cov = np.array([[0.09, 0.03, 0.03], [0.03, 0.12, 0.03], [0.03, 0.03, 0.08]])
    r = from_coefficients(beta, cov)
    h = 1e-6
    jac = np.array(
        [
            (_all_three(beta + h * np.eye(3)[i]) - _all_three(beta - h * np.eye(3)[i])) / (2 * h)
            for i in range(3)
        ]
    ).T  # rows: RERI, AP, ln S
    se = np.sqrt(np.einsum("ij,jk,ik->i", jac, cov, jac))
    close(r.reri.se, se[0], 1e-7)
    close(r.ap.se, se[1], 1e-7)
    close(r.s.se, se[2], 1e-7)


def test_identities_between_the_three_measures():
    """AP = RERI / RR11, and 1 - 1/S = RERI / (RR11 - 1): holds for any RR above 1."""
    rng = np.random.default_rng(7)
    for _ in range(200):
        rr10, rr01 = rng.uniform(1.01, 6, 2)
        rr11 = rng.uniform(1.01, 15)
        r = from_coefficients(np.log([rr10, rr01, rr11]), np.eye(3) * 0.05)
        reri = rr11 - rr10 - rr01 + 1
        close(r.reri.est, reri, 1e-9)
        close(r.ap.est, reri / rr11, 1e-12)
        if rr10 + rr01 > 2:
            close(1 - 1 / r.s.est, reri / (rr11 - 1), 1e-9)


def test_measures_in_risks_equal_measures_in_ratios():
    """RERI = (R11 - R10 - R01 + R00) / R00 and S in risks, for any baseline risk R00."""
    r00, r10, r01, r11 = 0.02, 0.07, 0.05, 0.19
    r = from_coefficients(np.log([r10 / r00, r01 / r00, r11 / r00]), np.eye(3) * 0.05)
    close(r.reri.est, (r11 - r10 - r01 + r00) / r00, 1e-12)
    close(r.ap.est, (r11 - r10 - r01 + r00) / r11, 1e-12)
    close(r.s.est, (r11 - r00) / ((r10 - r00) + (r01 - r00)), 1e-12)


def test_stata_standard_errors_and_p_values():
    r = from_counts(NITRATES_A, NITRATES_N, "risk")
    close(r.reri.se, 0.453286, 1e-4)
    close(r.ap.se, 0.2187062, 1e-4)
    close(r.s.est * r.s.se, 2.034328, 1e-4)  # Stata shows the SE of S on the S scale
    close(r.reri.p, 0.352, 5e-4)
    close(r.ap.p, 0.277, 5e-4)
    close(r.s.p, 0.398, 5e-4)  # Stata: test of S = 1


def test_delta_se_matches_simulation():
    """With the nitrates risks and 20 times the sample, a simulation reproduces the delta spread.

    (At the original sample size the AP spread is about 15% above the delta value: see
    a simulation.)"""
    rng = np.random.default_rng(20261124)
    n = np.array(NITRATES_N) * 20
    p = np.array(NITRATES_A) / np.array(NITRATES_N)
    cases = rng.binomial(n, p, size=(40000, 4))
    ok = (cases > 0).all(axis=1) & (cases < n).all(axis=1)
    cases = cases[ok]
    a = cases / n
    rr = a[:, 1:] / a[:, [0]]
    reri = rr[:, 2] - rr[:, 0] - rr[:, 1] + 1
    ap = reri / rr[:, 2]
    base = np.array(NITRATES_A) / np.array(NITRATES_N)
    var = [1 / (n[i] * base[i]) - 1 / n[i] for i in range(4)]  # variance of ln(a_i / n_i)
    cov = np.full((3, 3), var[0])
    cov[np.diag_indices(3)] = [var[i] + var[0] for i in (1, 2, 3)]
    d = from_coefficients(np.log(base[1:] / base[0]), cov)
    assert reri.std() == pytest.approx(d.reri.se, rel=0.03)
    assert ap.std() == pytest.approx(d.ap.se, rel=0.03)


def test_worked_example_by_hand():
    """Rothman and Keller table: every step recomputed with plain arithmetic."""
    a, b = RK_CASES, RK_CONTROLS
    base = a[0] / b[0]
    or10, or01, or11 = (a[i] / b[i] / base for i in (1, 2, 3))
    close(or10, 10 / 3, 1e-12)
    close(or01, 80 / 27, 1e-12)
    close(or11, 750 / 83, 1e-12)
    reri = or11 - or10 - or01 + 1
    close(reri, 3.7398482820, 1e-9)
    close(reri / or11, 0.4138765432, 1e-9)
    close((or11 - 1) / (or10 + or01 - 2), 1.8704819277, 1e-9)
    r = from_counts(a, b, "odds")
    close(r.reri.est, reri, 1e-12)


def test_ap_star_is_one_minus_inverse_s_with_matching_gradient():
    """AP* = RERI / (RR11 - 1): equals 1 - 1/S, and its delta SE matches finite differences."""
    beta = np.log([2.4, 1.9, 5.1])
    cov = np.array([[0.09, 0.03, 0.03], [0.03, 0.12, 0.03], [0.03, 0.03, 0.08]])
    r = from_coefficients(beta, cov)
    close(r.ap_star.est, 1 - 1 / r.s.est, 1e-12)
    close(r.ap_star.est, r.reri.est / (r.rr11 - 1), 1e-12)

    def star(b):
        e = np.exp(b)
        return (e[2] - e[0] - e[1] + 1) / (e[2] - 1)

    h = 1e-6
    g = np.array(
        [
            (star(beta + h * np.eye(3)[i]) - star(beta - h * np.eye(3)[i])) / (2 * h)
            for i in range(3)
        ]
    )
    close(r.ap_star.se, float(np.sqrt(g @ cov @ g)), 1e-7)
    # delta identity: SE(AP*) = SE(ln S) / S
    close(r.ap_star.se, r.s.se / r.s.est, 1e-9)
    assert from_coefficients(np.log([0.5, 0.8, 0.9]), np.eye(3) * 0.1).ap_star is None


def test_s_interval_matches_rothman_1976_formulas():
    """Rothman 1976 (Am J Epidemiol 103:506), equations 2, 3 and 5 to 8: S = (RR11 - 1)/(RR10 + RR01 - 2) with a
    log-scale interval whose variance comes from the case-control variances and covariances of the odds ratios
    (shared reference group, cases b and controls d). The worksheet's S interval must equal it."""
    b, d = RK_CASES[0], RK_CONTROLS[0]
    a = dict(zip(("10", "01", "11"), RK_CASES[1:], strict=True))
    c = dict(zip(("10", "01", "11"), RK_CONTROLS[1:], strict=True))
    rr = {k: a[k] * d / (c[k] * b) for k in a}
    var = {k: rr[k] ** 2 * (1 / a[k] + 1 / c[k] + 1 / b + 1 / d) for k in a}  # equation 6

    def cov(x, y):  # equations 7 and 8
        return rr[x] * rr[y] * (1 / b + 1 / d)

    den = rr["10"] + rr["01"] - 2
    s = (rr["11"] - 1) / den
    v = (  # equation 5
        var["11"] / (rr["11"] - 1) ** 2
        + (var["01"] + var["10"] + 2 * cov("01", "10")) / den**2
        - 2 * (cov("11", "01") + cov("11", "10")) / ((rr["11"] - 1) * den)
    )
    z = 1.959963984540054
    lo, hi = s * np.exp(-z * np.sqrt(v)), s * np.exp(z * np.sqrt(v))
    got = from_counts(RK_CASES, RK_CONTROLS, "odds").s
    assert got.est == pytest.approx(s, rel=1e-9)
    assert got.lower == pytest.approx(lo, rel=1e-9)
    assert got.upper == pytest.approx(hi, rel=1e-9)
