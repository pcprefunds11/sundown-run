export interface Segment {
  /** metres */ len: number;
  /** total degrees turned over the segment, positive = right */ turn: number;
  /** downhill slope, 0.2 = 20%. Longboards need a real hill: keep it above 0.2. */ grade: number;
}
export type CourseId = 'coast' | 'canyon' | 'bandarban' | 'chattogram' | 'tokyo' | 'rio' | 'sanfran' | 'alps' | 'santorini' | 'iceland' | 'morocco' | 'cabot';
type RGB = [number, number, number];

/** What the ground does beside the road. It stays level for `shelf` metres first. */
export interface Side { kind: 'sea' | 'bank' | 'valley' | 'wall'; shelf?: number; /** lowest and highest bank */ amp?: [number, number]; drop?: number; run?: number }
export type TreeKind = 'oak' | 'broad' | 'maple' | 'pine' | 'palm' | 'banana' | 'bamboo' | 'cypress' | 'bush' | 'fern';
export interface Plants { kind: TreeKind; /** metres between them */ every: number; side: -1 | 0 | 1; near: number; far: number; size: [number, number]; tint: [string, string] }
export type TownStyle = 'dhaka' | 'tokyo' | 'favela' | 'victorian' | 'chalet' | 'cyclades' | 'kasbah' | 'bamboo' | 'nordic' | 'cottage';
export interface Town { style: TownStyle; /** rows of buildings: nearest edge, spread, spacing along the road, floors */ rows: { d: number; spread: number; every: number; floors: [number, number]; side: -1 | 0 | 1; chance?: number }[] }
export type VehicleKind = 'estate' | 'pickup' | 'van' | 'cng' | 'bus' | 'truck' | 'jeep' | 'taxi' | 'kei';
export type Guard = 'rail' | 'stone' | 'posts' | 'wall' | 'fence';

export interface Theme {
  /** Sun or moon. `az` is degrees right of the start direction, `el` degrees above the horizon. */
  light: { az: number; el: number; color: RGB; power: number; ambient: number; disc?: number };
  sky: { top: RGB; mid: RGB; low: RGB; glow: RGB; cloud: number; heavy: number; night?: boolean; aurora?: boolean };
  haze: { color: RGB; density: number; glow: number; /** low cloud lying below `top` metres */ mist?: { top: number; soft: number; amount: number } };
  exposure: number;
  left: Side; right: Side;
  hills: { height: number; from: number; to: number; snow?: number };
  sea?: boolean;
  ground: { base: string; alt: string; green: string; dirt: string; rock: string; verge: string; shrub: string; shrubs: number };
  grass: { amount: number; height: number; a: string; b: string; c: string; bare: number } | null;
  plants: Plants[];
  forest?: { kind: 'broad' | 'maple' | 'pine' | 'oak'; amount: number; tint: [string, string]; side: -1 | 0 | 1; near: number };
  rocks: { amount: number; size: number; color: string; wall?: boolean };
  road: { tint: string; centre: 'double' | 'dash' | 'single' | 'none'; paint: string; edge: string | null; wet?: number; cracks: number; kerb?: boolean };
  leftHand?: boolean;
  vehicles: VehicleKind[]; paints: string[];
  town?: Town; guard: { left?: Guard; right?: Guard }; poles?: boolean; lamps?: number; lampColor?: string;
  weather?: 'rain' | 'snow' | 'leaves' | 'petals';
  extras?: ('stacks' | 'headland' | 'bridge' | 'sugarloaf' | 'bunting' | 'windmill')[];
}
export interface Course {
  id: CourseId; name: string; place: string; blurb: string; level: 1 | 2 | 3;
  heading: number; endHeight: number; seed: number;
  race: Segment[]; runout: Segment[]; theme: Theme;
}

const seg = (len: number, turn: number, grade: number): Segment => ({ len, turn, grade });
const DUSTY = ['#6d5a48', '#8f2f22', '#3d5a63', '#b9ae98', '#2c3034', '#7b7f45'];
const TROPIC: Theme['sky'] = { top: [.05, .17, .40], mid: [.26, .48, .70], low: [.86, .82, .74], glow: [1, .70, .40], cloud: .56, heavy: .62 };

