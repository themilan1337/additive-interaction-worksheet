"""A worked example: the Rothman and Keller (1972) alcohol x smoking table.

Every intermediate number is computed here with plain arithmetic (a second implementation), then
compared with `addint.from_counts` and with central finite differences; the script stops if they
disagree. Writes results/worked_example.json.

Counts as coded in the epiR help page for epi.interaction (cases, controls; groups ordered
neither, alcohol only, smoking only, both). The odds ratio stands in for the risk ratio, which
holds when the outcome is rare.

Run: uv run python scripts/worked_example.py
"""

import json
from math import log, sqrt
from pathlib import Path

import numpy as np
from scipy.stats import norm

from addint import from_counts

ROOT = Path(__file__).resolve().parents[1]
CASES = [3, 6, 8, 225]
CONTROLS = [20, 12, 18, 166]
GROUPS = ["neither", "alcohol only", "smoking only", "both"]
Z = float(norm.ppf(0.975))


def main() -> None:
    a, b = CASES, CONTROLS
    odds = [x / y for x, y in zip(a, b, strict=True)]
    or10, or01, or11 = (o / odds[0] for o in odds[1:])
    reri = or11 - or10 - or01 + 1
    ap = reri / or11
    s = (or11 - 1) / ((or10 - 1) + (or01 - 1))

    # variances of the three log odds ratios, and their covariance (they share the 00 group)
    base = 1 / a[0] + 1 / b[0]
    var = [1 / a[i] + 1 / b[i] + base for i in (1, 2, 3)]
    cov = np.full((3, 3), base)
    cov[np.diag_indices(3)] = var
    # gradients with respect to (ln OR10, ln OR01, ln OR11)
    g_reri = np.array([-or10, -or01, or11])
    g_ap = np.array([-or10 / or11, -or01 / or11, (or10 + or01 - 1) / or11])
    d = or10 + or01 - 2
    g_lns = np.array([-or10 / d, -or01 / d, or11 / (or11 - 1)])
    ap_star = reri / (or11 - 1)
    g_star = np.array(
        [-or10 / (or11 - 1), -or01 / (or11 - 1), or11 * (or10 + or01 - 2) / (or11 - 1) ** 2]
    )
    se = {
        m: float(sqrt(g @ cov @ g))
        for m, g in (("reri", g_reri), ("ap", g_ap), ("lns", g_lns), ("star", g_star))
    }

    out = {
        "groups": GROUPS,
        "cases": a,
        "controls": b,
        "odds": odds,
        "or": {"or10": or10, "or01": or01, "or11": or11},
        "log_or": [log(x) for x in (or10, or01, or11)],
        "var_log_or": var,
        "cov_shared_reference": base,
        "reri": {
            "est": reri,
            "se": se["reri"],
            "lo": reri - Z * se["reri"],
            "hi": reri + Z * se["reri"],
        },
        "ap": {"est": ap, "se": se["ap"], "lo": ap - Z * se["ap"], "hi": ap + Z * se["ap"]},
        "ap_star": {
            "est": ap_star,
            "se": se["star"],
            "lo": ap_star - Z * se["star"],
            "hi": ap_star + Z * se["star"],
            "p": float(2 * norm.sf(abs(ap_star) / se["star"])),
        },
        "s": {
            "est": s,
            "se_log": se["lns"],
            "lo": s * np.exp(-Z * se["lns"]),
            "hi": s * np.exp(Z * se["lns"]),
        },
        "p": {
            "reri": float(2 * norm.sf(abs(reri) / se["reri"])),
            "ap": float(2 * norm.sf(abs(ap) / se["ap"])),
            "s": float(2 * norm.sf(abs(log(s)) / se["lns"])),
        },
        "one_minus_inverse_s": 1 - 1 / s,
        "z": Z,
    }

    # second route 1: the library
    r = from_counts(a, b, "odds")
    for m in ("reri", "ap"):
        e, lib = out[m], getattr(r, m)
        assert abs(e["est"] - lib.est) < 1e-9 and abs(e["lo"] - lib.lower) < 1e-9
        assert abs(e["hi"] - lib.upper) < 1e-9 and abs(e["se"] - lib.se) < 1e-9
    st = r.ap_star
    assert abs(out["ap_star"]["est"] - st.est) < 1e-9 and abs(out["ap_star"]["se"] - st.se) < 1e-9
    assert abs(out["s"]["lo"] - r.s.lower) < 1e-9 and abs(out["s"]["hi"] - r.s.upper) < 1e-9
    # second route 2: central finite differences of the three measures in the log odds ratios
    beta = np.array(out["log_or"])

    def measures(bb):
        e = np.exp(bb)
        rr = e[2] - e[0] - e[1] + 1
        return np.array([rr, rr / e[2], np.log((e[2] - 1) / (e[0] + e[1] - 2)), rr / (e[2] - 1)])

    h = 1e-6
    jac = np.array(
        [
            (measures(beta + h * np.eye(3)[i]) - measures(beta - h * np.eye(3)[i])) / (2 * h)
            for i in range(3)
        ]
    ).T
    fd = np.sqrt(np.einsum("ij,jk,ik->i", jac, cov, jac))
    out["finite_difference_se"] = {"reri": fd[0], "ap": fd[1], "lns": fd[2], "star": fd[3]}
    assert np.allclose(fd, [se["reri"], se["ap"], se["lns"], se["star"]], atol=1e-7)
    # the identity between S and the proportion of the joint excess
    assert abs(out["one_minus_inverse_s"] - out["ap_star"]["est"]) < 1e-12

    (ROOT / "results/worked_example.json").write_text(
        json.dumps(out, indent=1, default=float) + "\n"
    )
    print(json.dumps(out, indent=1, default=float))


if __name__ == "__main__":
    main()
