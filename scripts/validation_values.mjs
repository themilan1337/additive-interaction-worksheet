// Lists every validation reference value next to the value the worksheet's own code (worksheet/src/lib/interaction.ts)
// returns for it, with the difference and the tolerance. Writes results/validation_values.csv.
// Run from the repository root (Node 24 or later strips the TypeScript types itself):
//   node scripts/validation_values.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { fromTable, lowestGroup, recodeToLowest } from '../worksheet/src/lib/interaction.ts'

const validation = JSON.parse(readFileSync(new URL('../worksheet/src/data/validation.json', import.meta.url)))

const pick = (r, ref) => {
  const m = { reri: r.reri, ap: r.ap, ap_star: r.apStar, s: r.s }[ref.measure]
  if (!m) return null
  if (ref.part === 'est') return m.est
  const iv = ref.method === 'mover' ? m.mover : m.delta
  return iv ? (ref.part === 'lower' ? iv.lower : iv.upper) : null
}

const rows = [['table', 'source', 'kind', 'measure', 'method', 'part', 'reference', 'worksheet', 'abs_difference', 'tolerance', 'within']]
let bad = 0
for (const c of validation.cases) {
  let groups = c.groups.map(([cases, other]) => ({ cases, other }))
  if (c.recode) groups = recodeToLowest(groups, lowestGroup(groups, c.design)).groups
  const r = fromTable(groups, c.design)
  for (const ref of c.refs) {
    const got = pick(r, ref)
    const diff = got === null ? NaN : Math.abs(got - ref.value)
    const ok = diff <= ref.tol
    if (!ok) bad += 1
    rows.push([c.id, ref.tool, ref.kind, ref.measure, ref.method, ref.part, ref.value, got, diff, ref.tol, ok].map((x) => (typeof x === 'string' && x.includes(',') ? `"${x}"` : x)))
  }
}
writeFileSync(new URL('../results/validation_values.csv', import.meta.url), rows.map((x) => x.join(',')).join('\n') + '\n')
console.log(`${rows.length - 1} values, ${bad} outside tolerance`)
process.exit(bad ? 1 : 0)
