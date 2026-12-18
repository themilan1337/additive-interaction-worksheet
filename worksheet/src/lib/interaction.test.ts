import { describe, expect, it } from 'vitest'
import validation from '../data/validation.json'
import {
  checkTable,
  type Design,
  type Four,
  fromLogRatios,
  fromTable,
  type Group,
  lowestGroup,
  type Mat3,
  recodeToLowest,
  type Results,
  type Vec3,
} from './interaction'

// Every reference value in src/data/validation.json comes from ../scripts/validate_worksheet.py: published numbers
// (rounded as printed), output of epiR and interactionR run in R, Zou's SAS code ported to Python, and the
// earlier delta-method function used for the tool comparison. The page renders the same table live.

type Ref = (typeof validation.cases)[number]['refs'][number]

export function pageValue(r: Results, ref: Pick<Ref, 'measure' | 'method' | 'part'>): number | null {
  const m = ref.measure === 'reri' ? r.reri : ref.measure === 'ap' ? r.ap : ref.measure === 'ap_star' ? r.apStar : r.s
  if (!m) return null
  if (ref.part === 'est') return m.est
  const iv = ref.method === 'mover' ? m.mover : m.delta
  if (!iv) return null
  return ref.part === 'lower' ? iv.lower : iv.upper
}

/** The table as entered, or recoded to its lowest group when the case says so (the page's recode switch). */
export const groupsOf = (c: (typeof validation.cases)[number]) => {
  const g = c.groups.map(([cases, other]) => ({ cases, other })) as Four<Group>
  return c.recode ? recodeToLowest(g, lowestGroup(g, c.design as Design)).groups : g
}

describe('validation table: every reference value is reproduced', () => {
  for (const c of validation.cases) {
    const r = fromTable(groupsOf(c), c.design as Design)
    for (const ref of c.refs) {
      it(`${c.id}: ${ref.tool}, ${ref.measure} ${ref.method} ${ref.part}`, () => {
        const got = pageValue(r, ref)
        expect(got).not.toBeNull()
        expect(Math.abs((got as number) - ref.value)).toBeLessThanOrEqual(ref.tol)
      })
    }
  }
})

describe('Andersson et al. (2005) Excel sheet, default model inputs (delta method, z = 1.96)', () => {
  // The workbook's displayed values for its default coefficients and covariance matrix (tests/test_measures.py).
  const beta: Vec3 = [0.96205, 0.84574, 1.87127]
  const cov: Mat3 = [
    [0.06893, 0.05172, 0.05188],
    [0.05172, 0.09493, 0.05276],
    [0.05188, 0.05276, 0.07596],
  ]
  const r = fromLogRatios(beta, cov, 1.96)
  it('RERI, AP and S match the sheet to 1e-6', () => {
    expect(r.reri.est).toBeCloseTo(2.5497846719328416, 6)
    expect(r.reri.delta.lower).toBeCloseTo(0.1792819557110059, 6)
    expect(r.reri.delta.upper).toBeCloseTo(4.920287388154677, 6)
    expect(r.ap.est).toBeCloseTo(0.39248337993361043, 6)
    expect(r.ap.delta.lower).toBeCloseTo(0.12959516369648466, 6)
    expect(r.ap.delta.upper).toBeCloseTo(0.6553715961707363, 6)
    expect(r.s?.est).toBeCloseTo(1.8652849850587092, 6)
    expect(r.s?.delta.lower).toBeCloseTo(1.0536052365397353, 6)
    expect(r.s?.delta.upper).toBeCloseTo(3.3022691562469775, 6)
  })
})

