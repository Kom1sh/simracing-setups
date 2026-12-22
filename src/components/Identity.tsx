/** A single racing line forming an S, shared across the landing and workspace. */
export function Mark() {
  return <svg className="brand-symbol" viewBox="0 0 42 36" width="38" height="32" aria-hidden="true">
    <path fill="currentColor" d="M12 2h30l-5 8H16l-2 3h16q8 0 4 7l-6 10q-2 4-7 4H0l5-8h16l3-5H9q-8 0-4-7L12 2Z" />
    <path fill="currentColor" d="M35 26h6l-5 8h-6Z"/>
  </svg>
}

export function Wordmark() {
  return <><Mark />SetGo</>
}

const paths = {
  menu: 'M3 5h18M3 12h13M3 19h18',
  save: 'M5 3h11l5 5v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5q0-2 2-2ZM8 3v6h8V3M7 21v-8h10v8',
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm0 4h18',
  edit: 'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c-6 4-6 16 0 20 6-4 6-16 0-20Z',
  fuel: 'M3 21h12m-10 0V4q0-1 1-1h6q1 0 1 1v17M5 10h8m0 4h2q2 0 2 2v1q0 3 2 3t2-3V8l-4-4m4 7q-4 0-2-5',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  assistant: 'M5 17a3 3 0 0 1-2-3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-7l-6 4zM8 9h8m-8 4h5',
  track: 'M4 14a5 5 0 0 1 2-9 5 5 0 0 1 9 2M4 2l1 2M1 8h2M11 1v2M8 20h10a4 4 0 1 0 0-8 5 5 0 0 0-10 1 3.5 3.5 0 0 0 0 7Z',
  car: 'M4 6h6m4 0h6M4 12h2m4 0h10M4 18h10m4 0h2M10 4v4h4V4zM6 10v4h4v-4zM14 16v4h4v-4z',
  down: 'M6 9l6 6 6-6',
  close: 'M5 5l14 14M5 19 19 5',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  garage: 'M3 21V8l9-5 9 5v13M7 21V11h10v10M7 15h10m-10 4h10',
  in_car: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 11q8 0 8 10M22 11q-8 0-8 10M3 10q9-4 18 0M11 12h2',
  pitstop: 'M20 2h2v5H4V2h2M4 17h16v5H4zM6 7v10M18 7v10M9 10h6v4H9z',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6M12 7v.5',
}
export function Icon({name, size = 20}: {name: keyof typeof paths; size?: number}) {
  return <svg className="ui-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>
}
