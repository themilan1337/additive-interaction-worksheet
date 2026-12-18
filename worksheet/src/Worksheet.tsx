import { useEffect, useMemo, useState } from 'react'
import { CopyButton } from '@/components/evil-buttons/copy-button'
import { Callout } from '@/components/kit/callout'
import { FootnoteRef, type Note, NoteList } from '@/components/kit/footnotes'
import { Formula } from '@/components/kit/math'
import { PageHeader } from '@/components/kit/page-header'
import { TitleBlock } from '@/components/kit/title-block'
import { FluidToggleGroup } from '@/components/sona/fluid-tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import validation from '@/data/validation.json'
import {
  BITS,
  checkTable,
  type Design,
  type Four,
  fromTable,
  type Group,
  type Interval,
  lowestGroup,
  type Measure,
  occurrence,
  recodeToLowest,
  type Results,
} from '@/lib/interaction'
import { tex, texBlock } from '@/lib/tex'

// ---------- sources ----------
const N_HL: Note = {
  id: 'hl',
  text: (
    <>
      Hosmer DW, Lemeshow S. Confidence interval estimation of interaction. <i>Epidemiology</i> 1992;3:452-456.{' '}
      <a href="https://doi.org/10.1097/00001648-199209000-00012">doi:10.1097/00001648-199209000-00012</a>
    </>
  ),
}
const N_ZOU: Note = {
  id: 'zou',
  text: (
    <>
      Zou GY. On the estimation of additive interaction by use of the four-by-two table and beyond.{' '}
      <i>Am J Epidemiol</i> 2008;168:212-224. <a href="https://doi.org/10.1093/aje/kwn104">doi:10.1093/aje/kwn104</a>.
      The MOVER limits here follow the SAS code in its web supplement.
    </>
  ),
}
const N_KNOL: Note = {
  id: 'knol',
  text: (
    <>
      Knol MJ, VanderWeele TJ, Groenwold RHH, Klungel OH, Rovers MM, Grobbee DE. Estimating measures of interaction
      on an additive scale for preventive exposures. <i>Eur J Epidemiol</i> 2011;26:433-438.{' '}
      <a href="https://doi.org/10.1007/s10654-011-9554-9">doi:10.1007/s10654-011-9554-9</a>
    </>
  ),
}
const N_VDW: Note = {
  id: 'vdw',
  text: (
    <>
      VanderWeele TJ. Reconsidering the denominator of the attributable proportion for interaction.{' '}
      <i>Eur J Epidemiol</i> 2013;28:779-784.{' '}
      <a href="https://doi.org/10.1007/s10654-013-9843-6">doi:10.1007/s10654-013-9843-6</a>. It reports that the first
      edition of <i>Modern Epidemiology</i> (Rothman 1986) defined both proportions and placed greater emphasis on
      RERI/R11.
    </>
  ),
}
const N_RK: Note = {
  id: 'rk',
  text: (
    <>
      Rothman KJ, Keller AZ. The effect of joint exposure to alcohol and tobacco on risk of cancer of the mouth and
      pharynx. <i>J Chronic Dis</i> 1972,{' '}
      <a href="https://doi.org/10.1016/0021-9681(72)90006-9">doi:10.1016/0021-9681(72)90006-9</a>; counts as coded on the{' '}
      <a href="https://search.r-project.org/CRAN/refmans/epiR/html/epi.interaction.html">epiR help page</a>.
    </>
  ),
}
const N_STATA: Note = {
  id: 'stata',
  text: (
    <>
      StataCorp. <i>Stata Base Reference Manual</i>, entry <i>reri</i>, example 1 (data nitrates.dta).{' '}
      <a href="https://www.stata.com/manuals/rreri.pdf">stata.com/manuals/rreri.pdf</a>
    </>
  ),
}
const NOTES = [N_HL, N_ZOU, N_KNOL, N_VDW, N_RK, N_STATA]

