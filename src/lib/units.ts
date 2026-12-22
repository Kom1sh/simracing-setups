import conversions from '../data/units.json'
import { formatNumber, formatSigned } from './format'
import { readJSON } from './storage'

export type Units = 'metric' | 'imperial'
export const unitsKey = 'simracing:units'
export const units: Units = readJSON(unitsKey) === 'imperial' ? 'imperial' : 'metric'
export const imperial = units === 'imperial'
type Conversion = [string, number, number, number?]
const table = conversions as unknown as Record<string, Partial<Record<Units, Conversion>>>

export function scale(unit = '', decimals = 0) {
  const [symbol, factor, digits, offset = 0] = table[unit]?.[units] ?? [unit, 1, decimals]
  return { symbol, factor, digits, offset }
}
export function measure(n: number, unit = '', decimals = 0, signed = false, showUnit = true) {
  const { symbol, factor, digits, offset } = scale(unit, decimals)
  const value = n * factor + (signed ? 0 : offset)
  const text = (signed ? formatSigned : formatNumber)(value, digits)
  return text + (imperial && unit === 'in/32' ? '/32' : '') + (symbol && showUnit ? ' ' + symbol : '')
}
export const volume = (litres: number) => measure(litres, 'L', 1)
