import { paramsEn, unitsEn, baseOptionEn } from '../i18n/dataEn.ts'
import type { ParamGroup } from './types'

/** One set of garage labels for both locales and the exported API catalog. */
export function garageNames(groups: ParamGroup[], scopes: string[]): ParamGroup[] {
  return groups.map(g => ({ ...g, params: g.params.map(p => {
    const trs = [...scopes.map(s => paramsEn[s + ':' + p.id]), paramsEn[p.id]].filter(Boolean)
    const label = trs.find(t => t.label)?.label ?? p.label
    const unit = p.unit ? (unitsEn[p.unit] ?? p.unit) : undefined
    if (p.kind !== 'choice') return { ...p, label, unit }
    return { ...p, label, unit, options: p.options.map(o => ({
      ...o, label: o.value === 'base' ? baseOptionEn : trs.find(t => t.options?.[o.value])?.options?.[o.value] ?? o.label,
    })) }
  }) }))
}