// ---------- inputs ----------
const DESIGNS: { value: Design; label: string; second: string; ratio: string; measure: string }[] = [
  { value: 'risk', label: 'Cohort', second: 'Non-cases', ratio: 'risk ratio', measure: 'risk' },
  { value: 'rate', label: 'Person-time', second: 'Person-time', ratio: 'rate ratio', measure: 'rate' },
  { value: 'odds', label: 'Case-control', second: 'Controls', ratio: 'odds ratio', measure: 'odds' },
]

interface Example {
  id: string
  label: string
  design: Design
  a: string
  b: string
  counts: number[] // cases, other for 00, 10, 01, 11
}
const EXAMPLES: Example[] = [
  { id: 'rk', label: 'Alcohol and smoking (Rothman and Keller)', design: 'odds', a: 'Alcohol', b: 'Smoking', counts: [3, 20, 6, 12, 8, 18, 225, 166] },
  { id: 'nitrates', label: 'Drug and nitrate (Stata manual)', design: 'risk', a: 'Drug', b: 'Nitrate', counts: [112, 597, 27, 111, 67, 313, 16, 41] },
  { id: 'rates', label: 'Person-years (made-up check table)', design: 'rate', a: 'A', b: 'B', counts: [15, 10000, 24, 9000, 21, 8500, 52, 7200] },
  { id: 'prev', label: 'A preventive (made-up check table)', design: 'odds', a: 'A', b: 'B', counts: [40, 160, 22, 178, 45, 155, 30, 170] },
]

interface State {
  design: Design
  a: string
  b: string
  cells: string[] // 8 strings: what the reader typed
}

const fromExample = (e: Example): State => ({ design: e.design, a: e.a, b: e.b, cells: e.counts.map(String) })

function readUrl(): State {
  const def = fromExample(EXAMPLES[0])
  try {
    const q = new URLSearchParams(window.location.search)
    const design = q.get('design') as Design | null
    const cells = q.get('n')?.split(',')
    if (!design || !DESIGNS.some((d) => d.value === design) || !cells || cells.length !== 8) return def
    return { design, a: q.get('a') || 'A', b: q.get('b') || 'B', cells }
  } catch {
    return def
  }
}

// ---------- formatting ----------
const MINUS = '−'
const fmt = (v: number, d = 2) => {
  if (!Number.isFinite(v)) return v > 0 ? '∞' : `${MINUS}∞`
  const s = Math.abs(v) >= 1000 ? v.toExponential(2) : v.toFixed(d)
  return s.replace('-', MINUS)
}
const ci = (iv: Interval, d = 2) => `${fmt(iv.lower, d)} to ${fmt(iv.upper, d)}`

// ---------- the interval strip: delta above, MOVER below, on one axis with the no-interaction value ----------
function IntervalStrip({ m, nullValue, log = false, label }: { m: Measure; nullValue: number; log?: boolean; label: string }) {
  const tr = (v: number) => (log ? Math.log(v) : v)
  const ivs = [m.delta, m.mover].filter(Boolean) as Interval[]
  const finite = [nullValue, m.est, ...ivs.flatMap((i) => [i.lower, i.upper])].filter((v) => Number.isFinite(v) && (!log || v > 0)).map(tr)
  let lo = Math.min(...finite)
  let hi = Math.max(...finite)
  const pad = (hi - lo) * 0.06 || 1
  lo -= pad
  hi += pad
  const W = 320
  const x = (v: number) => {
    const t = log ? (v > 0 ? Math.log(v) : lo) : v
    return Math.min(W, Math.max(0, ((t - lo) / (hi - lo)) * W))
  }
  const rows: { iv: Interval; y: number; name: string }[] = [{ iv: m.delta, y: 10, name: 'delta' }]
  if (m.mover && (m.mover.lower !== m.delta.lower || m.mover.upper !== m.delta.upper)) rows.push({ iv: m.mover, y: 28, name: 'MOVER' })
  const H = rows.length === 2 ? 40 : 22
  return (
    <svg viewBox={`-2 0 ${W + 4} ${H}`} role="img" aria-label={label} className="block h-auto w-full max-w-[20rem] overflow-visible">
      <line x1={x(nullValue)} x2={x(nullValue)} y1={0} y2={H} stroke="var(--ink-3)" strokeWidth={1} strokeDasharray="3 3" />
      {rows.map((r) => (
        <g key={r.name} className={r.name === 'MOVER' ? 'text-foreground' : 'text-ink-2'}>
          <line x1={0} x2={W} y1={r.y} y2={r.y} stroke="var(--chart-grid)" strokeWidth={1} />
          <rect x={x(r.iv.lower)} y={r.y - 2.5} width={Math.max(1.5, x(r.iv.upper) - x(r.iv.lower))} height={5} rx={2.5} fill="currentColor" />
          <circle cx={x(m.est)} cy={r.y} r={4.5} fill="var(--card)" stroke="currentColor" strokeWidth={2} />
        </g>
      ))}
    </svg>
  )
}

