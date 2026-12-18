"""RERI, AP and S with delta-method confidence intervals.

Parameters are the log relative risks (or log odds ratios, or log hazard ratios) of the
three disjoint exposure groups against the doubly unexposed group, in the order
(b10, b01, b11), with their 3x3 covariance matrix. This is the input the Hosmer and
Lemeshow (1992) delta method needs, and the same input the Andersson et al. (2005) Excel sheet
asks for.

RERI = RR11 - RR10 - RR01 + 1
AP   = RERI / RR11                                 (the proportion usually reported)
AP*  = RERI / (RR11 - 1) = 1 - 1/S                 (the proportion of the joint excess; VanderWeele 2013
                                                    says Rothman 1986 defined it too)
S    = (RR11 - 1) / ((RR10 - 1) + (RR01 - 1))   (interval on the log scale)
"""

from __future__ import annotations

from dataclasses import dataclass
from math import log, sqrt

import numpy as np
from scipy.stats import norm


@dataclass(frozen=True)
class Estimate:
    est: float
    lower: float
    upper: float
    se: float  # standard error on the scale the interval was built on (log scale for S)
    p: float  # two-sided Wald p-value for RERI = 0, AP = 0, or S = 1 (log scale)


@dataclass(frozen=True)
class Interaction:
    rr10: float
    rr01: float
    rr11: float
    reri: Estimate
    ap: Estimate
    s: Estimate | None  # None when S is undefined (RR11 <= 1 or RR10 + RR01 <= 2)
    ap_star: Estimate | None = None  # None when RR11 <= 1


def _wald(est: float, se: float, z: float, log_scale: bool = False) -> Estimate:
    if log_scale:
        p = float(2 * norm.sf(abs(log(est)) / se))
        # an S whose denominator is near zero has a huge SE: the limits may be 0 or infinity
        with np.errstate(over="ignore"):
            lo, hi = (float(np.exp(log(est) + k * z * se)) for k in (-1, 1))
        return Estimate(est, lo, hi, se, p)
    return Estimate(est, est - z * se, est + z * se, se, float(2 * norm.sf(abs(est) / se)))


def from_coefficients(beta, cov, level: float = 0.95, z: float | None = None) -> Interaction:
    """beta = (ln RR10, ln RR01, ln RR11); cov = 3x3 covariance matrix of beta.

    z overrides the normal quantile (the Andersson workbook uses 1.96, not 1.959964).
    """
    b = np.asarray(beta, dtype=float)
    v = np.asarray(cov, dtype=float)
    if b.shape != (3,) or v.shape != (3, 3):
        raise ValueError("beta must have 3 entries and cov must be 3x3")
    if z is None:
        z = float(norm.ppf(1 - (1 - level) / 2))
    r10, r01, r11 = np.exp(b)

    reri = r11 - r10 - r01 + 1
    g_reri = np.array([-r10, -r01, r11])
    reri_e = _wald(reri, sqrt(g_reri @ v @ g_reri), z)

    ap = reri / r11
    g_ap = np.array([-r10 / r11, -r01 / r11, -(1 - r10 - r01) / r11])
    ap_e = _wald(ap, sqrt(g_ap @ v @ g_ap), z)

    s_e = None
    if r11 > 1 and r10 + r01 > 2:
        s = (r11 - 1) / (r10 + r01 - 2)
        d = r10 + r01 - 2
        g_s = np.array([-r10 / d, -r01 / d, r11 / (r11 - 1)])  # gradient of ln S
        s_e = _wald(s, sqrt(g_s @ v @ g_s), z, log_scale=True)
    star_e = None
    if r11 > 1:
        d1 = r11 - 1
        g_star = np.array([-r10 / d1, -r01 / d1, r11 * (r10 + r01 - 2) / d1**2])
        star_e = _wald(reri / d1, sqrt(g_star @ v @ g_star), z)
    return Interaction(float(r10), float(r01), float(r11), reri_e, ap_e, s_e, star_e)


def log_ratios(a, n, design: str = "risk"):
    """(beta, cov) of (ln R10, ln R01, ln R11) from four groups ordered 00, 10, 01, 11.

    a = outcome counts (cases); n = group totals (cohort, design="risk"), non-case counts
    (case-control, design="odds") or person-time (design="rate"). Unadjusted ratios against
    the 00 group; no zero cells. The three ratios share the 00 group, so every covariance is
    the variance of its log term.
    """
    a = np.asarray(a, dtype=float)
    n = np.asarray(n, dtype=float)
    if a.shape != (4,) or n.shape != (4,):
        raise ValueError("a and n need four entries each, ordered 00, 10, 01, 11")
    if (a <= 0).any() or (n <= 0).any():
        raise ValueError("every cell must be positive")
    if design == "risk":
        if (a >= n).any():
            raise ValueError("cases cannot exceed the group total")
        base = 1 / a[0] - 1 / n[0]
        var = [1 / a[i] - 1 / n[i] + base for i in (1, 2, 3)]
    elif design == "odds":
        base = 1 / a[0] + 1 / n[0]
        var = [1 / a[i] + 1 / n[i] + base for i in (1, 2, 3)]
    elif design == "rate":
        base = 1 / a[0]
        var = [1 / a[i] + base for i in (1, 2, 3)]
    else:
        raise ValueError("design must be 'risk', 'odds' or 'rate'")
    lr = np.log(a[1:] / n[1:]) - log(a[0] / n[0])
    cov = np.full((3, 3), base)
    cov[np.diag_indices(3)] = var
    return lr, cov


def from_counts(a, n, design: str = "risk", level: float = 0.95) -> Interaction:
    """Measures from the four groups ordered 00, 10, 01, 11 (see log_ratios for a, n, design)."""
    lr, cov = log_ratios(a, n, design)
    return from_coefficients(lr, cov, level)