export const COURSES: Record<CourseId, Course> = {
  coast: {
    id: 'coast', name: 'Sunset Coast', place: 'California', blurb: 'Fast sweepers above the sea', level: 1, heading: 0, endHeight: 9, seed: 11,
    race: [seg(45, -22, .344), seg(45, 22, .251), seg(130, 62, .259), seg(45, 0, .267), seg(120, -62, .235), seg(50, -23, .375), seg(50, 23, .274), seg(74, 68, .235), seg(40, 12, .375), seg(40, -21, .274), seg(88, -78, .212), seg(42, -21, .375), seg(43, 21, .274), seg(78, 66, .235), seg(36, -20, .341), seg(73, 39, .38), seg(36, -20, .274), seg(120, -52, .212), seg(42, -23, .279), seg(86, 46, .351), seg(42, -23, .251)],
    runout: [seg(115, 19, .186), seg(115, -13, .186), seg(75, 21, .333), seg(75, -21, .333)],
    theme: {
      light: { az: 16.7, el: 13.7, color: [1, .74, .47], power: 6.4, ambient: .5 },
      sky: { top: [.018, .100, .36], mid: [.09, .30, .66], low: [.68, .70, .70], glow: [1, .72, .42], cloud: .74, heavy: 1 },
      haze: { color: [.32, .47, .66], density: .00011, glow: .62 }, exposure: 1,
      left: { kind: 'sea' }, right: { kind: 'bank', amp: [1, 19] }, hills: { height: 190, from: 140, to: 1300 }, sea: true,
      ground: { base: '#7d5c2f', alt: '#94743f', green: '#4a4620', dirt: '#5b3f25', rock: '#4a4038', verge: '#75592f', shrub: '#1d1f0d', shrubs: 1 },
      grass: { amount: 1.5, height: 1.1, a: '#a67c3c', b: '#c49c5c', c: '#5f5a28', bare: .05 },
      plants: [
        { kind: 'oak', every: 23, side: -1, near: 5, far: 34, size: [.9, 1.45], tint: ['#5a5a28', '#7c6a34'] }, { kind: 'oak', every: 27, side: 1, near: 4.5, far: 44, size: [.8, 1.35], tint: ['#565a28', '#75652f'] },
        { kind: 'bush', every: 5, side: -1, near: 3.4, far: 40, size: [.7, 1.7], tint: ['#454c22', '#6e6530'] }, { kind: 'bush', every: 7, side: 1, near: 5, far: 60, size: [.8, 2.2], tint: ['#4c5024', '#7a6a34'] }],
      forest: { kind: 'oak', amount: .55, tint: ['#55592c', '#7d713e'], side: 1, near: 34 },
      rocks: { amount: 1.3, size: 1, color: '#a08c74' },
      road: { tint: '#a0948a', centre: 'double', paint: '#cf8f1f', edge: '#cfc8ba', cracks: 1 },
      vehicles: ['estate', 'pickup', 'van'], paints: DUSTY, guard: {}, poles: true, extras: ['stacks', 'headland'],
    },
  },
  canyon: {
    id: 'canyon', name: 'Dust Canyon', place: 'Arizona', blurb: 'Tight, steep and rocky', level: 3, heading: 0, endHeight: 60, seed: 29,
    race: [seg(50, 23, .375), seg(50, -23, .274), seg(100, -50, .259), seg(35, -17, .375), seg(35, 17, .274), seg(90, 78, .235), seg(30, 14, .375), seg(30, -14, .274), seg(85, -80, .235), seg(60, -22, .38), seg(60, 35, .297), seg(75, 70, .235), seg(75, -66, .235), seg(35, 20, .369), seg(70, -39, .38), seg(35, 20, .297), seg(105, 88, .212), seg(30, 14, .375), seg(30, -14, .274), seg(110, -84, .235), seg(110, 39, .282), seg(45, -25, .341), seg(90, 49, .38), seg(45, -25, .274)],
    runout: [seg(240, -20, .17), seg(70, 21, .207), seg(70, -21, .207)],
    theme: {
      light: { az: -118, el: 15, color: [1, .74, .48], power: 6.2, ambient: .5 },
      sky: { top: [.035, .13, .38], mid: [.16, .37, .66], low: [.72, .70, .66], glow: [1, .72, .42], cloud: .58, heavy: .85 },
      haze: { color: [.42, .51, .64], density: .00022, glow: .7 }, exposure: 1,
      left: { kind: 'valley', drop: 62, run: 170 }, right: { kind: 'wall', amp: [7, 33] }, hills: { height: 640, from: 230, to: 1300 },
      ground: { base: '#80603a', alt: '#a08355', green: '#4c4b22', dirt: '#6d4c2c', rock: '#8d7253', verge: '#6e5a44', shrub: '#23240f', shrubs: .85 },
      grass: { amount: .85, height: .95, a: '#b08a50', b: '#cdae74', c: '#6a6128', bare: .34 },
      plants: [{ kind: 'oak', every: 44, side: -1, near: 6, far: 40, size: [.7, 1.2], tint: ['#565a28', '#7a6a34'] }, { kind: 'bush', every: 6, side: 0, near: 3.4, far: 46, size: [.6, 1.5], tint: ['#4d5026', '#80703c'] }],
      rocks: { amount: 1.2, size: 1, color: '#c9aa80', wall: true },
      road: { tint: '#a3968a', centre: 'double', paint: '#cf8f1f', edge: '#cfc8ba', cracks: 1 },
      vehicles: ['estate', 'pickup', 'van'], paints: DUSTY, guard: {}, poles: true,
    },
  },
  bandarban: {
    id: 'bandarban', name: 'Bandarban', place: 'Bangladesh', blurb: 'Hill road above the clouds', level: 3, heading: 0, endHeight: 150, seed: 41,
    race: [seg(40, -20, .344), seg(40, 20, .251), seg(85, 62, .235), seg(45, 0, .358), seg(80, -84, .235), seg(95, 31, .282), seg(70, 72, .212), seg(30, 14, .38), seg(30, -14, .297), seg(78, -88, .235), seg(55, -18, .375), seg(55, 34, .274), seg(72, 78, .235), seg(45, 0, .358), seg(84, -70, .235), seg(60, 29, .38), seg(60, -29, .297), seg(80, -58, .235), seg(88, 82, .235), seg(37, -21, .341), seg(76, 42, .38), seg(37, -21, .274)],
    runout: [seg(120, 30, .166), seg(120, -9, .166), seg(70, 21, .207), seg(70, -21, .207)],
    theme: {
      light: { az: -22, el: 19, color: [1, .80, .56], power: 6, ambient: .62 }, sky: { ...TROPIC, cloud: .58, heavy: .5 },
      haze: { color: [.62, .72, .78], density: .00042, glow: .8, mist: { top: 128, soft: 16, amount: .0085 } }, exposure: 1,
      left: { kind: 'valley', drop: 120, run: 190 }, right: { kind: 'bank', amp: [5, 24] }, hills: { height: 430, from: 160, to: 1250 },
      ground: { base: '#3f5a24', alt: '#5a7030', green: '#2d4a1c', dirt: '#8a4f2a', rock: '#8b5a38', verge: '#87603f', shrub: '#152a0d', shrubs: 1 },
      grass: { amount: 1.1, height: 1.05, a: '#5c8430', b: '#87a042', c: '#38601f', bare: .1 },
      plants: [
        { kind: 'broad', every: 14, side: 0, near: 6, far: 34, size: [.95, 1.7], tint: ['#3f6a24', '#62822f'] }, { kind: 'bamboo', every: 21, side: 0, near: 5.5, far: 20, size: [.9, 1.35], tint: ['#5f8a34', '#8fa648'] },
        { kind: 'banana', every: 15, side: 0, near: 4.2, far: 16, size: [.8, 1.3], tint: ['#5d9130', '#86a83e'] }, { kind: 'fern', every: 3.2, side: 0, near: 3.2, far: 22, size: [.7, 1.6], tint: ['#3f6e26', '#6c9238'] }],
      forest: { kind: 'broad', amount: 1.4, tint: ['#345c22', '#5c7a30'], side: 0, near: 30 },
      rocks: { amount: .35, size: .8, color: '#9a7258' },
      road: { tint: '#a89a8c', centre: 'dash', paint: '#d8d2c4', edge: null, cracks: 1.3 },
      leftHand: true, vehicles: ['jeep', 'cng', 'bus', 'jeep', 'truck'], paints: ['#c8a227', '#2c6e49', '#b3332a', '#2d5d8f', '#d8d3c5', '#6b7f3a'],
      town: { style: 'bamboo', rows: [{ d: 10, spread: 7, every: 62, floors: [1, 1], side: 0, chance: .62 }] },
      guard: { left: 'posts' }, poles: true, extras: ['bunting'],
    },
  },
  chattogram: {
    id: 'chattogram', name: 'Chattogram', place: 'Bangladesh', blurb: 'Down through the port city', level: 2, heading: 0, endHeight: 8, seed: 53,
    race: [seg(55, -26, .279), seg(55, 26, .229), seg(90, 57, .235), seg(55, 26, .344), seg(55, -26, .251), seg(80, -66, .212), seg(65, -31, .344), seg(65, 31, .251), seg(85, 70, .212), seg(37, 18, .344), seg(38, -18, .251), seg(110, -60, .235), seg(35, 20, .279), seg(70, -39, .351), seg(35, 20, .251), seg(80, 58, .235), seg(90, -52, .235), seg(52, -29, .279), seg(106, 57, .351), seg(52, -29, .251)],
    runout: [seg(115, 16, .145), seg(115, -16, .145), seg(75, 21, .103), seg(75, -21, .103)],
    theme: {
      light: { az: 11, el: 12, color: [1, .70, .42], power: 5.8, ambient: .66 }, sky: { ...TROPIC, low: [.92, .76, .58], cloud: .5, heavy: .55 },
      haze: { color: [.66, .62, .58], density: .00085, glow: .9 }, exposure: 1.02,
      left: { kind: 'valley', shelf: 60, drop: 16, run: 260 }, right: { kind: 'bank', shelf: 34, amp: [5, 22] }, hills: { height: 120, from: 300, to: 1500 }, sea: true,
      ground: { base: '#7a6a4c', alt: '#8e7c5a', green: '#4c6428', dirt: '#6e5338', rock: '#7d6a55', verge: '#8a7f70', shrub: '#24361a', shrubs: .7 },
      grass: { amount: .28, height: .6, a: '#6f8a3a', b: '#9a9a50', c: '#46692a', bare: .4 },
      plants: [{ kind: 'palm', every: 30, side: 0, near: 3.4, far: 5, size: [.85, 1.25], tint: ['#58802e', '#7d963c'] }, { kind: 'broad', every: 46, side: 0, near: 3.6, far: 6, size: [.75, 1.1], tint: ['#47702a', '#6b8836'] }],
      rocks: { amount: .12, size: .5, color: '#9a8a76' },
      road: { tint: '#a39a90', centre: 'dash', paint: '#d8d2c4', edge: '#c9c2b0', cracks: 1.2, kerb: true },
      leftHand: true, vehicles: ['cng', 'bus', 'cng', 'truck', 'van'], paints: ['#2f7d4f', '#b3332a', '#2d5d8f', '#d8a227', '#d8d3c5', '#7d3f7a'],
      town: { style: 'dhaka', rows: [{ d: 8.5, spread: 1.5, every: 14, floors: [2, 6], side: 0, chance: .9 }, { d: 27, spread: 9, every: 19, floors: [4, 11], side: 0, chance: .85 }, { d: 52, spread: 40, every: 24, floors: [5, 16], side: 0, chance: .7 }] },
      guard: {}, poles: true, extras: ['bunting'],
    },
  },
  tokyo: {
    id: 'tokyo', name: 'Neon Hill', place: 'Tokyo, Japan', blurb: 'Night ride in the rain', level: 2, heading: 0, endHeight: 12, seed: 67,
    race: [seg(50, 23, .344), seg(50, -23, .251), seg(80, -58, .235), seg(60, -29, .375), seg(60, 29, .274), seg(76, 72, .212), seg(30, -14, .344), seg(30, 14, .251), seg(80, 48, .235), seg(110, -39, .259), seg(74, -74, .212), seg(35, 20, .341), seg(70, -39, .38), seg(35, 20, .274), seg(90, 60, .235), seg(80, -47, .259), seg(50, 23, .344), seg(50, -23, .251), seg(76, -50, .235), seg(37, -21, .341), seg(76, 42, .38), seg(37, -21, .274)],
    runout: [seg(115, 16, .145), seg(115, -16, .145), seg(75, 21, .124), seg(75, -21, .124)],
    theme: {
      light: { az: 40, el: 38, color: [.55, .66, 1], power: 1.15, ambient: 1.25, disc: .25 },
      sky: { top: [.012, .016, .045], mid: [.040, .036, .085], low: [.20, .11, .17], glow: [.16, .20, .34], cloud: .55, heavy: .5, night: true },
      haze: { color: [.105, .070, .125], density: .0021, glow: .1 }, exposure: 1.35,
      left: { kind: 'valley', shelf: 90, drop: 8, run: 200 }, right: { kind: 'bank', shelf: 90, amp: [2, 9] }, hills: { height: 40, from: 300, to: 1500 },
      ground: { base: '#5c5a5a', alt: '#6a6766', green: '#3a4430', dirt: '#4c4744', rock: '#5a5552', verge: '#77736e', shrub: '#20241c', shrubs: 0 },
      grass: null, plants: [{ kind: 'maple', every: 34, side: 0, near: 3.2, far: 4, size: [.55, .75], tint: ['#d28aa0', '#eab4c0'] }],
      rocks: { amount: 0, size: 1, color: '#777777' },
      road: { tint: '#7c7c84', centre: 'single', paint: '#dcdcdc', edge: '#d8d8d8', wet: 1, cracks: .3, kerb: true },
      leftHand: true, vehicles: ['taxi', 'kei', 'van', 'taxi', 'bus'], paints: ['#1c2a4a', '#d8d8d4', '#24242a', '#c8a01e', '#6c1f2a', '#3a5a52'],
      town: { style: 'tokyo', rows: [{ d: 8.3, spread: .8, every: 11, floors: [2, 7], side: 0, chance: .95 }, { d: 24, spread: 6, every: 17, floors: [6, 16], side: 0, chance: .9 }, { d: 48, spread: 40, every: 26, floors: [10, 34], side: 0, chance: .75 }] },
      guard: {}, poles: true, lamps: 32, lampColor: '#ffd9a0', weather: 'rain',
    },
  },
  rio: {
    id: 'rio', name: 'Morro Alto', place: 'Rio, Brazil', blurb: 'Painted houses to the bay', level: 2, heading: 0, endHeight: 8, seed: 71,
    race: [seg(42, -21, .375), seg(43, 21, .274), seg(95, 66, .235), seg(30, 14, .375), seg(30, -14, .274), seg(90, -88, .235), seg(60, -29, .38), seg(60, 29, .297), seg(80, 64, .235), seg(100, -26, .282), seg(82, 76, .235), seg(40, 20, .375), seg(40, -20, .274), seg(95, -80, .235), seg(65, 31, .38), seg(65, -31, .297), seg(90, -39, .235), seg(80, 42, .259), seg(37, -21, .341), seg(76, 42, .38), seg(37, -21, .274)],
    runout: [seg(115, 16, .166), seg(115, -16, .166), seg(75, 21, .248), seg(75, -21, .248)],
    theme: {
      light: { az: 34, el: 27, color: [1, .86, .66], power: 6.4, ambient: .66 },
      sky: { top: [.02, .13, .42], mid: [.12, .40, .74], low: [.72, .80, .84], glow: [1, .84, .6], cloud: .48, heavy: .35 },
      haze: { color: [.56, .70, .82], density: .0002, glow: .45 }, exposure: .98,
      left: { kind: 'sea', shelf: 6 }, right: { kind: 'bank', shelf: 3, amp: [16, 46] }, hills: { height: 520, from: 120, to: 1100 }, sea: true,
      ground: { base: '#4a5c2a', alt: '#6c7238', green: '#2f4a1e', dirt: '#94603a', rock: '#7d6a58', verge: '#8d7a62', shrub: '#152a10', shrubs: 1 },
      grass: { amount: .6, height: .75, a: '#6d8a36', b: '#98a04a', c: '#3f6824', bare: .25 },
      plants: [{ kind: 'palm', every: 19, side: 0, near: 4, far: 26, size: [.9, 1.5], tint: ['#4f7d2c', '#7f9a3e'] }, { kind: 'broad', every: 24, side: 0, near: 6, far: 40, size: [.8, 1.4], tint: ['#3d6826', '#5f8030'] }, { kind: 'fern', every: 5, side: 0, near: 3.4, far: 24, size: [.6, 1.4], tint: ['#3f6e26', '#6c9238'] }],
      forest: { kind: 'broad', amount: .8, tint: ['#2f5820', '#50742c'], side: 0, near: 60 },
      rocks: { amount: .5, size: 1, color: '#8f7f70' },
      road: { tint: '#a69c90', centre: 'dash', paint: '#d9a62a', edge: '#d8d2c6', cracks: 1.1, kerb: true },
      vehicles: ['taxi', 'van', 'bus', 'pickup', 'estate'], paints: ['#e0b21e', '#d8d3c5', '#b3332a', '#2d6d8f', '#3a3c42', '#4f8f5a'],
      town: { style: 'favela', rows: [{ d: 9.2, spread: 2, every: 11, floors: [1, 4], side: 1, chance: .86 }, { d: 20, spread: 9, every: 9, floors: [2, 4], side: 1, chance: .9 }, { d: 36, spread: 30, every: 7, floors: [2, 4], side: 1, chance: .85 }, { d: 10, spread: 5, every: 26, floors: [1, 3], side: -1, chance: .6 }] },
      guard: { left: 'wall' }, poles: true, extras: ['sugarloaf'],
    },
  },
  sanfran: {
    id: 'sanfran', name: 'Fog Street', place: 'San Francisco', blurb: 'Crooked street, steep blocks', level: 1, heading: 0, endHeight: 6, seed: 83,
    race: [seg(45, 0, .279), seg(56, 58, .341), seg(60, -92, .279), seg(58, 84, .279), seg(60, -88, .279), seg(56, 72, .279), seg(80, -44, .38), seg(26, 0, .127), seg(70, 40, .38), seg(80, -66, .279), seg(70, 34, .38), seg(26, 0, .127), seg(80, -39, .38), seg(72, 74, .267), seg(64, -78, .267), seg(66, 70, .267), seg(80, -47, .38), seg(26, 0, .127), seg(76, 44, .38), seg(80, -58, .267), seg(90, 36, .355), seg(70, -18, .279)],
    runout: [seg(115, 16, .115), seg(265, -16, .069)],
    theme: {
      light: { az: -48, el: 24, color: [1, .84, .64], power: 5.6, ambient: .72 },
      sky: { top: [.05, .17, .42], mid: [.24, .46, .70], low: [.84, .82, .78], glow: [1, .8, .56], cloud: .46, heavy: .35 },
      haze: { color: [.68, .73, .78], density: .0004, glow: .5, mist: { top: 9, soft: 12, amount: .004 } }, exposure: .98,
      left: { kind: 'valley', shelf: 80, drop: 10, run: 260 }, right: { kind: 'valley', shelf: 80, drop: 10, run: 260 }, hills: { height: 60, from: 500, to: 1800 }, sea: true,
      ground: { base: '#76705f', alt: '#857c66', green: '#5a6a34', dirt: '#6a5a48', rock: '#726656', verge: '#a39c90', shrub: '#2a3a1c', shrubs: .4 },
      grass: { amount: .12, height: .5, a: '#6f8a3a', b: '#9a9a50', c: '#46692a', bare: .5 },
      plants: [{ kind: 'oak', every: 27, side: 0, near: 3.2, far: 4, size: [.55, .8], tint: ['#4f6a2a', '#738038'] }],
      rocks: { amount: 0, size: 1, color: '#8a8070' },
      road: { tint: '#a8a29a', centre: 'double', paint: '#d29a22', edge: '#d2ccc0', cracks: 1.1, kerb: true },
      vehicles: ['estate', 'taxi', 'van', 'pickup'], paints: ['#c9c2b2', '#7a2a24', '#35556b', '#d9b23a', '#2c3034', '#5a7a5c'],
      town: { style: 'victorian', rows: [{ d: 8.6, spread: .4, every: 8.6, floors: [3, 4], side: 0, chance: .97 }, { d: 34, spread: 6, every: 13, floors: [3, 6], side: 0, chance: .85 }, { d: 62, spread: 46, every: 17, floors: [3, 9], side: 0, chance: .75 }] },
      guard: {}, poles: true, extras: ['bridge'],
    },
  },
  alps: {
    id: 'alps', name: 'Edelpass', place: 'Switzerland', blurb: 'Hairpins under the snow', level: 3, heading: 0, endHeight: 90, seed: 97,
    race: [seg(60, -29, .375), seg(60, 29, .274), seg(80, 96, .212), seg(55, 26, .38), seg(55, -26, .297), seg(82, -104, .212), seg(65, 31, .38), seg(65, -31, .297), seg(80, -70, .235), seg(45, -22, .375), seg(45, 22, .274), seg(84, 100, .212), seg(60, -29, .38), seg(60, 29, .297), seg(76, 40, .259), seg(84, -98, .212), seg(35, 20, .369), seg(70, -39, .38), seg(35, 20, .297), seg(80, 50, .235), seg(37, -21, .341), seg(76, 42, .38), seg(37, -21, .274)],
    runout: [seg(120, 10, .166), seg(120, -29, .166), seg(70, 21, .207), seg(70, -21, .207)],
    theme: {
      light: { az: -62, el: 33, color: [1, .92, .80], power: 6.4, ambient: .62 },
      sky: { top: [.012, .085, .34], mid: [.07, .29, .68], low: [.58, .72, .84], glow: [1, .92, .78], cloud: .44, heavy: .3 },
      haze: { color: [.52, .66, .84], density: .00013, glow: .3 }, exposure: .95,
      left: { kind: 'valley', drop: 110, run: 230 }, right: { kind: 'bank', amp: [6, 34] }, hills: { height: 1250, from: 220, to: 1900, snow: 420 },
      ground: { base: '#55702c', alt: '#6f8636', green: '#3d5c22', dirt: '#6d5a40', rock: '#77736c', verge: '#7a7362', shrub: '#152812', shrubs: .9 },
      grass: { amount: 1.05, height: .62, a: '#6d9236', b: '#96ac4c', c: '#456f26', bare: .1 },
      plants: [{ kind: 'pine', every: 9, side: 0, near: 6, far: 48, size: [.8, 1.7], tint: ['#2f5226', '#4a6a30'] }, { kind: 'bush', every: 16, side: 0, near: 4, far: 40, size: [.5, 1.1], tint: ['#48682a', '#6b8236'] }],
      forest: { kind: 'pine', amount: 1.3, tint: ['#28481f', '#3f5f2a'], side: 0, near: 45 },
      rocks: { amount: 1.1, size: 1.1, color: '#a09c94' },
      road: { tint: '#a6a4a2', centre: 'dash', paint: '#e2e0da', edge: '#dcdad4', cracks: .7 },
      vehicles: ['estate', 'van', 'bus', 'estate'], paints: ['#a81f1f', '#e2e0d8', '#2c3a4c', '#5a6a72', '#e0b21e', '#33403a'],
      town: { style: 'chalet', rows: [{ d: 15, spread: 14, every: 74, floors: [2, 3], side: 0, chance: .7 }, { d: 50, spread: 90, every: 60, floors: [2, 3], side: -1, chance: .7 }] },
      guard: { left: 'stone' },
    },
  },
  santorini: {
    id: 'santorini', name: 'White Cliffs', place: 'Santorini, Greece', blurb: 'Blue domes over the caldera', level: 2, heading: 0, endHeight: 14, seed: 101,
    race: [seg(47, 22, .344), seg(48, -22, .251), seg(90, -54, .235), seg(40, -20, .375), seg(40, 20, .274), seg(80, 80, .235), seg(55, 26, .375), seg(55, -26, .274), seg(76, -74, .235), seg(35, -17, .344), seg(35, 17, .251), seg(110, 52, .259), seg(90, -60, .235), seg(35, 20, .341), seg(70, -39, .38), seg(35, 20, .274), seg(80, 70, .235), seg(100, -36, .259), seg(42, -23, .341), seg(86, 47, .38), seg(42, -23, .274)],
    runout: [seg(115, 16, .166), seg(115, -16, .166), seg(75, 21, .248), seg(75, -21, .248)],
    theme: {
      light: { az: -34, el: 17, color: [1, .80, .58], power: 6.2, ambient: .7 },
      sky: { top: [.03, .14, .42], mid: [.17, .41, .72], low: [.88, .76, .66], glow: [1, .74, .5], cloud: .36, heavy: .25 },
      haze: { color: [.62, .68, .80], density: .00016, glow: .6 }, exposure: .92,
      left: { kind: 'sea', shelf: 4 }, right: { kind: 'bank', shelf: 3, amp: [8, 30] }, hills: { height: 260, from: 140, to: 1100 }, sea: true,
      ground: { base: '#8d7355', alt: '#a88d68', green: '#6d6a3a', dirt: '#744f3a', rock: '#6b4a3c', verge: '#94826a', shrub: '#3a3c1e', shrubs: .6 },
      grass: { amount: .4, height: .6, a: '#b09758', b: '#cdb678', c: '#7a7a38', bare: .45 },
      plants: [{ kind: 'cypress', every: 30, side: 0, near: 5, far: 34, size: [.8, 1.3], tint: ['#2f4a22', '#45602c'] }, { kind: 'oak', every: 44, side: 0, near: 5, far: 30, size: [.5, .8], tint: ['#6d7a4a', '#8f9560'] }, { kind: 'bush', every: 8, side: 0, near: 3.4, far: 30, size: [.5, 1.1], tint: ['#a8326e', '#c4487e'] }, { kind: 'bush', every: 9, side: 0, near: 3.4, far: 40, size: [.5, 1.1], tint: ['#5c6a34', '#7d8448'] }],
      rocks: { amount: .9, size: 1, color: '#8a6a58' },
      road: { tint: '#aca298', centre: 'dash', paint: '#dedad0', edge: '#dedad0', cracks: .9 },
      vehicles: ['kei', 'pickup', 'van', 'bus'], paints: ['#e4e0d6', '#2f6f9f', '#c9c2b2', '#b5452c', '#4a5560', '#8fb0b8'],
      town: { style: 'cyclades', rows: [{ d: 9, spread: 2.5, every: 14, floors: [1, 2], side: 1, chance: .75 }, { d: 20, spread: 12, every: 10, floors: [1, 3], side: 1, chance: .85 }, { d: 40, spread: 34, every: 11, floors: [1, 2], side: 1, chance: .75 }, { d: 9.5, spread: 6, every: 34, floors: [1, 2], side: -1, chance: .6 }] },
      guard: { left: 'wall' }, extras: ['windmill', 'headland'],
    },
  },
  iceland: {
    id: 'iceland', name: 'Aurora Pass', place: 'Iceland', blurb: 'Snow, black rock, green sky', level: 2, heading: 0, endHeight: 40, seed: 113,
    race: [seg(60, -29, .344), seg(60, 29, .251), seg(110, 56, .235), seg(50, 23, .375), seg(50, -23, .274), seg(100, -70, .235), seg(35, 20, .341), seg(70, -39, .38), seg(35, 20, .274), seg(86, 64, .235), seg(45, 22, .344), seg(45, -22, .251), seg(120, -57, .259), seg(80, -40, .235), seg(37, 21, .369), seg(76, -42, .38), seg(37, 21, .297), seg(90, 72, .235), seg(42, -23, .341), seg(86, 47, .38), seg(42, -23, .274)],
    runout: [seg(120, 16, .166), seg(120, -16, .166), seg(70, 21, .207), seg(70, -21, .207)],
    theme: {
      light: { az: -30, el: 30, color: [.62, .80, 1], power: 2.5, ambient: 1.05, disc: .5 },
      sky: { top: [.006, .016, .050], mid: [.014, .045, .095], low: [.055, .125, .165], glow: [.10, .16, .24], cloud: .30, heavy: .2, night: true, aurora: true },
      haze: { color: [.060, .115, .155], density: .00055, glow: .12 }, exposure: 1.5,
      left: { kind: 'valley', drop: 44, run: 170 }, right: { kind: 'bank', amp: [4, 20] }, hills: { height: 820, from: 200, to: 1500, snow: -200 },
      ground: { base: '#c9d3dc', alt: '#aebcc9', green: '#8f9da8', dirt: '#5b6068', rock: '#33363c', verge: '#8d969e', shrub: '#2b2f36', shrubs: .5 },
      grass: { amount: .25, height: .55, a: '#8f8c78', b: '#b0ab94', c: '#6d6a58', bare: .5 },
      plants: [{ kind: 'pine', every: 40, side: 0, near: 9, far: 50, size: [.5, .9], tint: ['#4a5f5c', '#6d8080'] }],
      rocks: { amount: 1.5, size: 1.1, color: '#55585f' },
      road: { tint: '#8d9299', centre: 'dash', paint: '#dfe3e6', edge: '#dfe3e6', cracks: .8 },
      vehicles: ['jeep', 'estate', 'van', 'truck'], paints: ['#a83a2a', '#d8dcde', '#2c3a4c', '#5a6a72', '#c79a2a', '#33403a'],
      town: { style: 'nordic', rows: [{ d: 15, spread: 12, every: 90, floors: [1, 2], side: 0, chance: .65 }] },
      guard: { left: 'rail' }, lamps: 0, weather: 'snow',
    },
  },
  morocco: {
    id: 'morocco', name: 'Atlas Road', place: 'Morocco', blurb: 'Red rock and mud towers', level: 2, heading: 0, endHeight: 70, seed: 127,
    race: [seg(55, -26, .344), seg(55, 26, .251), seg(96, 72, .235), seg(40, 20, .375), seg(40, -20, .274), seg(90, -84, .235), seg(65, 40, .375), seg(65, -22, .274), seg(80, -62, .235), seg(60, -29, .375), seg(60, 29, .274), seg(90, 88, .235), seg(35, 17, .375), seg(35, -17, .274), seg(92, -76, .235), seg(37, 21, .369), seg(76, -42, .38), seg(37, 21, .297), seg(88, 54, .235), seg(42, -23, .341), seg(86, 47, .38), seg(42, -23, .274)],
    runout: [seg(120, 27, .166), seg(120, -11, .166), seg(70, 21, .207), seg(70, -21, .207)],
    theme: {
      light: { az: -46, el: 26, color: [1, .76, .52], power: 6.6, ambient: .58 },
      sky: { top: [.025, .14, .42], mid: [.15, .40, .72], low: [.86, .74, .62], glow: [1, .74, .46], cloud: .34, heavy: .25 },
      haze: { color: [.66, .58, .54], density: .00024, glow: .65 }, exposure: .97,
      left: { kind: 'valley', drop: 54, run: 200 }, right: { kind: 'wall', amp: [5, 30] }, hills: { height: 780, from: 220, to: 1500, snow: 720 },
      ground: { base: '#a85f36', alt: '#bf7a48', green: '#6c6a30', dirt: '#8a4526', rock: '#9a4f2e', verge: '#9a6c4c', shrub: '#4a4a20', shrubs: .55 },
      grass: { amount: .32, height: .6, a: '#b89456', b: '#d0b070', c: '#7a7a38', bare: .5 },
      plants: [{ kind: 'palm', every: 34, side: 0, near: 6, far: 40, size: [.75, 1.2], tint: ['#5f7a34', '#8a9448'] }, { kind: 'bush', every: 7, side: 0, near: 3.4, far: 46, size: [.45, 1.0], tint: ['#6a6a34', '#8f8248'] }],
      rocks: { amount: 1.1, size: 1, color: '#c07a50', wall: true },
      road: { tint: '#ac9888', centre: 'dash', paint: '#dcd2c0', edge: null, cracks: 1.1 },
      vehicles: ['van', 'truck', 'taxi', 'pickup'], paints: ['#d8c9a8', '#2f6f73', '#b5452c', '#e2ddd0', '#c79a2a', '#4a5560'],
      town: { style: 'kasbah', rows: [{ d: 11, spread: 9, every: 34, floors: [1, 3], side: 0, chance: .6 }, { d: 34, spread: 50, every: 22, floors: [1, 4], side: -1, chance: .6 }] },
      guard: { left: 'posts' }, poles: true,
    },
  },
  cabot: {
    id: 'cabot', name: 'Maple Shore', place: 'Nova Scotia, Canada', blurb: 'Autumn forest by the ocean', level: 1, heading: 0, endHeight: 10, seed: 139,
    race: [seg(55, 26, .344), seg(55, -26, .251), seg(130, -60, .259), seg(45, -22, .375), seg(45, 22, .274), seg(110, 62, .235), seg(60, 29, .375), seg(60, -29, .274), seg(100, -58, .235), seg(45, -12, .375), seg(45, 25, .274), seg(90, 60, .235), seg(37, -21, .341), seg(76, 42, .38), seg(37, -21, .274), seg(110, -65, .235), seg(110, 44, .259), seg(47, -26, .341), seg(96, 52, .38), seg(47, -26, .274)],
    runout: [seg(115, 16, .166), seg(115, -16, .166), seg(75, 21, .29), seg(75, -21, .29)],
    theme: {
      light: { az: -40, el: 21, color: [1, .82, .60], power: 6, ambient: .6 },
      sky: { top: [.035, .13, .36], mid: [.16, .36, .64], low: [.76, .76, .74], glow: [1, .78, .52], cloud: .56, heavy: .55 },
      haze: { color: [.54, .62, .72], density: .00022, glow: .6 }, exposure: .98,
      left: { kind: 'sea', shelf: 2 }, right: { kind: 'bank', amp: [4, 22] }, hills: { height: 380, from: 110, to: 1100 }, sea: true,
      ground: { base: '#7c5a2c', alt: '#94702f', green: '#5a5a26', dirt: '#5c4028', rock: '#6a5c50', verge: '#6f604c', shrub: '#5c2a10', shrubs: .8 },
      grass: { amount: .85, height: .75, a: '#a0803a', b: '#bd9a50', c: '#6c6a2a', bare: .15 },
      plants: [
        { kind: 'maple', every: 10, side: 0, near: 6, far: 40, size: [.9, 1.6], tint: ['#c4481c', '#e08a24'] }, { kind: 'maple', every: 17, side: 0, near: 6, far: 40, size: [.9, 1.5], tint: ['#d89a2a', '#b8a030'] },
        { kind: 'pine', every: 18, side: 0, near: 8, far: 46, size: [.8, 1.4], tint: ['#35522a', '#4d6832'] }, { kind: 'bush', every: 7, side: 0, near: 3.4, far: 36, size: [.6, 1.3], tint: ['#a84a1e', '#8f7a30'] }],
      forest: { kind: 'maple', amount: 1.3, tint: ['#b0441c', '#c98a2c'], side: 1, near: 34 },
      rocks: { amount: 1, size: 1, color: '#96897c' },
      road: { tint: '#a29a94', centre: 'double', paint: '#d29a22', edge: '#d8d2c6', cracks: 1 },
      vehicles: ['pickup', 'estate', 'van', 'truck'], paints: ['#8f2f22', '#d8d3c5', '#35556b', '#2c3034', '#4f6b4a', '#b98a3a'],
      town: { style: 'cottage', rows: [{ d: 13, spread: 10, every: 96, floors: [1, 2], side: 0, chance: .7 }] },
      guard: { left: 'rail' }, poles: true, weather: 'leaves', extras: ['stacks'],
    },
  },
};
export const COURSE_LIST = Object.values(COURSES);
export const isCourse = (x: unknown): x is CourseId => typeof x === 'string' && Object.prototype.hasOwnProperty.call(COURSES, x);
