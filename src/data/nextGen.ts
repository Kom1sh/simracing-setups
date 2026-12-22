import type { Param, ParamGroup, Values } from './types'

// Native numbers in the setup. Empty means the driver has not supplied a reading.
const number = (id: string, label: string, unit: string, min: number, max: number, step: number, decimals: number, variable = false): Param =>
  ({ id, label, unit, kind: 'scalar', native: true, range: { min, max, base: min }, step, decimals, variable })
const choice = (id: string, label: string, values: string[]): Param =>
  ({ id, label, kind: 'choice', native: true, options: values.map(value => ({ value, label: value })), base: '' })
const cylinders = ['19/32','5/8','11/16','3/4','13/16','27/32','7/8','15/16','1']
const wheels = ['lf','rf','lr','rr']
const camber = [[0.9,6],[-6,-1.5],[-0.8,4],[-4,-1.8]]
const toe = [[-8,2],[-8,2],[-5,6],[0,6]]
export const shortTracks = ['bristol', 'martinsville', 'richmond', 'phoenix']

function rollBar(end: 'Front' | 'Rear', road: boolean): Param[] {
  return [
    choice('arb' + end + 'Diameter', 'Diameter', ['soft','stiff']),
    choice('arb' + end + 'Arm', 'ARB Arm', ['P1','P2','P3','P4','P5']),
    end === 'Front' ? number('front_arb_link_slack_in', 'Link Slack', 'in', -0.251, 5.799, 0.001, 3, true)
      : number('arbRearPreload', 'ARB Preload', 'ft-lbs', -120, road ? 120 : 0, 0.1, 1, true),
    choice(end.toLowerCase() + '_arb_attached', 'Attach', ['Attached','Detached']),
  ].map(p => ({ ...p, scope: end + ' ARB' }))
}

// Names follow the simulator. Keep the original setup keys across garage revisions.
const damping = [
  ['ls_compression', 'LS Compression'],
  ['hs_compression', 'HS Compression'],
  ['hs_comp_slope', 'HS Comp Slope'],
  ['ls_rebound', 'LS Rebound'],
  ['hs_rebound', 'HS Rebound'],
  ['hs_rebound_slope', 'HS Reb Slope'],
]

export function nextGen(track = '', road = false, setup: Values = {}): ParamGroup[] {
  const short = shortTracks.includes(track)
  const knownMC = setup.front_mc === '7/8' && setup.rear_mc === '27/32'
  return [
    { id: 'tyres', title: 'Tires', params: wheels.map(w => {
      const min = w[0] === 'l' || road ? (short ? 10 : 15) : (short ? 20 : 40)
      return number(w + '_cold_pressure_psi', w.toUpperCase() + ' · Cold Air Pressure', 'psi', min, min + 10, 0.5, 1)
    }) },
    { id: 'balance', title: 'Front', params: [
      number('noseWeight', 'Nose Weight', '%', 48.2, 52.5, 0.07, 2, true),
      choice('steering_pinion_in_per_rev', 'Steering Pinion', ['1.57','1.83','2.08','2.36','2.64','2.87','3.15']),
      number('steering_offset_deg', 'Steering Offset', '°', -30, 30, 1, 0),
      choice('front_mc', 'Front MC', cylinders), choice('rear_mc', 'Rear MC', cylinders),
      number('brakeBias', 'Front Brake Bias', '%', knownMC ? 42.6 : 21.3, knownMC ? 54.6 : 78.7, 0.01, 2, true),
    ] },
    { id: 'arb', title: 'Front ARB', params: rollBar('Front', road) },
    ...wheels.map((w, i) => ({
      id: w, title: ['Left Front','Right Front','Left Rear','Right Rear'][i],
      params: [
        number(w + '_shock_collar_offset_in', 'Shock Collar Offset', 'in', 0, 7, 0.0155, 4),
        number(w + '_spring_rate_lbs_per_in', 'Spring Rate', 'lbs/in', 400, 4600, 25, 0),
        ...damping.map(([key,label]) => number(w + '_' + key + '_clicks', label, 'clicks', 1, 10, 1, 0)),
        number(w + '_camber_deg', 'Camber', '°', ...pair(camber[i]), i < 2 ? 0.1 : 0.2, 1, true),
        ...(i < 2 ? [number(i ? 'casterRf' : 'casterLf', 'Caster', '°', i ? 9.2 : 8, i ? 16.8 : 12.4, 0.2, 1, true)] : []),
        number(w + '_toe_in_native', 'Toe-In', 'in/32', ...pair(toe[i]), 1, 0),
      ].map(p => ({ ...p, label: w.toUpperCase() + ' · ' + p.label })),
    })),
    { id: 'rear', title: 'Rear', params: [
      ...(track === 'pocono' ? [choice('rear_final_drive_ratio', 'Final Drive Ratio', ['3.580','3.636','3.684'])] : []),
      number('diffPreload', 'Diff Preload', 'ft-lbs', 0, 75, 5, 0),
      ...rollBar('Rear', road),
    ] },
  ]
}
function pair(v: number[]): [number, number] { return [v[0], v[1]] }
