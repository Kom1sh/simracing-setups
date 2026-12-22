import { measure } from '../lib/units'
import type { AdviceChange } from './types'

/** Keep the same units and option labels in the comparison and history. */
export function changeValues(c: AdviceChange): [string, string] | [string] {
  if (c.param.endsWith('Diameter') && c.from && c.to) {
    const diameter = (key: string) => measure(key === 'soft' ? 1.375 : 2, 'in', 3)
    return [diameter(c.from), diameter(c.to)]
  }
  if (c.native_unit !== undefined && c.delta !== undefined) {
    const fmt = (n: number) => measure(n, c.native_unit, c.decimals)
    return c.current !== undefined && c.target !== undefined
      ? [fmt(c.current), fmt(c.target)]
      : [measure(c.delta, c.native_unit, c.decimals, true)]
  }
  // The API formats choice labels; from/to can contain internal option keys.
  const labels = c.text.split(' → ')
  return labels.length === 2 ? [labels[0], labels[1]] : [c.text]
}

export function changeText(c: AdviceChange) {
  return changeValues(c).join(' → ')
}
