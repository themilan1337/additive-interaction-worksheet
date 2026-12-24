# Additive interaction worksheet

A browser worksheet for departure from additivity between two exposures, from the counts of a four-by-two table, with
the Python code that checks it. Nothing typed into the page leaves the browser.

## What it does

Choose a design (cohort with complete follow-up, person-time or case-control) and type the eight counts for the four
groups: neither exposure (00), the first only (10), the second only (01) and both (11). The worksheet shows the three
ratios against group 00 and four measures with 95% intervals:

| Measure | Definition | No interaction |
|---|---|---|
| RERI | R11 - R10 - R01 + 1 | 0 |
| AP | RERI / R11 | 0 |
| AP* | RERI / (R11 - 1), equal to 1 - 1/S | 0 |
| S | (R11 - 1) / ((R10 - 1) + (R01 - 1)) | 1 |

R is a risk, rate or odds ratio according to the design. When a group other than 00 has the lowest risk, rate or odds,
the page warns and offers the joint recoding of Knol and colleagues (2011).

## Interval methods

- **Delta method** (Hosmer and Lemeshow 1992) for all four measures; for S the interval is built for ln S.
- **MOVER** (Zou 2008) for RERI and AP, following the SAS code in the paper's web supplement. For S, MOVER gives the
  same limits as the log-scale delta method.

## Run it

The page (Node 24 or later):

```sh
cd worksheet
npm ci
npm run dev      # local server
npm run check    # lint, tests, build into dist/
```

The checks (Python 3.12 or later, with `uv`):

```sh
uv sync
uv run pytest -q
uv run python scripts/worked_example.py            # results/worked_example.json
Rscript scripts/r/validate.R                       # results/r_validation.json
uv run python scripts/validate_worksheet.py        # worksheet/src/data/validation.json
node scripts/validation_values.mjs                 # results/validation_values.csv
```

## How it was validated

The worksheet's TypeScript (`worksheet/src/lib/interaction.ts`) reproduces 117 reference values in 5 tables. The page
computes and shows the comparison as it loads, and `results/validation_values.csv` lists it.

- Numbers printed on the `epiR` help page (Hosmer and Lemeshow's RERI for the Rothman and Keller data) and in the Stata
  manual for `reri`.
- `epiR` 3.0.1 `epi.interaction` and `interactionR` 0.1.7 `interactionR_mover`, run in R 4.6 on saturated models of the
  same counts.
- Zou's SAS code, ported line by line to Python (`src/addint/zou.py`).

Two of the five tables (person-time, and a preventive exposure) are made up for the checks and labelled so on the page.
The test file also checks the default inputs of the Excel sheet of Andersson and colleagues and the published point
estimates of Knol and colleagues before and after recoding.

`src/addint/` is a separate Python implementation of the delta method. References are listed in `SOURCES.md`.

## Simulations

`scripts/coverage_delta_mover.py` measures how often the delta-method and MOVER 95% intervals for RERI and AP contain
the true value in small cohort and case-control tables, and `scripts/small_cells.py` does this for the delta method
alone, including S, on cohort tables (10,000 simulated tables per setting, fixed seeds).
`scripts/crude_vs_stratified.py` computes, without sampling, how far a confounder moves the crude RERI and AP from
their values within its strata. Run each with `uv run python scripts/<name>.py`; each writes the CSV of the same name
in `results/`.

## Limitations

- The ratios are crude. To adjust for confounders, fit a model and use software that takes its coefficients.
- Delta method and MOVER only; no bootstrap.
- Every group needs at least one case (and one non-case or control); there is no zero-cell correction.
- With odds ratios from a common outcome, the measures do not estimate their risk-ratio versions.
- Stata and SAS were not run: printed Stata output is used, and Zou's SAS code is ported. The `epiR` and `interactionR`
  functions are loaded from their CRAN source files by `scripts/r/validate.R`, not from installed packages; one of the
  model fits there reports non-convergence at its very tight tolerance, and its values still agree to one in a million.

## Licence

MIT, see `LICENSE`. Third-party interface components are listed in `worksheet/THIRD_PARTY.md`.
