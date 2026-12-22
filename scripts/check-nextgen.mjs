// node scripts/check-nextgen.mjs path/to/nextgen_values_parameters.md
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { nextGen } from '../src/data/nextGen.ts'
const src = readFileSync(process.argv[2], 'utf8')
const ids = {
  nose_weight_pct:'noseWeight', front_brake_bias_pct:'brakeBias',
  front_arb_diameter_in:'arbFrontDiameter', front_arb_arm_position:'arbFrontArm',
  rear_arb_diameter_in:'arbRearDiameter', rear_arb_arm_position:'arbRearArm',
  rear_arb_preload_ft_lbs:'arbRearPreload', rear_diff_preload_ft_lbs:'diffPreload',
  lf_caster_deg:'casterLf', rf_caster_deg:'casterRf',
  lr_toe_in__native:'lr_toe_in_native', rr_toe_in__native:'rr_toe_in_native',
}
let params, checked = 0, calculated = 0
for (const line of src.split(/\r?\n/)) {
  if (line.startsWith('## ')) {
    const groups = line.includes('shorttrack') ? nextGen('bristol') : line.includes('road') ? nextGen('spa',true) : nextGen('pocono')
    params = new Map(groups.flatMap(g=>g.params.map(p=>[p.id,p])))
  }
  if (!line.startsWith('| `')) continue
  const [,key,,low,high] = line.split('|').map(v=>v.trim().replaceAll('`',''))
  const p = params.get(ids[key] ?? key)
  if (line.includes('cannot be adjusted directly') || key === 'front_arb_preload_ft_lbs') {
    assert(!p, key)
    calculated++
    continue
  }
  assert(p, key)
  if (p.kind === 'scalar') {
    const bounds = [low,high].map(s=>Number(s.replace('/32','')) || 0).sort((a,b)=>a-b)
    assert.deepEqual([p.range.min,p.range.max],bounds,key)
    if (p.id.endsWith('cold_pressure_psi')) assert.equal(p.step,0.5)
    if (p.id.endsWith('toe_in_native')) assert.equal(p.step,1)
  }
  checked++
}
assert(checked > 60 && calculated >= 9)
console.log({checked,calculated})
