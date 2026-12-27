const paths = {
  link: 'M10 13a4 4 0 0 0 5.66.34l4-4A4 4 0 0 0 14 3.68l-2.3 2.3M14 11a4 4 0 0 0-5.66-.34l-4 4A4 4 0 0 0 10 20.32l2.3-2.3',
  star: 'M12 2.3l3 6.3 6.9.9-5 4.9 1.2 6.9L12 18l-6.1 3.3 1.2-6.9-5-4.9 6.9-.9Z',
  grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16.7 7.3l-3 6.4-6.4 3 3-6.4z',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  down: 'm5 9 7 7 7-7',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  play: 'M6.5 4.5v15L19 12Z',
  pause: 'M8 5v14M16 5v14',
  skip: 'M5 5v14l11-7Z M19 5v14',
  close: 'm6 6 12 12M6 18 18 6',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  collapse: 'M9 4v5H4m16 0h-5V4M9 20v-5H4m16 0h-5v5',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  sky: 'M12 1c1.3 8.3 2.7 9.7 11 11-8.3 1.3-9.7 2.7-11 11-1.3-8.3-2.7-9.7-11-11 8.3-1.3 9.7-2.7 11-11Z',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20Z',
  pin: 'M20 10c0 4.7-5.3 10.1-8 12-2.7-1.9-8-7.3-8-12a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  target: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 1v5m0 12v5M1 12h5m12 0h5M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z',
  orbit: 'M17.9 14.6A6.8 6.8 0 0 1 5.4 10M5 12A7 7 0 0 1 18.7 10M4.8 12C-1 18 .4 20.8 8.6 17.2c4.8-2 12.5-7.4 13.4-10.4.9-2.7-2.3-2.4-5.5-1.3',
  sliders: 'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h4m4 0h10M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM11 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  chart: 'M3 4h18v16H3zM7.5 15v-4m4.5 4V8m4.5 7v-2',
  guide: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4.5 2.6c-1.5.8-1.5 1.6-1.5 2.6m0 3v.1',
  reset: 'M3.5 5v5h5M4 10a8 8 0 1 1 .8 6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2',
  reverse: 'M3 8h17m-5-5 5 5M21 16H4m5 5-5-5',
  level: 'M2 12h20M5 8a9 9 0 0 1 14 0M7 16h10m-7 4h4',
  aperture: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM13 2l5.5 9.5m2.8-3.4-5.4 9.4m4.2.4H9M11 22l-5.5-9.5m-2.8 3.4 5.4-9.4M3.9 6.1H15',
  drag: 'M12 2v20M2 12h20m-13-7 3-3 3 3M9 19l3 3 3-3m4-10 3 3-3 3M5 9l-3 3 3 3',
  up: 'm5 15 7-7 7 7',
  check: 'm4 12 5 5L20 6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
};

export function FlightIcon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={name === 'pause' ? 3 : 1.65} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} fill={name === 'play' || name === 'sky' ? 'currentColor' : 'none'}/>
  </svg>;
}
