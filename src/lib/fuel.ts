export const FUEL_KG_PER_LITRE = 0.745

export interface FuelPlan {
  laps: number
  total: number
  stints: number
  perStint: number
  atStart: number
  fitsTank: boolean
  fuelStops: number
  tyreStops: number
  capacity: number
  reserve: boolean
}

// Allow a reserve lap on the final stint. Split at whole laps, including for lap-limited races.
export function planFuel(durationMin: number, lapSeconds: number, perLap: number, pitStops: number, tankMax: number, lapCount = 0, tyreLife = 0): FuelPlan {
  const laps = lapCount || Math.ceil(durationMin * 60 / lapSeconds)
  const capacity = Math.floor(tankMax / perLap + 1e-9)
  const fuelStops = Math.ceil(laps / capacity) - 1
  const tyreStops = tyreLife ? Math.ceil(laps / tyreLife) - 1 : 0
  const stints = Math.max(pitStops, fuelStops, tyreStops) + 1
  const ceil = (n: number) => Math.ceil(n * 10 - 1e-9) / 10
  const reserve = capacity * stints >= laps + 1
  const planned = laps + Number(reserve)
  const total = ceil(planned * perLap)
  const perStint = ceil(Math.ceil(planned / stints) * perLap)
  return { laps, total, stints, perStint, reserve, atStart: Math.min(perStint, tankMax), fitsTank: total <= tankMax, fuelStops, tyreStops, capacity }
}
