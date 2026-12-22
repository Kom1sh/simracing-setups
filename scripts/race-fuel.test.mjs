import test from 'node:test'
import assert from 'node:assert/strict'
import { planFuel } from '../src/lib/fuel.ts'

test('No mandatory pits. A reserve lap must not force another stop.', () => {
  const race = planFuel(0, 0, 3, 0, 75.7, 100)
  assert.equal(race.fuelStops,3)
  assert.equal(race.reserve,false)
  assert.equal(race.total,300)
  assert.equal(race.atStart,75)
  const short = planFuel(0, 0, 3, 0, 75.7, 24)
  assert.equal(short.reserve,true)
  assert.equal(short.stints,1)
  assert.equal(short.total,75)
})
test('Timed race. One stop may cover multiple requirements.', () => {
  const race = planFuel(60, 60, 2, 1, 75.7, 0, 20)
  assert.equal(race.laps,60)
  assert.equal(race.fuelStops,1)
  assert.equal(race.tyreStops,2)
  assert.equal(race.stints,3)
})
