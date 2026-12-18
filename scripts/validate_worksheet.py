"""Build the worksheet's validation table: worksheet/src/data/validation.json.

Each check table is listed with reference values from four kinds of source:
  published   numbers printed in a manual or help page (compared within half a unit of the last printed digit)
  R           epiR 3.0.1 epi.interaction (delta) and interactionR 0.1.7 interactionR_mover (MOVER), run on a
              saturated model of the same counts by scripts/r/validate.R (results/r_validation.json)
  Zou SAS     Zou's own PROC IML code (2008 supplement), ported line by line in src/addint/zou.py
The worksheet's TypeScript must reproduce every value (worksheet/src/lib/interaction.test.ts), and the page shows
the same comparison live. Run from the repository root:
    Rscript scripts/r/validate.R && uv run python scripts/validate_worksheet.py
"""

from __future__ import annotations

import json
from pathlib import Path

from addint import log_ratios, zou_from_log_ratios

ROOT = Path(__file__).resolve().parents[1]
R = json.loads((ROOT / "results" / "r_validation.json").read_text())
OUT = ROOT / "worksheet" / "src" / "data" / "validation.json"

SOFT_TOL = 1e-6  # relative: R fits a glm (run here to a deviance tolerance of 1e-14); its coefficients carry that error
PARTS = ("est", "lower", "upper")
EPIR = "https://cran.r-project.org/package=epiR"
INTR = "https://cran.r-project.org/package=interactionR"
ZOU = "https://doi.org/10.1093/aje/kwn104"
STATA = "https://www.stata.com/manuals/rreri.pdf"
EPIR_HELP = "https://search.r-project.org/CRAN/refmans/epiR/html/epi.interaction.html"


def published(tool, url, measure, method, values, decimals=None, rel=None):
    """decimals: rounded as printed (half a unit of the last digit). rel: a relative tolerance, for output of a
    program that fits a model (Stata) and so carries its own convergence error."""

    def tol(v):
        return rel * max(1.0, abs(v)) if rel else 0.5 * 10**-decimals + 1e-9

    return [
        {
            "tool": tool,
            "url": url,
            "kind": "published",
            "measure": measure,
            "method": method,
            "part": p,
            "value": v,
            "tol": tol(v),
        }
        for p, v in zip(PARTS, values, strict=True)
        if v is not None
    ]


def software(tool, url, measure, method, values, rel=SOFT_TOL):
    return [
        {
            "tool": tool,
            "url": url,
            "kind": "run",
            "measure": measure,
            "method": method,
            "part": p,
            "value": float(v),
            "tol": rel * max(1.0, abs(float(v))),
        }
        for p, v in zip(PARTS, values, strict=True)
    ]


def r_case(case_id, recode=False):
    return next(c for c in R["cases"] if c["id"] == case_id and c["recode"] == recode)


def r_refs(case_id, recode=False):
    c = r_case(case_id, recode)
    refs = []
    if "epiR" in c:
        for m, key in (("reri", "reri"), ("ap", "apab"), ("s", "s")):
            refs += software("epiR 3.0.1 epi.interaction", EPIR, m, "delta", c["epiR"][key])
    mv = c["interactionR_mover"]
    for m in ("reri", "ap", "s"):
        if "NaN" not in mv[m]:
            refs += software("interactionR 0.1.7 MOVER", INTR, m, "mover", mv[m])
    return refs


def zou_refs(cases, other, design):
    beta, cov = log_ratios(
        cases,
        [c + o for c, o in zip(cases, other, strict=True)] if design == "risk" else other,
        design,
    )
    z = zou_from_log_ratios(beta, cov)
    refs = software("Zou's SAS code (port)", ZOU, "reri", "mover", z["reri"], rel=1e-9)
    refs += software("Zou's SAS code (port)", ZOU, "ap", "mover", z["ap"], rel=1e-9)
    if z["s"]:
        refs += software("Zou's SAS code (port)", ZOU, "s", "delta", z["s"], rel=1e-9)
    return refs


RK = {"cases": [3, 6, 8, 225], "other": [20, 12, 18, 166]}
NIT = {"cases": [112, 27, 67, 16], "other": [709 - 112, 138 - 27, 380 - 67, 57 - 16]}
RATES = {"cases": [15, 24, 21, 52], "other": [10000, 9000, 8500, 7200]}
PREV = {"cases": [40, 22, 45, 30], "other": [160, 178, 155, 170]}

cases = [
    {
        "id": "rothman_keller",
        "label": "Rothman and Keller (1972): mouth and pharynx cancer by alcohol (A) and smoking (B), case-control",
        "design": "odds",
        "groups": list(zip(RK["cases"], RK["other"], strict=True)),
        "recode": False,
        "refs": published(
            "Hosmer and Lemeshow (1992, p. 455), as quoted on the epiR help page",
            EPIR_HELP,
            "reri",
            "delta",
            (3.74, -1.84, 9.32),
            2,
        )
        + r_refs("rothman_keller")
        + zou_refs(RK["cases"], RK["other"], "odds"),
    },
    {
        "id": "nitrates",
        "label": "Stata manual [R] reri, example 1: neural tube defects by drug (A) and nitrate (B), cohort",
        "design": "risk",
        "groups": list(zip(NIT["cases"], NIT["other"], strict=True)),
        "recode": False,
        "refs": published(
            "Stata manual, reri (printed output)",
            STATA,
            "reri",
            "delta",
            (0.4222523, -0.466172, 1.310677),
            rel=2e-5,
        )
        + published(
            "Stata manual, reri (printed output)",
            STATA,
            "ap",
            "delta",
            (0.2376286, -0.1910276, 0.6662848),
            rel=2e-5,
        )
        + published(
            "Stata manual, reri (printed output)",
            STATA,
            "s",
            "delta",
            (2.190483, 0.3548285, 13.52263),
            rel=2e-5,
        )
        + r_refs("nitrates")
        + zou_refs(NIT["cases"], NIT["other"], "risk"),
    },
    {
        "id": "rates_made_up",
        "label": "Person-time table made up for this check (cases and person-years), rates",
        "design": "rate",
        "groups": list(zip(RATES["cases"], RATES["other"], strict=True)),
        "recode": False,
        "refs": r_refs("rates_made_up") + zou_refs(RATES["cases"], RATES["other"], "rate"),
    },
    {
        "id": "preventive_made_up",
        "label": "Case-control table made up for this check, A preventive; as entered",
        "design": "odds",
        "groups": list(zip(PREV["cases"], PREV["other"], strict=True)),
        "recode": False,
        "refs": r_refs("preventive_made_up"),
    },
    {
        "id": "preventive_made_up_recoded",
        "label": "The same table recoded so the lowest-odds group is the reference (Knol et al. 2011)",
        "design": "odds",
        "groups": list(zip(PREV["cases"], PREV["other"], strict=True)),
        "recode": True,
        "refs": r_refs("preventive_made_up", recode=True),
    },
]

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps({"versions": R["versions"], "cases": cases}, indent=1) + "\n")
print(
    f"wrote {OUT.relative_to(ROOT)}: {sum(len(c['refs']) for c in cases)} reference values in {len(cases)} tables"
)