describe('Knol et al. (2011), ACE inhibitors and ACE genotype: recoding a preventive exposure', () => {
  // Published odds ratios (Table 1) and measures before and after recoding (Tables 1 and 2), two decimals.
  // Only the point estimates can be checked: the paper's intervals come from a fitted model's covariance.
  const or = { useOnly: 0.7, ddOnly: 0.9, both: 0.86 }
  const odds: Four<Group> = [
    { cases: 1, other: 1 },
    { cases: or.useOnly, other: 1 },
    { cases: or.ddOnly, other: 1 },
    { cases: or.both, other: 1 },
  ]
  // A ratio table expressed as odds in four groups, so fromLogRatios and recodeToLowest can work on it.
  const lr = (g: Four<Group>): Vec3 => {
    const o = g.map((x) => x.cases / x.other)
    return [Math.log(o[1] / o[0]), Math.log(o[2] / o[0]), Math.log(o[3] / o[0])]
  }
  const I: Mat3 = [
    [0.01, 0, 0],
    [0, 0.01, 0],
    [0, 0, 0.01],
  ]
  it('as entered: RERI 0.26, AP 0.30, S 0.35 (the measures disagree in direction)', () => {
    const r = fromLogRatios(lr(odds), I)
    expect(r.reri.est).toBeCloseTo(0.26, 2)
    expect(r.ap.est).toBeCloseTo(0.3, 2)
    expect(r.s?.est).toBeCloseTo(0.35, 2)
  })
  it('the lowest-odds group is "ACE inhibitor use, II/ID genotype", not the reference', () => {
    expect(lowestGroup(odds, 'odds')).toBe(1)
  })
  it('after joint recoding: RERI -0.37, AP -0.29, S 0.43 (all three agree)', () => {
    const { groups, from } = recodeToLowest(odds, 1)
    expect(from).toEqual([1, 0, 3, 2])
    const r = fromLogRatios(lr(groups), I)
    expect(r.ratios[0]).toBeCloseTo(1.43, 2) // no use, II/ID
    expect(r.ratios[1]).toBeCloseTo(1.23, 2) // use, DD
    expect(r.ratios[2]).toBeCloseTo(1.29, 2) // no use, DD (published 1.28 from the model)
    expect(r.reri.est).toBeCloseTo(-0.37, 2)
    expect(r.ap.est).toBeCloseTo(-0.29, 2)
    expect(r.s?.est).toBeCloseTo(0.43, 2)
  })
})

describe('table checks and identities', () => {
  const rk: Four<Group> = [
    { cases: 3, other: 20 },
    { cases: 6, other: 12 },
    { cases: 8, other: 18 },
    { cases: 225, other: 166 },
  ]
  it('refuses a zero cell, fractional cases, and accepts fractional person-time', () => {
    expect(checkTable([{ cases: 0, other: 5 }, ...rk.slice(1)] as Four<Group>, 'odds').ok).toBe(false)
    expect(checkTable([{ cases: 2.5, other: 5 }, ...rk.slice(1)] as Four<Group>, 'odds').ok).toBe(false)
    expect(checkTable([{ cases: 2, other: 5.25 }, ...rk.slice(1)] as Four<Group>, 'rate').ok).toBe(true)
    expect(checkTable(rk, 'odds').ok).toBe(true)
  })
  it('AP = RERI / R11 and AP* = 1 - 1/S', () => {
    const r = fromTable(rk, 'odds')
    expect(r.ap.est).toBeCloseTo(r.reri.est / r.ratios[2], 12)
    expect(r.apStar?.est).toBeCloseTo(1 - 1 / (r.s?.est as number), 12)
  })
  it('recoding when the reference is already lowest changes nothing', () => {
    expect(lowestGroup(rk, 'odds')).toBe(0)
    expect(recodeToLowest(rk, 0).from).toEqual([0, 1, 2, 3])
  })
  it('MOVER limits for RERI and AP are asymmetric around the estimate and contain it', () => {
    const r = fromTable(rk, 'odds')
    for (const m of [r.reri, r.ap]) {
      expect(m.mover!.lower).toBeLessThan(m.est)
      expect(m.mover!.upper).toBeGreaterThan(m.est)
    }
  })
})
