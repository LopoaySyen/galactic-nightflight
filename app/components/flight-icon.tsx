const paths = {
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
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
};

export function FlightIcon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={name === 'pause' ? 3 : 1.65} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} fill={name === 'play' || name === 'sky' ? 'currentColor' : 'none'}/>
  </svg>;
}