// ---------- page ----------
export default function Worksheet() {
  const [st, setSt] = useState<State>(readUrl)
  const [view, setView] = useState<'entered' | 'recoded'>('entered')
  const design = DESIGNS.find((d) => d.value === st.design)!
  const A = st.a.trim() || 'A'
  const B = st.b.trim() || 'B'

  useEffect(() => {
    try {
      const q = new URLSearchParams({ design: st.design, a: st.a, b: st.b, n: st.cells.join(',') })
      window.history.replaceState(null, '', `?${q}`)
    } catch {
      /* a file:// page may refuse; the worksheet still works */
    }
  }, [st])

  const entered = useMemo(
    () => [0, 1, 2, 3].map((i) => ({ cases: Number(st.cells[2 * i]), other: Number(st.cells[2 * i + 1]) })) as Four<Group>,
    [st.cells],
  )
  const check = checkTable(
    entered.map((g, i) => ({ cases: st.cells[2 * i].trim() === '' ? Number.NaN : g.cases, other: st.cells[2 * i + 1].trim() === '' ? Number.NaN : g.other })) as Four<Group>,
    st.design,
  )
  const lowest = check.ok ? lowestGroup(entered, st.design) : 0
  const needsRecode = check.ok && lowest !== 0
  const useRecoded = needsRecode && view === 'recoded'
  const recoded = useMemo(() => (needsRecode ? recodeToLowest(entered, lowest) : null), [entered, lowest, needsRecode])
  const groups = useRecoded && recoded ? recoded.groups : entered
  const res: Results | null = useMemo(() => (check.ok ? fromTable(groups, st.design) : null), [check.ok, groups, st.design])

  // Names of the two factors as used in the results (flipped by the recoding).
  const [refA, refB] = BITS[useRecoded ? lowest : 0]
  const nameA = refA ? `no ${A}` : A
  const nameB = refB ? `no ${B}` : B
  const groupLabel = (i: number, a = A, b = B) => ['Neither', `${a} only`, `${b} only`, 'Both'][i]

  const set = (patch: Partial<State>) => setSt((s) => ({ ...s, ...patch }))
  const setCell = (k: number, v: string) => setSt((s) => ({ ...s, cells: s.cells.map((c, i) => (i === k ? v : c)) }))

  // Live validation: the page's own numbers against every reference value.
  const checks = useMemo(
    () =>
      validation.cases.map((c) => {
        const g0 = c.groups.map(([cases, other]) => ({ cases, other })) as Four<Group>
        const g = c.recode ? recodeToLowest(g0, lowestGroup(g0, c.design as Design)).groups : g0
        const r = fromTable(g, c.design as Design)
        const rows = c.refs.map((ref) => {
          const m = ref.measure === 'reri' ? r.reri : ref.measure === 'ap' ? r.ap : ref.measure === 'ap_star' ? r.apStar : r.s
          const iv = ref.method === 'mover' ? m?.mover : m?.delta
          const got = !m ? Number.NaN : ref.part === 'est' ? m.est : ref.part === 'lower' ? (iv?.lower ?? Number.NaN) : (iv?.upper ?? Number.NaN)
          return { ...ref, got, diff: Math.abs(got - ref.value), ok: Math.abs(got - ref.value) <= ref.tol }
        })
        return { ...c, rows }
      }),
    [],
  )
  const nChecks = checks.reduce((s, c) => s + c.rows.length, 0)
  const nOk = checks.reduce((s, c) => s + c.rows.filter((r) => r.ok).length, 0)

  const occ = check.ok ? occurrence(groups, st.design) : null
  const summary = res
    ? `${design.label} table (${design.ratio}s), ${nameA} and ${nameB}: RERI ${fmt(res.reri.est)} (delta ${ci(res.reri.delta)}; MOVER ${ci(res.reri.mover!)}), AP ${fmt(res.ap.est)} (delta ${ci(res.ap.delta)}; MOVER ${ci(res.ap.mover!)})${res.s ? `, S ${fmt(res.s.est)} (${ci(res.s.delta)})` : ', S undefined'}. 95% intervals.`
    : ''

  const measureRows: { key: string; name: string; m: Measure | null; nullValue: number; log?: boolean; reads: string }[] = res
    ? [
        { key: 'reri', name: 'RERI', m: res.reri, nullValue: 0, reads: 'Excess of the joint ratio over the two single excesses, in units of the reference group.' },
        { key: 'ap', name: 'AP (APi)', m: res.ap, nullValue: 0, reads: `Share of the ${design.measure} in the doubly exposed group that is due to interaction.` },
        { key: 's', name: 'S', m: res.s, nullValue: 1, log: true, reads: 'Joint excess divided by the sum of the single excesses. One interval: see Methods.' },
        { key: 'apstar', name: 'AP*', m: res.apStar, nullValue: 0, reads: 'Share of the joint excess (not of the whole ratio) due to interaction; equals 1 − 1/S. Delta only.' },
      ]
    : []

  const fieldCls =
    'h-10 w-full min-w-0 rounded-md bg-card px-3 text-base text-foreground shadow-tray outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring'

  return (
    <div className="min-h-dvh print:min-h-0">
      <div className="relative">
        <div aria-hidden className="bg-dots bg-dots-fade absolute inset-x-0 top-0 h-[32rem] print:hidden" />
        <div className="relative">
          <PageHeader
            links={[
              { href: './', label: 'Worksheet', current: true },
            ]}
          />
          <div className="mx-auto max-w-6xl px-4 pt-2 sm:px-8 sm:pt-6">
            <TitleBlock
              kind="Worksheet"
              title="Additive interaction from a four-by-two table"
              lede="Type the counts for the four combinations of two exposures. The worksheet gives RERI, the attributable proportion due to interaction (APi) and the synergy index, each with a delta-method and a MOVER 95% interval."
              rows={[
                { label: 'Prepared by', value: 'Milan Gorislavets and Kamilya Mukh' },
                { label: 'Date', value: '26 November 2026' },
                {
                  label: 'Intervals',
                  value: (
                    <>
                      Delta method, after{' '}
                      <span className="whitespace-nowrap">
                        Hosmer and Lemeshow
                        <FootnoteRef n={1} note={N_HL} />
                      </span>
                      ; MOVER, after{' '}
                      <span className="whitespace-nowrap">
                        Zou
                        <FootnoteRef n={2} note={N_ZOU} />
                      </span>
                    </>
                  ),
                },
                {
                  label: 'Checked',
                  value: (
                    <a href="#checks">
                      {nOk} of {nChecks} reference values reproduced
                    </a>
                  ),
                },
                { label: 'Privacy', value: 'Computed in your browser; nothing you type leaves the page' },
              ]}
            />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 pt-12 pb-10 sm:px-8 print:pt-6">
        <h2 className="sr-only">Worksheet</h2>
        <div className="shadow-sheet grid overflow-hidden rounded-xl bg-card lg:grid-cols-[23rem_minmax(0,1fr)]">
          {/* Inputs */}
          <section aria-label="Table" className="space-y-5 bg-tray px-5 pt-5 pb-6 font-sans sm:px-7">
            <div>
              <span id="design-label" className="mb-1.5 block text-sm text-ink-2">
                Study design
              </span>
              <FluidToggleGroup
                aria-labelledby="design-label"
                value={st.design}
                onValueChange={(v) => set({ design: v as Design })}
                items={DESIGNS.map((d) => ({ value: d.value, label: d.label }))}
              />
              <p className="mt-2 text-xs text-ink-3">
                {st.design === 'risk' && 'Cases and non-cases per group give risks, so the ratios are risk ratios.'}
                {st.design === 'rate' && 'Cases and person-time per group give rates, so the ratios are rate ratios.'}
                {st.design === 'odds' && 'Cases and controls give odds ratios, which stand in for risk ratios when the disease is rare.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-ink-2">
                First exposure
                <input className={`${fieldCls} mt-1`} value={st.a} maxLength={24} onChange={(e) => set({ a: e.target.value })} />
              </label>
              <label className="block text-sm text-ink-2">
                Second exposure
                <input className={`${fieldCls} mt-1`} value={st.b} maxLength={24} onChange={(e) => set({ b: e.target.value })} />
              </label>
            </div>

            <table className="w-full text-sm">
              <caption className="sr-only">Counts for the four exposure groups</caption>
              <thead>
                <tr className="text-ink-3">
                  <th scope="col" className="pb-1 text-left font-normal">
                    Group
                  </th>
                  <th scope="col" className="pb-1 pl-2 text-right font-normal">
                    Cases
                  </th>
                  <th scope="col" className="pb-1 pl-2 text-right font-normal">
                    {design.second}
                  </th>
                </tr>
              </thead>
              <tbody>
                {[0, 1, 2, 3].map((i) => (
                  <tr key={i}>
                    <th scope="row" className="py-1 pr-2 text-left font-medium text-foreground">
                      {groupLabel(i)}
                    </th>
                    {[0, 1].map((j) => (
                      <td key={j} className="py-1 pl-2">
                        <input
                          className={`${fieldCls} nums text-right`}
                          inputMode={st.design === 'rate' && j === 1 ? 'decimal' : 'numeric'}
                          aria-label={`${groupLabel(i)}: ${j === 0 ? 'cases' : design.second.toLowerCase()}`}
                          value={st.cells[2 * i + j]}
                          onChange={(e) => setCell(2 * i + j, e.target.value)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>

            <div>
              <span className="mb-1.5 block text-sm text-ink-2">Load an example</span>
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => {
                      setSt(fromExample(e))
                      setView('entered')
                    }}
                    className="rounded-md bg-card px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {e.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Results */}
          <section aria-label="Results" className="min-w-0 px-5 pt-6 pb-6 font-sans sm:px-7" aria-live="polite">
            {!check.ok && (
              <Callout tone="caution" title="The table is not complete">
                {check.message}
              </Callout>
            )}
            {res && occ && (
              <>
                {needsRecode && (
                  <div className="mb-6 space-y-3">
                    <Callout tone="caution" title={`Lowest ${design.measure}: "${groupLabel(lowest)}", not "Neither"`}>
                      At least one exposure lowers the {design.measure}. RERI, AP and S then mean different things and can
                      disagree in direction. Knol and colleagues recommend recoding both exposures together so that the
                      group with the lowest {design.measure} becomes the reference
                      <FootnoteRef n={3} note={N_KNOL} />.
                    </Callout>
                    <div>
                      <span id="recode-label" className="mb-1.5 block text-sm text-ink-2">
                        Reference group
                      </span>
                      <FluidToggleGroup
                        aria-labelledby="recode-label"
                        value={view}
                        onValueChange={(v) => setView(v as 'entered' | 'recoded')}
                        items={[
                          { value: 'entered', label: 'As entered' },
                          { value: 'recoded', label: 'Recoded' },
                        ]}
                      />
                    </div>
                  </div>
                )}

                <h3 className="text-sm font-semibold text-foreground">
                  {design.ratio[0].toUpperCase() + design.ratio.slice(1)}s against {useRecoded ? `"${groupLabel(lowest)}"` : '"Neither"'}
                </h3>
                <dl className="nums mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
                  {(['R10', 'R01', 'R11'] as const).map((k, i) => (
                    <div key={k}>
                      <dt className="text-ink-3">{[`${nameA} only`, `${nameB} only`, `${nameA} and ${nameB}`][i]}</dt>
                      <dd className="text-foreground">
                        <span className="text-lg font-semibold">{fmt(res.ratios[i])}</span>{' '}
                        <span className="text-ink-2">({ci(res.ratioIntervals[i])})</span>
                      </dd>
                    </div>
                  ))}
                </dl>

                <h3 className="mt-7 text-sm font-semibold text-foreground">Departure from additivity, 95% intervals</h3>
                <ul className="mt-2 space-y-5">
                  {measureRows.map((r) => (
                    <li key={r.key} className="grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
                      <div className="min-w-0">
                        <p className="flex items-baseline gap-3">
                          <span className="w-20 shrink-0 text-sm font-medium text-ink-2">{r.name}</span>
                          <span className="nums text-[1.75rem] leading-none font-semibold tracking-[-0.025em] text-foreground">
                            {r.m ? fmt(r.m.est) : 'n/a'}
                          </span>
                        </p>
                        {r.m ? (
                          <p className="nums mt-1.5 pl-23 text-sm text-ink-2">
                            delta {ci(r.m.delta)}
                            {r.m.mover && r.key !== 's' && (
                              <>
                                <br />
                                <span className="text-foreground">MOVER {ci(r.m.mover)}</span>
                              </>
                            )}
                          </p>
                        ) : (
                          <p className="mt-1.5 pl-23 text-sm text-ink-2">
                            {r.key === 's'
                              ? 'Undefined: the joint excess and the sum of the single excesses have opposite signs.'
                              : 'Undefined when the joint ratio is 1.'}
                          </p>
                        )}
                        <p className="mt-1 pl-23 text-xs text-ink-3">{r.reads}</p>
                      </div>
                      {r.m && (
                        <div className="self-center">
                          <IntervalStrip
                            m={r.m}
                            nullValue={r.nullValue}
                            log={r.log}
                            label={`${r.name}: estimate ${fmt(r.m.est)}, delta interval ${ci(r.m.delta)}${r.m.mover && r.key !== 's' ? `, MOVER interval ${ci(r.m.mover)}` : ''}; dashed line at ${r.nullValue}, no interaction.`}
                          />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="inline-block h-1 w-5 rounded-full bg-ink-2" /> delta
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="inline-block h-1 w-5 rounded-full bg-foreground" /> MOVER
                  </span>
                  <span>dashed line: no interaction on the additive scale; S on a log axis</span>
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3 print:hidden">
                  <CopyButton value={summary} copyLabel="Copy these results" showValue={false} className="rounded-md" />
                  <CopyButton value={window.location.href} copyLabel="Copy a link to this table" showValue={false} className="rounded-md" />
                </div>
              </>
            )}
          </section>
        </div>

        <div className="prose-kit mt-14">
          <h2>What goes in, what comes out</h2>
          <p>
            The four groups are compared with the group exposed to neither factor, so the worksheet needs counts, not a
            fitted model. Which ratio it forms depends on the design:
          </p>
          <ul>
            <li>
              <b>Cohort with complete follow-up:</b> cases and non-cases give risks, and{' '}
              <Formula expr={tex`R_{ij}`} /> is a risk ratio.
            </li>
            <li>
              <b>Person-time:</b> cases and person-time give rates, and <Formula expr={tex`R_{ij}`} /> is a rate ratio.
            </li>
            <li>
              <b>Case-control:</b> cases and controls give odds, and <Formula expr={tex`R_{ij}`} /> is an odds ratio. It
              approximates the risk ratio only when the disease is rare in every group; with a common outcome the three
              measures computed from odds ratios do not estimate their risk-ratio versions.
            </li>
          </ul>
          <p>
            The ratios are crude. To adjust for confounders, fit a model and use a tool that takes its coefficients, such
            as <code>epiR</code> or <code>interactionR</code>.
          </p>

          <h2>The measures</h2>
          <p>
            With <Formula expr={tex`R_{10}`} />, <Formula expr={tex`R_{01}`} /> and <Formula expr={tex`R_{11}`} /> the
            ratios for the first exposure only, the second only and both:
          </p>
          <Formula expr={texBlock`\mathrm{RERI} = R_{11} - R_{10} - R_{01} + 1, \qquad \mathrm{AP} = \frac{\mathrm{RERI}}{R_{11}}, \qquad S = \frac{R_{11} - 1}{(R_{10} - 1) + (R_{01} - 1)}`} />
          <p>
            AP is the attributable proportion due to interaction, also written APi. The first edition of{' '}
            <i>Modern Epidemiology</i> also defined a second proportion with denominator{' '}
            <Formula expr={tex`R_{11} - 1`} />, shown here as{' '}
            <Formula expr={tex`\mathrm{AP}^{*} = \mathrm{RERI}/(R_{11}-1) = 1 - 1/S`} />, the share of the joint excess
            rather than of the whole joint ratio. The book placed more weight on the first, and later papers and
            software report it
            <FootnoteRef n={4} note={N_VDW} />.
          </p>

          <h2>Methods</h2>
          <p>
            Both interval methods start from the log ratios. In a four-by-two table their variances are the usual ones
            (for example <Formula expr={tex`1/a_{ij} + 1/b_{ij} + 1/a_{00} + 1/b_{00}`} /> for a log odds ratio), and
            because every ratio shares the reference group, each pair of log ratios has covariance equal to the reference
            group's term, here <Formula expr={tex`1/a_{00} + 1/b_{00}`} />.
          </p>
          <ul>
            <li>
              <b>Delta method</b> (Hosmer and Lemeshow): a symmetric interval from the first-order variance of each
              measure; for S the interval is built for <Formula expr={tex`\ln S`} /> and then exponentiated.
            </li>
            <li>
              <b>MOVER</b> (Zou): the usual asymmetric limits of each ratio, recombined with their correlations, for
              RERI and AP. The steps follow Zou's own SAS code. For S, MOVER combines limits for{' '}
              <Formula expr={tex`\ln(R_{11}-1)`} /> and <Formula expr={tex`\ln(R_{10}+R_{01}-2)`} /> that are already
              symmetric on the log scale, so it gives exactly the log-scale delta interval; the page shows that one
              interval.
            </li>
          </ul>
          <p>
            The two methods can differ a great deal when a group has few cases. In the alcohol and smoking example the
            reference group has 3 cases, and the MOVER interval for RERI is several times wider than the delta interval
            on both sides, because the upper limits of the single-exposure odds ratios are far from their estimates.
            Zou reports that in simulations MOVER performs almost as well as the bootstrap, while the delta method assumes symmetric intervals.
          </p>
          <Callout tone="caution" title="When an exposure is preventive">
            If any group has a lower {design.measure} than the reference group, the measures change meaning: S can turn
            negative or flip direction while RERI does not. The worksheet then shows a warning and offers the recoding of
            Knol and colleagues, which makes the group with the lowest {design.measure} the reference for both exposures
            together.
          </Callout>
        </div>

        <section id="checks" aria-labelledby="checks-title" className="mt-20 scroll-mt-6">
          <h2 id="checks-title" className="h2-kit">
            Checked against other tools
          </h2>
          <div className="prose-kit mt-3">
            <p>
              Each value below is computed by this page as it loads and compared with a reference: numbers printed in a
              manual or help page (within half a unit of the last printed digit, or 2 parts in 100,000 for Stata's
              model-based output), <code>epiR</code> {validation.versions.epiR} and <code>interactionR</code>{' '}
              {validation.versions.interactionR} run in R {validation.versions.R} on the same counts (relative difference
              under one in a million), and Zou's SAS code ported line by line to Python (under one in a billion). Two
              tables are made up, to check the person-time design and the recoding.{' '}
              <b>
                {nOk} of {nChecks} values agree.
              </b>
            </p>
          </div>
          <div className="mt-6 space-y-10">
            {checks.map((c) => (
              <div key={c.id}>
                <h3 className="max-w-[70ch] font-sans text-base font-semibold text-foreground">{c.label}</h3>
                <p className="nums mt-1 font-sans text-sm text-ink-3">
                  {c.design === 'risk' ? 'Cases / non-cases' : c.design === 'rate' ? 'Cases / person-time' : 'Cases / controls'}:{' '}
                  {c.groups.map(([a, b], i) => `${['00', '10', '01', '11'][i]} ${a}/${b}`).join(', ')}
                </p>
                <Table className="nums mt-2 font-sans" regionLabel={`Checks for ${c.label}, scrolls sideways`}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Source</TableHead>
                      <TableHead>Quantity</TableHead>
                      <TableHead className="text-right">Reference</TableHead>
                      <TableHead className="text-right">This page</TableHead>
                      <TableHead className="text-right">Difference</TableHead>
                      <TableHead className="text-right">Agree</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {c.rows.map((r, i) => (
                      <TableRow key={i}>
                        <TableCell>
                          <a href={r.url}>{r.tool}</a>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {{ reri: 'RERI', ap: 'AP', s: 'S', ap_star: 'AP*' }[r.measure]} {r.method === 'mover' ? 'MOVER' : 'delta'}{' '}
                          {{ est: 'estimate', lower: 'lower', upper: 'upper' }[r.part]}
                        </TableCell>
                        <TableCell className="text-right">{fmt(r.value, 6)}</TableCell>
                        <TableCell className="text-right">{fmt(r.got, 6)}</TableCell>
                        <TableCell className="text-right">{r.diff < 1e-12 ? '0' : r.diff.toExponential(1).replace('-', MINUS)}</TableCell>
                        <TableCell className="text-right">{r.ok ? 'Yes' : 'No'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ))}
          </div>
          <p className="mt-6 max-w-[70ch] font-sans text-sm text-ink-2">
            Also checked, in the test file <code>src/lib/interaction.test.ts</code>: the default inputs of the Karolinska
            Excel sheet of Andersson and colleagues (9 values, delta method, to six decimals) and the published point
            estimates of Knol and colleagues before and after recoding (RERI 0.26 to {MINUS}0.37, AP 0.30 to {MINUS}0.29,
            S 0.35 to 0.43), from their odds ratios.
          </p>
        </section>

        <section aria-labelledby="notes-title" className="mt-20">
          <h2 id="notes-title" className="h2-kit">
            Sources
          </h2>
          <div className="mt-4 max-w-[70ch]">
            <NoteList notes={NOTES} />
          </div>
        </section>
      </main>

      <footer className="mt-10 bg-band print:hidden">
        <div className="mx-auto flex max-w-6xl px-4 py-8 font-sans text-sm text-ink-3 sm:px-8">
          <p>Computed in your browser. Nothing you type leaves this page.</p>
        </div>
      </footer>
    </div>
  )
}
