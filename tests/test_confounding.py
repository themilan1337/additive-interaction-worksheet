"""scripts/crude_vs_stratified.py: closed-form crude values equal the worksheet twin run on the collapsed table, and
the stratum tables return the true RERI."""

import importlib.util
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location(
    "crude_vs_stratified",
    Path(__file__).resolve().parents[1] / "scripts" / "crude_vs_stratified.py",
)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


@pytest.mark.parametrize("name", list(mod.SCENARIOS))
def test_worksheet_twin_equals_closed_form(name):
    r = mod.scenario(name)
    assert r["worksheet_crude_reri"] == pytest.approx(r["crude_reri"], abs=1e-5)
    assert r["worksheet_crude_ap"] == pytest.approx(r["crude_ap"], abs=1e-5)
    assert r["worksheet_stratum0_reri"] == pytest.approx(r["true_reri"], abs=1e-5)
    assert r["worksheet_stratum1_reri"] == pytest.approx(r["true_reri"], abs=1e-5)


def test_confounding_moves_crude_reri_in_both_directions_and_creates_spurious_interaction():
    rows = {n: mod.scenario(n) for n in mod.SCENARIOS}
    none, up, down, add = rows.values()
    assert none["crude_reri"] == pytest.approx(none["true_reri"])
    assert up["crude_reri"] > up["true_reri"] > down["crude_reri"]
    assert add["true_reri"] == pytest.approx(0) and add["crude_reri"] > 0.5
