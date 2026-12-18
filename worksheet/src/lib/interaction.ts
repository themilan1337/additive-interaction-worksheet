// Additive interaction from a four-by-two table: RERI, AP (also written APi), AP* and S with 95% intervals.
//
// Groups are always ordered 00, 10, 01, 11 (A absent and B absent, A only, B only, both). The three ratios
// R10, R01, R11 are taken against the 00 group, so their logs share its variance term: that shared term is every
// covariance. Two interval methods:
//   delta  Hosmer and Lemeshow (1992): first-order variance of the measure (S on the log scale).
//   MOVER  Zou (2008): the usual asymmetric limits of each ratio, recombined with their correlations (RERI, AP).
//          For S, interactionR combines delta limits of ln(R11 - 1) and ln(R10 + R01 - 2) by MOVER; both pieces are
//          symmetric on the log scale, so that equals the delta interval of ln S, which is also what Zou's SAS code
//          prints for S. The page therefore shows one interval for S.
// Checked against epiR, interactionR, the Stata manual and a line-by-line port of Zou's SAS code
// (src/lib/interaction.test.ts and ../scripts/validate_worksheet.py).

export type Design = 'risk' | 'rate' | 'odds'

/** cases, and the second column: non-cases (risk), person-time (rate) or controls (odds). */
export interface Group {
  cases: number
  other: number
}

export type Four<T> = [T, T, T, T]
export type Vec3 = [number, number, number]
export type Mat3 = [Vec3, Vec3, Vec3]

export const Z95 = 1.959963984540054

export interface Interval {
  lower: number
  upper: number
}

export interface Measure {
  est: number
  delta: Interval
  /** MOVER limits (RERI, AP; for S the same as delta, see above); absent for AP*. */
  mover?: Interval
}

export interface Results {
  /** R10, R01, R11: risk, rate or odds ratios against the 00 group. */
  ratios: Vec3
  ratioIntervals: [Interval, Interval, Interval]
  reri: Measure
  ap: Measure
  /** RERI / (R11 - 1); undefined when R11 = 1. */
  apStar: Measure | null
  /** Undefined unless (R11 - 1) and (R10 + R01 - 2) have the same sign. */
  s: Measure | null
}

export interface TableCheck {
  ok: boolean
  message?: string
}

/** Every count must be a positive number; cases cannot be fractional. */
export function checkTable(groups: Four<Group>, design: Design): TableCheck {
  for (const g of groups) {
    if (!Number.isFinite(g.cases) || !Number.isFinite(g.other)) return { ok: false, message: 'Fill in all eight cells.' }
    if (g.cases <= 0)
      return { ok: false, message: 'Every group needs at least one case: a zero count has no log ratio and no variance.' }
    if (g.other <= 0) {
      const what = design === 'risk' ? 'non-case' : design === 'rate' ? 'unit of person-time' : 'control'
      return { ok: false, message: `Every group needs at least one ${what}.` }
    }
    if (!Number.isInteger(g.cases)) return { ok: false, message: 'Case counts are whole numbers.' }
    if (design !== 'rate' && !Number.isInteger(g.other)) return { ok: false, message: 'Counts are whole numbers.' }
  }
  return { ok: true }
}

/** Risk, rate or odds in each group: what the ratios compare. */
export function occurrence(groups: Four<Group>, design: Design): Four<number> {
  return groups.map((g) => (design === 'risk' ? g.cases / (g.cases + g.other) : g.cases / g.other)) as Four<number>
}

/** Variance of the log occurrence in one group (the delta method for a log risk, log rate or log odds). */
function logVar(g: Group, design: Design): number {
  if (design === 'risk') return 1 / g.cases - 1 / (g.cases + g.other)
  if (design === 'rate') return 1 / g.cases
  return 1 / g.cases + 1 / g.other
}

/** ln R10, ln R01, ln R11 and their covariance matrix. */
export function logRatios(groups: Four<Group>, design: Design): { beta: Vec3; cov: Mat3 } {
  const occ = occurrence(groups, design)
  const v = groups.map((g) => logVar(g, design))
  const beta: Vec3 = [Math.log(occ[1] / occ[0]), Math.log(occ[2] / occ[0]), Math.log(occ[3] / occ[0])]
  const b = v[0]
  const cov: Mat3 = [
    [v[1] + b, b, b],
    [b, v[2] + b, b],
    [b, b, v[3] + b],
  ]
  return { beta, cov }
}

const quad = (c: Vec3, m: Mat3, d: Vec3) => {
  let s = 0
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += c[i] * m[i][j] * d[j]
  return s
}

/**
 * Zou's MOVER for T_AB - T_A - T_B + 1, where each T is exp(c . beta) and its limits are exp(c . beta +- z se).
 * RERI uses T = R11, R10, R01; AP uses 1/R11, R10/R11, R01/R11 (Zou 2008; the same steps as his SAS module LINEAR).
 */
