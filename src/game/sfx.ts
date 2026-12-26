/** Recorded effects, one after another in one small file: seconds where each begins, its length, and its loudest moment. */
export const CLIPS = {
  pass1: [0.1600, 3.8000, 1.9],
  pass2: [4.2800, 3.8000, 1.9],
  pass3: [8.4000, 3.8000, 1.9],
  street: [12.5200, 6.0000],
  engine: [18.8400, 2.5000],
  horn: [21.6600, 1.1974],
  truckhorn: [23.1774, 1.4437],
  beep: [24.9411, 0.8453],
  bell: [26.1064, 2.0900],
  roll: [28.5164, 4.0000],
  seam: [32.8364, 0.1600],
  skid: [33.3164, 1.6000],
  push: [35.2364, 0.3400],
  nitro: [35.8964, 2.2000],
  ignite: [38.4164, 1.3500],
  vent: [40.0864, 0.8000],
  gull1: [41.2064, 3.8923],
  gull2: [45.4187, 1.4512],
  gull3: [47.1899, 1.5557],
  eagle: [49.0657, 2.5220],
  wings: [51.9077, 1.7000],
} satisfies Record<string, [number, number, number?]>;
export type Clip = keyof typeof CLIPS;

/** Loops run past their ends into a copy of themselves, so the seam cannot be heard whatever padding a browser adds. */
export const loadClips = () => fetch('sfx/road.mp3').then((r) => { if (!r.ok) throw new Error(`Effects: ${r.status}`); return r.arrayBuffer(); }).then((b) => new OfflineAudioContext(1, 1, 32000).decodeAudioData(b));
