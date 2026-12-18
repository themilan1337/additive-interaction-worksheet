"""MOVER confidence limits for RERI and AP, ported line by line from Zou's SAS code.

Source: G. Y. Zou, "On the estimation of additive interaction by use of the four-by-two
table and beyond", Am J Epidemiol 2008;168:212-224, web-only supplementary file
kwn104_web_only_codes.pdf (PROC IML). Zou parameterizes a model with A, B and A*B terms:
b1 = ln R10, b2 = ln R01, b3 = ln R11 - ln R10 - ln R01, with their covariances v1..v23.
This port keeps his names and his steps, so it is a second, independent implementation
against which the worksheet's TypeScript (written on the four-by-two parameters directly)
is checked. His code gives S only by the delta method on the log scale, as here.
"""

from __future__ import annotations

from math import exp, log, sqrt

import numpy as np
from scipy.stats import norm


def _delta(point, var, z):
    return (point, point - z * sqrt(var), point + z * sqrt(var))


def _linear(ab, a, b, r12, r13, r23):
    point = ab[0] - a[0] - b[0] + 1
    lo = point - sqrt(
        (ab[0] - ab[1]) ** 2
        + (a[2] - a[0]) ** 2
        + (b[2] - b[0]) ** 2
        - 2 * r12 * (ab[0] - ab[1]) * (a[2] - a[0])
        - 2 * r13 * (ab[0] - ab[1]) * (b[2] - b[0])
        + 2 * r23 * (a[2] - a[0]) * (b[2] - b[0])
    )
    hi = point + sqrt(
        (ab[2] - ab[0]) ** 2
        + (a[0] - a[1]) ** 2
        + (b[0] - b[1]) ** 2
        - 2 * r12 * (ab[2] - ab[0]) * (a[0] - a[1])
        - 2 * r13 * (ab[2] - ab[0]) * (b[0] - b[1])
        + 2 * r23 * (a[0] - a[1]) * (b[0] - b[1])
    )
    return (point, lo, hi)


def _exp3(t):
    return tuple(exp(x) for x in t)


def _inv3(t):
    # 1/(point, upper, lower): the limits swap under 1/x
    return (1 / t[0], 1 / t[2], 1 / t[1])


def zou_from_model(b1, b2, b3, v1, v2, v3, v12, v13, v23, conflev=0.95):
    """Zou's PROC IML, step for step. Returns dict of (point, lower, upper)."""
    z = float(norm.ppf((1 + conflev) / 2))
    vb123 = v1 + v2 + v3 + 2 * (v12 + v13 + v23)
    r12 = (v1 + v12 + v13) / sqrt(vb123 * v1)
    r13 = (v12 + v2 + v23) / sqrt(vb123 * v2)
    r23 = v12 / sqrt(v1 * v2)
    l123new = _exp3(_delta(b1 + b2 + b3, vb123, z))
    l1new = _exp3(_delta(b1, v1, z))
    l2new = _exp3(_delta(b2, v2, z))
    reri = _linear(l123new, l1new, l2new, r12, r13, r23)

    vb23 = v2 + v3 + 2 * v23
    vb13 = v1 + v3 + 2 * v13
    ap_r12 = (v12 + v13 + v2 + 2 * v23 + v3) / sqrt(vb123 * vb23)
    ap_r13 = (v1 + 2 * v13 + v12 + v23 + v3) / sqrt(vb123 * vb13)
    ap_r23 = (v12 + v23 + v13 + v3) / sqrt(vb23 * vb13)
    ap_new1 = _inv3(l123new)
    ap_new2 = _inv3(_exp3(_delta(b2 + b3, vb23, z)))
    ap_new3 = _inv3(_exp3(_delta(b1 + b3, vb13, z)))
    ap = _linear(ap_new1, ap_new2, ap_new3, ap_r12, ap_r13, ap_r23)

    out = {"reri": reri, "ap": ap, "s": None}
    theta1 = exp(b1 + b2 + b3) - 1
    theta2 = exp(b1) + exp(b2) - 2
    s_est = theta1 / theta2 if theta2 != 0 else 0.0  # S is undefined when R10 + R01 = 2
    if s_est > 0:
        s3 = exp(b1 + b2 + b3) / (exp(b1 + b2 + b3) - 1)
        s1 = s3 - exp(b1) / (exp(b1) + exp(b2) - 2)
        s2 = s3 - exp(b2) / (exp(b1) + exp(b2) - 2)
        var_ln_s = (
            s1**2 * v1
            + s2**2 * v2
            + s3**2 * v3
            + 2 * s1 * s2 * v12
            + 2 * s1 * s3 * v13
            + 2 * s2 * s3 * v23
        )
        # an S whose denominator is near zero has a huge SE: the upper limit may overflow to infinity
        with np.errstate(over="ignore"):
            lo, hi = (float(np.exp(log(s_est) + k * z * sqrt(var_ln_s))) for k in (-1, 1))
        out["s"] = (s_est, lo, hi)
    return out


def zou_from_log_ratios(beta, cov, conflev=0.95):
    """beta = (ln R10, ln R01, ln R11) with its covariance, mapped to Zou's b1, b2, b3."""
    m = np.array([[1.0, 0, 0], [0, 1.0, 0], [-1.0, -1.0, 1.0]])
    b = m @ np.asarray(beta, dtype=float)
    v = m @ np.asarray(cov, dtype=float) @ m.T
    return zou_from_model(
        b[0], b[1], b[2], v[0, 0], v[1, 1], v[2, 2], v[0, 1], v[0, 2], v[1, 2], conflev
    )