function moverLinear(cs: [Vec3, Vec3, Vec3], beta: Vec3, cov: Mat3, z: number): Interval {
  const lin = cs.map((c) => c[0] * beta[0] + c[1] * beta[1] + c[2] * beta[2])
  const se = cs.map((c) => Math.sqrt(quad(c, cov, c)))
  const t = lin.map(Math.exp)
  const lo = lin.map((x, i) => Math.exp(x - z * se[i]))
  const hi = lin.map((x, i) => Math.exp(x + z * se[i]))
  const r = (i: number, j: number) => quad(cs[i], cov, cs[j]) / (se[i] * se[j])
  const [r12, r13, r23] = [r(0, 1), r(0, 2), r(1, 2)]
  const point = t[0] - t[1] - t[2] + 1
  // Lower limit: the AB term at its lower limit, the subtracted terms at their upper limits; and the reverse.
  const dl = [t[0] - lo[0], hi[1] - t[1], hi[2] - t[2]]
  const du = [hi[0] - t[0], t[1] - lo[1], t[2] - lo[2]]
  const spread = (d: number[]) =>
    Math.sqrt(
      Math.max(0, d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - 2 * r12 * d[0] * d[1] - 2 * r13 * d[0] * d[2] + 2 * r23 * d[1] * d[2]),
    )
  return { lower: point - spread(dl), upper: point + spread(du) }
}

const wald = (est: number, se: number, z: number): Interval => ({ lower: est - z * se, upper: est + z * se })

/** All measures from the three log ratios and their covariance (from a table, or from a fitted model). */
export function fromLogRatios(beta: Vec3, cov: Mat3, z = Z95): Results {
  const [r10, r01, r11] = beta.map(Math.exp)
  const ratioIntervals = beta.map((b, i) => {
    const se = Math.sqrt(cov[i][i])
    return { lower: Math.exp(b - z * se), upper: Math.exp(b + z * se) }
  }) as [Interval, Interval, Interval]

  const reri = r11 - r10 - r01 + 1
  const gReri: Vec3 = [-r10, -r01, r11]
  const reriM: Measure = {
    est: reri,
    delta: wald(reri, Math.sqrt(quad(gReri, cov, gReri)), z),
    mover: moverLinear(
      [
        [0, 0, 1],
        [1, 0, 0],
        [0, 1, 0],
      ],
      beta,
      cov,
      z,
    ),
  }

  const ap = reri / r11
  const gAp: Vec3 = [-r10 / r11, -r01 / r11, (r10 + r01 - 1) / r11]
  const apM: Measure = {
    est: ap,
    delta: wald(ap, Math.sqrt(quad(gAp, cov, gAp)), z),
    mover: moverLinear(
      [
        [0, 0, -1],
        [1, 0, -1],
        [0, 1, -1],
      ],
      beta,
      cov,
      z,
    ),
  }

  let apStar: Measure | null = null
  if (r11 !== 1) {
    const d1 = r11 - 1
    const g: Vec3 = [-r10 / d1, -r01 / d1, (r11 * (r10 + r01 - 2)) / d1 ** 2]
    apStar = { est: reri / d1, delta: wald(reri / d1, Math.sqrt(quad(g, cov, g)), z) }
  }

  let s: Measure | null = null
  const num = r11 - 1
  const den = r10 + r01 - 2
  if (num !== 0 && den !== 0 && num / den > 0) {
    const est = num / den
    const g: Vec3 = [-r10 / den, -r01 / den, r11 / num] // gradient of ln S
    const se = Math.sqrt(quad(g, cov, g))
    const iv = { lower: Math.exp(Math.log(est) - z * se), upper: Math.exp(Math.log(est) + z * se) }
    s = { est, delta: iv, mover: iv }
  }

  return { ratios: [r10, r01, r11], ratioIntervals, reri: reriM, ap: apM, apStar, s }
}

export function fromTable(groups: Four<Group>, design: Design, z = Z95): Results {
  const { beta, cov } = logRatios(groups, design)
  return fromLogRatios(beta, cov, z)
}

/** Index (0..3, order 00, 10, 01, 11) of the group with the lowest risk, rate or odds. */
export function lowestGroup(groups: Four<Group>, design: Design): number {
  const occ = occurrence(groups, design)
  return occ.indexOf(Math.min(...occ))
}

/** Bits of each group in the order 00, 10, 01, 11: [A, B]. */
export const BITS: Four<[0 | 1, 0 | 1]> = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
]

/**
 * Knol et al. (2011): recode both exposures jointly so that the group with the lowest risk becomes the reference.
 * The new A is "A as entered, flipped if the lowest group had A"; the same for B. Returns the reordered groups and,
 * for each new position, the index of the group it came from.
 */
export function recodeToLowest(groups: Four<Group>, ref: number): { groups: Four<Group>; from: Four<number> } {
  const [ra, rb] = BITS[ref]
  const from = BITS.map(([a, b]) => BITS.findIndex(([x, y]) => x === (a ^ ra) && y === (b ^ rb))) as Four<number>
  return { groups: from.map((i) => groups[i]) as Four<Group>, from }
}
