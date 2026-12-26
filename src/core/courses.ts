export interface Segment {
  /** metres */ len: number;
  /** total degrees turned over the segment, positive = right */ turn: number;
  /** downhill slope, 0.2 = 20%. Longboards need a real hill: keep it above 0.2. */ grade: number;
  /** another street crosses here */ cross?: boolean;
}
export type CourseId = 'coast' | 'canyon' | 'bandarban' | 'chattogram' | 'tokyo' | 'rio' | 'sanfran' | 'alps' | 'santorini' | 'iceland' | 'morocco' | 'cabot';
type RGB = [number, number, number];

/** What the ground does beside the road. It stays level for `shelf` metres first. */
export interface Side { kind: 'sea' | 'bank' | 'valley' | 'wall' | /** meadow below a rock face */ 'cliff' | /** behind a tall concrete wall */ 'retain'; shelf?: number; /** lowest and highest bank */ amp?: [number, number]; drop?: number; run?: number }
export type TreeKind = 'oak' | 'broad' | 'maple' | 'cherry' | 'pine' | 'palm' | 'banana' | 'bamboo' | 'cypress' | 'bush' | 'fern';
export interface Plants { kind: TreeKind; /** metres between them */ every: number; side: -1 | 0 | 1; near: number; far: number; size: [number, number]; tint: [string, string] }
export type TownStyle = 'favela' | 'victorian' | 'apartments' | 'chalet' | 'cyclades' | 'bamboo' | 'nordic';
export interface Town { style: TownStyle; /** rows of buildings: nearest edge, spread, spacing along the road, floors */ rows: { d: number; spread: number; every: number; floors: [number, number]; side: -1 | 0 | 1; chance?: number; /** part of the way down where they begin */ from?: number }[] }
export type BirdKind = 'gull' | 'eagle' | 'egret' | 'kite' | 'pigeon' | 'dove' | 'macaw' | 'goose' | 'stork';
/** A city avenue instead of a mountain road. All in metres from the middle of the street. */
export interface Street { /** to the kerb */ half: number; /** how far riders have room: cars are parked beyond */ free: number; /** middle of the lanes on each side */ lanes: number[]; /** middle of the parked cars */ park: number; /** width of the pavement */ walk: number; /** half the width of the streets that cross */ cross: number }
/** A hill of its own beside the road: metres along and across, height, radius. */
export interface Mound { s: number; d: number; h: number; r: number; kind: 'dome' | 'mesa' | 'peak' }
export type VehicleKind = 'estate' | 'pickup' | 'van' | 'cng' | 'bus' | 'truck' | 'jeep' | 'taxi' | 'kei' | 'sedan' | 'suv' | 'hatch' | 'coupe' | 'tram' | /** plain white delivery truck */ 'lorry' | /** truck with a loading ramp to jump off */ 'ramp';
export type Guard = 'rail' | 'blocks' | 'painted' | 'stones' | 'sandstone' | 'rubble' | 'basalt' | 'lowwall' | 'masonry' | 'retain';

export interface Theme {
  /** Sun or moon. `az` is degrees right of the start direction, `el` degrees above the horizon. */
  light: { az: number; el: number; color: RGB; power: number; ambient: number; disc?: number };
  sky: { top: RGB; mid: RGB; low: RGB; glow: RGB; cloud: number; heavy: number; night?: boolean; aurora?: boolean };
  haze: { color: RGB; density: number; glow: number; /** low cloud lying below `top` metres */ mist?: { top: number; soft: number; amount: number } };
  exposure: number;
  left: Side; right: Side;
  hills: { height: number; from: number; to: number; snow?: number };
  sea?: boolean;
  /** Low country at the foot of the road: its height, and how far it reaches to the left and ahead before the sea begins. */ plain?: { level: number; left: number; ahead: number };
  /** 0..1: how much of the far slopes is woodland. */ canopy?: number;
  birds?: BirdKind[];
  mounds?: Mound[];
  /** Bare rock standing out of the slopes: where, how rough, and its colours from shade to light. */ crags?: { side: -1 | 0 | 1; size: number; colors: [string, string, string]; /** 0..1: how much of the slope is bare */ bare: number };
  ground: { base: string; alt: string; green: string; dirt: string; rock: string; verge: string; shrub: string; shrubs: number };
  grass: { amount: number; height: number; a: string; b: string; c: string; bare: number } | null;
  plants: Plants[];
  forest?: { kind: 'broad' | 'maple' | 'pine' | 'oak'; amount: number; tint: [string, string]; side: -1 | 0 | 1; near: number };
  rocks: { amount: number; size: number; color: string; wall?: boolean };
  road: { tint: string; centre: 'double' | 'dash' | 'single' | 'none'; paint: string; edge: string | null; wet?: number; cracks: number; kerb?: boolean; /** cable-car tracks */ rails?: boolean };
  leftHand?: boolean;
  vehicles: VehicleKind[]; paints: string[]; plates?: 'pale' | 'yellow' | 'green';
  street?: Street; town?: Town; guard: { left?: Guard; right?: Guard }; poles?: boolean; lamps?: number; lampColor?: string;
  weather?: 'rain' | 'snow' | 'leaves' | 'petals';
  chevrons?: boolean;
  extras?: ('stacks' | 'headland' | 'bridge' | 'sugarloaf' | 'bunting' | 'windmill' | 'lighthouse' | 'waterfall' | 'kasbah' | 'tower' | 'port' | 'city' | 'fogsea' | 'village' | 'peaks' | 'fjord')[];
}
export interface Course {
  id: CourseId; name: string; place: string; blurb: string; level: 1 | 2 | 3;
  heading: number; endHeight: number; seed: number;
  race: Segment[]; runout: Segment[]; theme: Theme;
}

const seg = (len: number, turn: number, grade: number): Segment => ({ len, turn, grade });
/** City blocks, each [length, turn, grade], with a flatter crossing after every one. */
const blocks = (...l: [number, number, number][]): Segment[] => l.flatMap(([len, turn, grade], i) => [seg(len, turn, grade), ...(i < l.length - 1 ? [{ ...seg(22, 0, .185), cross: true }] : [])]);

export const COURSES: Record<CourseId, Course> = {
  coast: {
    id: 'coast', name: 'Sunset Coast', place: 'California', blurb: 'Fast sweepers into the sunset', level: 1, heading: 0, endHeight: 9, seed: 11,
    race: [seg(45, -22, .344), seg(45, 22, .251), seg(130, 62, .259), seg(45, 0, .267), seg(120, -62, .235), seg(50, -23, .375), seg(50, 23, .274), seg(74, 68, .235), seg(40, 12, .375), seg(40, -21, .274), seg(88, -78, .212), seg(42, -21, .375), seg(43, 21, .274), seg(78, 66, .235), seg(36, -20, .341), seg(73, 39, .38), seg(36, -20, .274), seg(120, -52, .212), seg(42, -23, .279), seg(86, 46, .351), seg(42, -23, .251)],
    runout: [seg(115, 19, .186), seg(115, -13, .186), seg(75, 21, .333), seg(75, -21, .333)],
    theme: {
      light: { az: -19, el: 9, color: [1, .70, .46], power: 5, ambient: .82 },
      sky: { top: [.075, .20, .42], mid: [.34, .44, .58], low: [.98, .60, .34], glow: [1, .56, .24], cloud: .40, heavy: .25 },
      haze: { color: [.58, .48, .48], density: .00016, glow: .55 }, exposure: .96,
      left: { kind: 'sea', shelf: 1 }, right: { kind: 'wall', amp: [9, 30] }, hills: { height: 260, from: 60, to: 1100 }, sea: true,
      crags: { side: 0, size: 1.5, bare: .62, colors: ['#63483a', '#a9795a', '#d8ae86'] },
      canopy: 0.35, ground: { base: '#6b5f2c', alt: '#8c7a36', green: '#4a5522', dirt: '#6a4628', rock: '#8a5232', verge: '#8a7050', shrub: '#22280f', shrubs: 1 },
      grass: { amount: 1.0, height: .7, a: '#8d8434', b: '#b79a44', c: '#5a6426', bare: .15 },
      plants: [
        { kind: 'oak', every: 26, side: 1, near: 9, far: 50, size: [.8, 1.5], tint: ['#4e5a24', '#6d6c2e'] }, { kind: 'pine', every: 34, side: 1, near: 16, far: 60, size: [.7, 1.2], tint: ['#3a4a22', '#4f5c2a'] },
        { kind: 'bush', every: 2.4, side: -1, near: 2.6, far: 16, size: [.7, 1.5], tint: ['#6f7a26', '#b09a2e'] }, { kind: 'bush', every: 4.5, side: 1, near: 3.2, far: 40, size: [.6, 1.6], tint: ['#5e6a24', '#a8902e'] }],
      forest: { kind: 'oak', amount: .8, tint: ['#454f22', '#6b6a30'], side: 1, near: 34 },
      rocks: { amount: .9, size: .9, color: '#b07a50' },
      road: { tint: '#7e7c7c', centre: 'double', paint: '#e09a1e', edge: '#ece8de', cracks: .1 },
      birds: ['gull', 'gull'], vehicles: ['estate', 'sedan', 'pickup', 'coupe', 'suv', 'van'], paints: ['#6d5a48', '#a02a22', '#3d5a63', '#d8d2c4', '#2c3034', '#7b7f45', '#8f9aa0', '#1f3a5a'], guard: { left: 'rail' }, chevrons: true, extras: ['stacks', 'headland'],
    },
  },
  canyon: {
    id: 'canyon', name: 'Dust Canyon', place: 'Arizona', blurb: 'Tight bends between red walls', level: 3, heading: 0, endHeight: 60, seed: 29,
    race: [seg(50, 23, .375), seg(50, -23, .274), seg(100, -50, .259), seg(35, -17, .375), seg(35, 17, .274), seg(90, 78, .235), seg(30, 14, .375), seg(30, -14, .274), seg(85, -80, .235), seg(60, -22, .38), seg(60, 35, .297), seg(75, 70, .235), seg(75, -66, .235), seg(35, 20, .369), seg(70, -39, .38), seg(35, 20, .297), seg(105, 88, .212), seg(30, 14, .375), seg(30, -14, .274), seg(110, -84, .235), seg(110, 39, .282), seg(45, -25, .341), seg(90, 49, .38), seg(45, -25, .274)],
    runout: [seg(240, -20, .17), seg(70, 21, .207), seg(70, -21, .207)],
    theme: {
      light: { az: -58, el: 40, color: [1, .90, .76], power: 6.4, ambient: .62 },
      sky: { top: [.025, .14, .46], mid: [.12, .38, .78], low: [.66, .78, .88], glow: [1, .88, .7], cloud: .52, heavy: .12 },
      haze: { color: [.50, .58, .74], density: .00016, glow: .3 }, exposure: .95,
      left: { kind: 'valley', drop: 62, run: 170 }, right: { kind: 'wall', amp: [14, 46] }, hills: { height: 760, from: 230, to: 1300 },
      mounds: [{ s: 60, d: -62, h: 34, r: 46, kind: 'mesa' }, { s: 300, d: -74, h: 44, r: 58, kind: 'mesa' }, { s: 560, d: -60, h: 30, r: 44, kind: 'mesa' }, { s: 820, d: -76, h: 46, r: 60, kind: 'mesa' }, { s: 1080, d: -62, h: 36, r: 48, kind: 'mesa' }, { s: 1340, d: -74, h: 44, r: 58, kind: 'mesa' }],
      crags: { side: 0, size: 2.3, bare: .95, colors: ['#82503f', '#bf8168', '#e6b496'] },
      ground: { base: '#a87258', alt: '#bf8f6e', green: '#6b6a34', dirt: '#8f4a2c', rock: '#a5674f', verge: '#9c7656', shrub: '#3c3f1c', shrubs: .6 },
      grass: { amount: .45, height: .55, a: '#a89a58', b: '#c4b070', c: '#6e7238', bare: .45 },
      plants: [{ kind: 'bush', every: 4, side: 0, near: 2.8, far: 40, size: [.6, 1.5], tint: ['#6a7238', '#9a9450'] }],
      rocks: { amount: .8, size: .8, color: '#c08a70' },
      road: { tint: '#8a8785', centre: 'dash', paint: '#e2a32a', edge: '#ece8de', cracks: .2 },
      birds: ['eagle', 'eagle'], vehicles: ['pickup', 'suv', 'coupe', 'estate', 'van', 'sedan'], paints: ['#6d5a48', '#a02a22', '#3d5a63', '#d8d2c4', '#2c3034', '#7b7f45', '#8f9aa0', '#1f3a5a'], guard: { left: 'rail', right: 'rail' }, chevrons: true,
    },
  },
  bandarban: {
    id: 'bandarban', name: 'Bandarban', place: 'Bangladesh', blurb: 'Green hills in the morning mist', level: 3, heading: 0, endHeight: 150, seed: 41,
    race: [seg(40, -20, .344), seg(40, 20, .251), seg(85, 62, .235), seg(45, 0, .358), seg(80, -84, .235), seg(95, 31, .282), seg(70, 72, .212), seg(30, 14, .38), seg(30, -14, .297), seg(78, -88, .235), seg(55, -18, .375), seg(55, 34, .274), seg(72, 78, .235), seg(45, 0, .358), seg(84, -70, .235), seg(60, 29, .38), seg(60, -29, .297), seg(80, -58, .235), seg(88, 82, .235), seg(37, -21, .341), seg(76, 42, .38), seg(37, -21, .274)],
    runout: [seg(120, 30, .166), seg(120, -9, .166), seg(70, 21, .207), seg(70, -21, .207)],
    theme: {
      light: { az: 42, el: 38, color: [1, .93, .80], power: 6, ambient: .72 },
      sky: { top: [.05, .21, .56], mid: [.20, .48, .82], low: [.72, .83, .91], glow: [1, .90, .72], cloud: .22, heavy: .1 },
      haze: { color: [.46, .62, .82], density: .00022, glow: .3, mist: { top: 90, soft: 26, amount: .0024 } }, exposure: .98,
      left: { kind: 'valley', drop: 120, run: 190 }, right: { kind: 'bank', amp: [4, 20] }, hills: { height: 330, from: 170, to: 1250 },
      canopy: 0.9, ground: { base: '#3f6322', alt: '#639036', green: '#2f5a1c', dirt: '#8a5a34', rock: '#7d5a3c', verge: '#8f8462', shrub: '#15300d', shrubs: 1 },
      grass: { amount: 1.2, height: .8, a: '#5f9432', b: '#8fb346', c: '#3a6c20', bare: .06 },
      plants: [
        { kind: 'broad', every: 4.6, side: 0, near: 5, far: 30, size: [1.0, 1.9], tint: ['#3a6e22', '#6a9634'] }, { kind: 'broad', every: 60, side: -1, near: 3.6, far: 5, size: [2.0, 2.5], tint: ['#3f7024', '#5f8a30'] }, { kind: 'bamboo', every: 26, side: 1, near: 6, far: 20, size: [.9, 1.3], tint: ['#5f8a34', '#8fa648'] },
        { kind: 'banana', every: 15, side: 1, near: 4, far: 16, size: [.8, 1.3], tint: ['#5d9a30', '#8cb43e'] }, { kind: 'bush', every: 2.2, side: 0, near: 3, far: 15, size: [.8, 1.8], tint: ['#3a6c20', '#6f9c38'] }, { kind: 'fern', every: 3.2, side: 0, near: 2.6, far: 16, size: [.7, 1.4], tint: ['#3f7626', '#78a43c'] }],
      forest: { kind: 'broad', amount: 3.4, tint: ['#2f5e20', '#5c8430'], side: 0, near: 26 },
      rocks: { amount: .25, size: .7, color: '#9a8468' },
      road: { tint: '#87868a', centre: 'dash', paint: '#ece9e0', edge: '#efece4', cracks: .2 },
      leftHand: true, birds: ['egret', 'kite'], vehicles: ['jeep', 'cng', 'bus', 'jeep', 'truck'], paints: ['#c8a227', '#2c6e49', '#b3332a', '#2d5d8f', '#d8d3c5', '#6b7f3a'], plates: 'green',
      town: { style: 'bamboo', rows: [{ d: 11, spread: 7, every: 150, floors: [1, 1], side: 1, chance: .8 }] },
      guard: { left: 'blocks', right: 'blocks' },
    },
  },
  chattogram: {
    id: 'chattogram', name: 'Chattogram', place: 'Bangladesh', blurb: 'Hill road above the port', level: 2, heading: 0, endHeight: 8, seed: 53,
    race: [seg(55, -26, .279), seg(55, 26, .229), seg(90, 57, .235), seg(55, 26, .344), seg(55, -26, .251), seg(80, -66, .212), seg(65, -31, .344), seg(65, 31, .251), seg(85, 70, .212), seg(37, 18, .344), seg(38, -18, .251), seg(110, -60, .235), seg(35, 20, .279), seg(70, -39, .351), seg(35, 20, .251), seg(80, 58, .235), seg(90, -52, .235), seg(52, -29, .279), seg(106, 57, .351), seg(52, -29, .251)],
    runout: [seg(115, 16, .145), seg(115, -16, .145), seg(75, 21, .103), seg(75, -21, .103)],
    theme: {
      light: { az: 52, el: 34, color: [1, .92, .78], power: 5.8, ambient: .74 },
      sky: { top: [.05, .20, .52], mid: [.22, .48, .80], low: [.76, .85, .92], glow: [1, .90, .74], cloud: .34, heavy: .1 },
      haze: { color: [.56, .69, .84], density: .00026, glow: .3 }, exposure: .97,
      left: { kind: 'valley', run: 150 }, right: { kind: 'bank', amp: [3, 17] }, hills: { height: 150, from: 60, to: 900 }, sea: true, plain: { level: 5, left: 520, ahead: 420 },
      canopy: 0.8, ground: { base: '#4d6428', alt: '#74863c', green: '#345a1e', dirt: '#8a6a44', rock: '#7d6a50', verge: '#94886c', shrub: '#1a3010', shrubs: 1 },
      grass: { amount: 1, height: .75, a: '#668e34', b: '#94ab48', c: '#406a22', bare: .1 },
      plants: [{ kind: 'broad', every: 5, side: 0, near: 5, far: 30, size: [.9, 1.7], tint: ['#3a6622', '#688c34'] }, { kind: 'broad', every: 70, side: -1, near: 3.6, far: 5, size: [2.0, 2.5], tint: ['#4a6e26', '#6b8632'] }, { kind: 'palm', every: 44, side: 0, near: 6, far: 24, size: [.85, 1.25], tint: ['#58802e', '#7d963c'] },
        { kind: 'bush', every: 2, side: 0, near: 2.8, far: 14, size: [.8, 1.9], tint: ['#3a6420', '#6c8e36'] }, { kind: 'banana', every: 22, side: 1, near: 4, far: 14, size: [.8, 1.2], tint: ['#5d9a30', '#8cb43e'] }],
      forest: { kind: 'broad', amount: 2.6, tint: ['#30581e', '#5a7a2e'], side: 0, near: 26 },
      rocks: { amount: .2, size: .6, color: '#9a8a76' },
      road: { tint: '#87868a', centre: 'dash', paint: '#e6a92c', edge: '#efece4', cracks: .15 },
      leftHand: true, birds: ['kite', 'egret', 'pigeon'], vehicles: ['cng', 'bus', 'cng', 'truck', 'van', 'hatch'], paints: ['#2f7d4f', '#b3332a', '#2d5d8f', '#d8a227', '#d8d3c5', '#7d3f7a'], plates: 'green',
      guard: { left: 'painted', right: 'painted' }, extras: ['city', 'port'],
    },
  },
  tokyo: {
    id: 'tokyo', name: 'Neon Hill', place: 'Tokyo, Japan', blurb: 'Cherry trees above the city lights', level: 2, heading: 0, endHeight: 12, seed: 67,
    race: [seg(50, 23, .344), seg(50, -23, .251), seg(80, -58, .235), seg(60, -29, .375), seg(60, 29, .274), seg(76, 72, .212), seg(30, -14, .344), seg(30, 14, .251), seg(80, 48, .235), seg(110, -39, .259), seg(74, -74, .212), seg(35, 20, .341), seg(70, -39, .38), seg(35, 20, .274), seg(90, 60, .235), seg(80, -47, .259), seg(50, 23, .344), seg(50, -23, .251), seg(76, -50, .235), seg(37, -21, .341), seg(76, 42, .38), seg(37, -21, .274)],
    runout: [seg(115, 16, .145), seg(115, -16, .145), seg(75, 21, .124), seg(75, -21, .124)],
    theme: {
      light: { az: 40, el: 42, color: [.62, .66, 1], power: 1.9, ambient: 1.15, disc: 0 },
      sky: { top: [.010, .020, .095], mid: [.026, .044, .190], low: [.115, .085, .34], glow: [.30, .16, .40], cloud: .22, heavy: .3, night: true },
      haze: { color: [.052, .048, .165], density: .00036, glow: .1 }, exposure: 1.4,
      left: { kind: 'valley', run: 120 }, right: { kind: 'retain', amp: [1, 5] }, hills: { height: 30, from: 200, to: 1500 }, plain: { level: 8, left: 2600, ahead: 3600 },
      canopy: 0.6, ground: { base: '#3c5226', alt: '#4f6430', green: '#2c4a1e', dirt: '#4c4034', rock: '#5a5552', verge: '#7a6c58', shrub: '#142010', shrubs: .8 },
      grass: { amount: .8, height: .55, a: '#4f7a30', b: '#6d9040', c: '#335a22', bare: .1 },
      plants: [{ kind: 'cherry', every: 7.5, side: -1, near: 3.4, far: 14, size: [1.2, 1.75], tint: ['#ff9ccc', '#ffd6ea'] }, { kind: 'cherry', every: 26, side: 1, near: 6, far: 18, size: [.9, 1.4], tint: ['#ff9ccc', '#ffd6ea'] }, { kind: 'broad', every: 15, side: 0, near: 8, far: 26, size: [.8, 1.3], tint: ['#34602a', '#4f7a34'] }, { kind: 'broad', every: 7, side: 1, near: 7, far: 30, size: [.8, 1.4], tint: ['#34602a', '#4f7a34'] }, { kind: 'bush', every: 1.1, side: 1, near: 3.4, far: 14, size: [.7, 1.5], tint: ['#3a6a28', '#5f8a38'] }, { kind: 'bush', every: 3, side: -1, near: 3, far: 14, size: [.6, 1.3], tint: ['#2f5a26', '#4a7430'] }],
      forest: { kind: 'broad', amount: 1, tint: ['#22401c', '#3c6026'], side: 0, near: 30 },
      rocks: { amount: 0, size: 1, color: '#777777' },
      road: { tint: '#808086', centre: 'dash', paint: '#f2f2f2', edge: '#f0f0f0', cracks: .1 },
      leftHand: true, birds: ['dove'], vehicles: ['taxi', 'kei', 'van', 'sedan', 'hatch', 'coupe'], paints: ['#1c2a4a', '#d8d8d4', '#24242a', '#8a8d92', '#6c1f2a', '#3a5a52'],
      guard: { left: 'rail', right: 'retain' }, lamps: 36, lampColor: '#ffd9a8', weather: 'petals', extras: ['city', 'tower'],
    },
  },
  rio: {
    id: 'rio', name: 'Morro Alto', place: 'Rio, Brazil', blurb: 'Green hillside over the bay', level: 2, heading: 0, endHeight: 8, seed: 71,
    race: [seg(42, -21, .375), seg(43, 21, .274), seg(95, 66, .235), seg(30, 14, .375), seg(30, -14, .274), seg(90, -88, .235), seg(60, -29, .38), seg(60, 29, .297), seg(80, 64, .235), seg(100, -26, .282), seg(82, 76, .235), seg(40, 20, .375), seg(40, -20, .274), seg(95, -80, .235), seg(65, 31, .38), seg(65, -31, .297), seg(90, -39, .235), seg(80, 42, .259), seg(37, -21, .341), seg(76, 42, .38), seg(37, -21, .274)],
    runout: [seg(115, 16, .166), seg(115, -16, .166), seg(75, 21, .248), seg(75, -21, .248)],
    theme: {
      light: { az: 48, el: 42, color: [1, .94, .82], power: 6.4, ambient: .72 },
      sky: { top: [.02, .16, .54], mid: [.12, .42, .84], low: [.62, .78, .90], glow: [1, .92, .76], cloud: .30, heavy: .1 },
      haze: { color: [.46, .63, .84], density: .00017, glow: .25 }, exposure: .95,
      left: { kind: 'valley', run: 130 }, right: { kind: 'bank', shelf: 1, amp: [10, 36] }, hills: { height: 160, from: 120, to: 1100 }, sea: true, plain: { level: 4, left: 330, ahead: 190 },
      crags: { side: 1, size: 1, bare: .22, colors: ['#4e3f30', '#8d7458', '#b89c78'] },
      canopy: 0.85, ground: { base: '#47662a', alt: '#6f8436', green: '#2f5a1c', dirt: '#94603a', rock: '#7d6a58', verge: '#9a8a68', shrub: '#152e0e', shrubs: 1 },
      grass: { amount: .95, height: .7, a: '#6b9a36', b: '#9cb44a', c: '#3f7022', bare: .1 },
      plants: [{ kind: 'broad', every: 5, side: 0, near: 5, far: 34, size: [.8, 1.6], tint: ['#3d7026', '#6c9432'] }, { kind: 'palm', every: 30, side: 0, near: 5, far: 26, size: [.9, 1.4], tint: ['#4f822c', '#7fa03e'] }, { kind: 'bush', every: 2, side: 0, near: 2.7, far: 16, size: [.7, 1.8], tint: ['#4a7c26', '#82a43a'] }, { kind: 'fern', every: 5, side: 0, near: 2.8, far: 18, size: [.6, 1.4], tint: ['#3f7e26', '#74a03a'] }],
      forest: { kind: 'broad', amount: 2.8, tint: ['#2f601e', '#58802c'], side: 0, near: 30 },
      rocks: { amount: .4, size: 1, color: '#8f7f70' },
      road: { tint: '#858388', centre: 'dash', paint: '#e8ab2e', edge: '#efece4', cracks: .1 },
      birds: ['macaw', 'gull'], vehicles: ['taxi', 'hatch', 'bus', 'pickup', 'estate', 'van'], paints: ['#d8d3c5', '#b3332a', '#2d6d8f', '#3a3c42', '#4f8f5a', '#c9a02a'],
      town: { style: 'favela', rows: [{ d: 46, spread: 26, every: 12, floors: [1, 3], side: 1, chance: .5 }] },
      guard: { left: 'rail', right: 'lowwall' }, extras: ['sugarloaf', 'city'],
    },
  },
  sanfran: {
    id: 'sanfran', name: 'Bayview Street', place: 'San Francisco', blurb: 'Weave through city traffic down to the bay', level: 2, heading: 0, endHeight: 3.2, seed: 83,
    race: blocks([84, 0, .27], [96, 0, .295], [92, 5, .285], [100, 5, .30], [88, 0, .29], [104, -6, .285], [92, -8, .30], [96, 0, .29], [84, 0, .28], [104, 6, .30], [92, 4, .29], [100, -6, .285], [96, 0, .295], [78, 0, .28]),
    runout: [{ ...seg(24, 0, .12), cross: true }, seg(58, 0, .075), seg(100, 88, .012), seg(198, 0, .008)],
    theme: {
      light: { az: -37, el: 31, color: [1, .87, .69], power: 8.4, ambient: .6 },
      sky: { top: [.40, .52, .64], mid: [.76, .80, .81], low: [1, .97, .90], glow: [1, .93, .78], cloud: .3, heavy: .03 },
      haze: { color: [.90, .87, .80], density: .00062, glow: .4 }, exposure: .96,
      left: { kind: 'valley', shelf: 330, run: 300 }, right: { kind: 'valley', shelf: 330, run: 300 }, hills: { height: 0, from: 500, to: 1800 }, sea: true,
      ground: { base: '#8f8a80', alt: '#9d968a', green: '#6f7458', dirt: '#857a6c', rock: '#7d776c', verge: '#a5a096', shrub: '#5a5f48', shrubs: .1 },
      grass: null, plants: [], rocks: { amount: 0, size: 1, color: '#8a8070' },
      road: { tint: '#8d8172', centre: 'double', paint: '#dba92c', edge: '#e6e1d6', cracks: .35, kerb: true, rails: true },
      street: { half: 8.8, free: 6.45, lanes: [1.75, 4.95], park: 7.72, walk: 3.8, cross: 7 },
      birds: ['pigeon', 'gull'], vehicles: ['taxi', 'sedan', 'coupe', 'taxi', 'estate', 'van', 'pickup', 'hatch', 'sedan', 'suv'], paints: ['#d8d0bc', '#7d241e', '#2f8a86', '#23262b', '#a9adb0', '#d9cf9a', '#24406a', '#c4502e', '#5a6a48', '#6d4a34', '#e6e3dc', '#3d4a55'],
      guard: {},
    },
  },
  alps: {
    id: 'alps', name: 'Edelpass', place: 'Switzerland', blurb: 'Hairpins under white peaks', level: 3, heading: 0, endHeight: 90, seed: 97,
    race: [seg(60, -29, .375), seg(60, 29, .274), seg(80, 96, .212), seg(55, 26, .38), seg(55, -26, .297), seg(82, -104, .212), seg(65, 31, .38), seg(65, -31, .297), seg(80, -70, .235), seg(45, -22, .375), seg(45, 22, .274), seg(84, 100, .212), seg(60, -29, .38), seg(60, 29, .297), seg(76, 40, .259), seg(84, -98, .212), seg(35, 20, .369), seg(70, -39, .38), seg(35, 20, .297), seg(80, 50, .235), seg(37, -21, .341), seg(76, 42, .38), seg(37, -21, .274)],
    runout: [seg(120, 10, .166), seg(120, -29, .166), seg(70, 21, .207), seg(70, -21, .207)],
    theme: {
      light: { az: -56, el: 38, color: [1, .95, .86], power: 6.4, ambient: .66 },
      sky: { top: [.012, .10, .42], mid: [.06, .30, .76], low: [.48, .69, .88], glow: [1, .94, .82], cloud: .34, heavy: .1 },
      haze: { color: [.42, .60, .86], density: .00010, glow: .2 }, exposure: .94,
      left: { kind: 'valley', drop: 110, run: 230 }, right: { kind: 'bank', amp: [6, 34] }, hills: { height: 170, from: 200, to: 1500 },
      canopy: 0.35, ground: { base: '#54722c', alt: '#76903c', green: '#3c6022', dirt: '#6d5a40', rock: '#77736c', verge: '#8f8a72', shrub: '#152c12', shrubs: .9 },
      grass: { amount: 1.15, height: .5, a: '#74a038', b: '#a6bc50', c: '#4a7a28', bare: .06 },
      plants: [{ kind: 'pine', every: 7, side: 0, near: 9, far: 50, size: [.8, 1.8], tint: ['#26481f', '#3f6228'] }, { kind: 'bush', every: 9, side: 0, near: 3, far: 34, size: [.4, 1.0], tint: ['#4a7028', '#74943a'] }],
      forest: { kind: 'pine', amount: 2.6, tint: ['#20401a', '#365824'], side: 0, near: 45 },
      rocks: { amount: .8, size: 1, color: '#a09c94' },
      road: { tint: '#929294', centre: 'dash', paint: '#f0eee8', edge: '#f0eee8', cracks: .1 },
      birds: ['eagle', 'pigeon'], vehicles: ['estate', 'van', 'sedan', 'bus', 'suv', 'hatch'], paints: ['#a81f1f', '#e2e0d8', '#2c3a4c', '#5a6a72', '#e0b21e', '#33403a'],
      town: { style: 'chalet', rows: [{ d: 22, spread: 14, every: 170, floors: [2, 3], side: 1, chance: .8 }, { d: 70, spread: 90, every: 90, floors: [2, 3], side: -1, chance: .7 }] },
      guard: { left: 'stones' }, extras: ['peaks'],
    },
  },
  santorini: {
    id: 'santorini', name: 'White Cliffs', place: 'Santorini, Greece', blurb: 'White village over the blue', level: 2, heading: 0, endHeight: 14, seed: 101,
    race: [seg(47, 22, .344), seg(48, -22, .251), seg(90, -54, .235), seg(40, -20, .375), seg(40, 20, .274), seg(80, 80, .235), seg(55, 26, .375), seg(55, -26, .274), seg(76, -74, .235), seg(35, -17, .344), seg(35, 17, .251), seg(110, 52, .259), seg(90, -60, .235), seg(35, 20, .341), seg(70, -39, .38), seg(35, 20, .274), seg(80, 70, .235), seg(100, -36, .259), seg(42, -23, .341), seg(86, 47, .38), seg(42, -23, .274)],
    runout: [seg(115, 16, .166), seg(115, -16, .166), seg(75, 21, .248), seg(75, -21, .248)],
    theme: {
      light: { az: -52, el: 40, color: [1, .94, .84], power: 6, ambient: .78 },
      sky: { top: [.03, .20, .58], mid: [.16, .46, .84], low: [.70, .82, .92], glow: [1, .92, .78], cloud: .14, heavy: .05 },
      haze: { color: [.48, .62, .86], density: .00016, glow: .25 }, exposure: .90,
      left: { kind: 'sea', shelf: 1 }, right: { kind: 'bank', shelf: 2, amp: [10, 30] }, hills: { height: 260, from: 140, to: 1100 }, sea: true,
      crags: { side: -1, size: 1.5, bare: .7, colors: ['#4a2f22', '#8a6248', '#bd9468'] },
      ground: { base: '#94764e', alt: '#b09468', green: '#7a7438', dirt: '#744f3a', rock: '#6f4c38', verge: '#a8946e', shrub: '#3e441e', shrubs: .6 },
      grass: { amount: .55, height: .5, a: '#b09a54', b: '#cdb872', c: '#7e8038', bare: .3 },
      plants: [{ kind: 'cypress', every: 44, side: 1, near: 8, far: 34, size: [.8, 1.2], tint: ['#2f4a22', '#45602c'] }, { kind: 'bush', every: 16, side: 1, near: 3, far: 14, size: [.6, 1.1], tint: ['#a8326e', '#c4487e'] }, { kind: 'bush', every: 5, side: 0, near: 2.8, far: 40, size: [.5, 1.1], tint: ['#6c7a34', '#9a964a'] }],
      rocks: { amount: .8, size: 1, color: '#9a7658' },
      road: { tint: '#8a898c', centre: 'double', paint: '#e2a02a', edge: '#efece4', cracks: .1 },
      birds: ['gull', 'dove'], vehicles: ['hatch', 'kei', 'pickup', 'van', 'bus', 'suv'], paints: ['#e4e0d6', '#2f6f9f', '#c9c2b2', '#b5452c', '#4a5560', '#8fb0b8'],
      town: { style: 'cyclades', rows: [{ d: 6, spread: 1.5, every: 9.5, floors: [1, 2], side: 1, chance: .92 }, { d: 12, spread: 3, every: 8, floors: [1, 3], side: 1, chance: .95 }, { d: 18, spread: 3, every: 8, floors: [1, 3], side: 1, chance: .95 }, { d: 25, spread: 4, every: 8, floors: [1, 3], side: 1, chance: .92 }, { d: 33, spread: 5, every: 8, floors: [1, 3], side: 1, chance: .9 }, { d: 43, spread: 9, every: 8, floors: [1, 2], side: 1, chance: .9 }, { d: 56, spread: 14, every: 8, floors: [1, 2], side: 1, chance: .8 }] },
      guard: { left: 'rubble', right: 'rubble' }, extras: ['windmill', 'village'],
    },
  },
  iceland: {
    id: 'iceland', name: 'Aurora Pass', place: 'Iceland', blurb: 'Waterfalls off black cliffs', level: 2, heading: 0, endHeight: 40, seed: 113,
    race: [seg(60, -29, .344), seg(60, 29, .251), seg(110, 56, .235), seg(50, 23, .375), seg(50, -23, .274), seg(100, -70, .235), seg(35, 20, .341), seg(70, -39, .38), seg(35, 20, .274), seg(86, 64, .235), seg(45, 22, .344), seg(45, -22, .251), seg(120, -57, .259), seg(80, -40, .235), seg(37, 21, .369), seg(76, -42, .38), seg(37, 21, .297), seg(90, 72, .235), seg(42, -23, .341), seg(86, 47, .38), seg(42, -23, .274)],
    runout: [seg(120, 16, .166), seg(120, -16, .166), seg(70, 21, .207), seg(70, -21, .207)],
    theme: {
      light: { az: -66, el: 36, color: [1, .95, .88], power: 5.2, ambient: .86 },
      sky: { top: [.05, .17, .42], mid: [.22, .42, .68], low: [.70, .78, .85], glow: [1, .94, .84], cloud: .74, heavy: .42 },
      haze: { color: [.52, .62, .74], density: .00020, glow: .2 }, exposure: .96,
      left: { kind: 'valley', run: 150 }, right: { kind: 'cliff', amp: [34, 78] }, hills: { height: 330, from: 200, to: 1500 }, sea: true, plain: { level: 7, left: 260, ahead: 420 },
      crags: { side: 1, size: 2.0, bare: .9, colors: ['#14120f', '#2f2a25', '#5a5146'] },
      ground: { base: '#4c4c22', alt: '#6e682e', green: '#3c4a1c', dirt: '#3a3024', rock: '#2a2622', verge: '#5a5240', shrub: '#23240f', shrubs: .7 },
      grass: { amount: 1, height: .42, a: '#7e7a32', b: '#a8964a', c: '#4c5a22', bare: .2 },
      plants: [{ kind: 'bush', every: 4.5, side: 0, near: 2.7, far: 30, size: [.3, .7], tint: ['#6a6c24', '#b0942c'] }],
      rocks: { amount: 1.4, size: 1, color: '#4a443c' },
      road: { tint: '#6c6c70', centre: 'single', paint: '#eeeeea', edge: '#eeeeea', cracks: .1 },
      birds: ['goose', 'gull'], vehicles: ['suv', 'estate', 'van', 'sedan', 'pickup', 'hatch'], paints: ['#a83a2a', '#d8dcde', '#2c3a4c', '#5a6a72', '#c79a2a', '#33403a'],
      town: { style: 'nordic', rows: [{ d: 17, spread: 10, every: 240, floors: [1, 2], side: 1, chance: .7 }] },
      guard: { left: 'basalt', right: 'basalt' }, extras: ['waterfall', 'fjord'],
    },
  },
  morocco: {
    id: 'morocco', name: 'Atlas Road', place: 'Morocco', blurb: 'Mud-brick towns in the mountains', level: 2, heading: 0, endHeight: 70, seed: 127,
    race: [seg(55, -26, .344), seg(55, 26, .251), seg(96, 72, .235), seg(40, 20, .375), seg(40, -20, .274), seg(90, -84, .235), seg(65, 40, .375), seg(65, -22, .274), seg(80, -62, .235), seg(60, -29, .375), seg(60, 29, .274), seg(90, 88, .235), seg(35, 17, .375), seg(35, -17, .274), seg(92, -76, .235), seg(37, 21, .369), seg(76, -42, .38), seg(37, 21, .297), seg(88, 54, .235), seg(42, -23, .341), seg(86, 47, .38), seg(42, -23, .274)],
    runout: [seg(120, 27, .166), seg(120, -11, .166), seg(70, 21, .207), seg(70, -21, .207)],
    theme: {
      light: { az: -60, el: 38, color: [1, .88, .70], power: 6.4, ambient: .66 },
      sky: { top: [.03, .17, .50], mid: [.16, .42, .78], low: [.70, .77, .84], glow: [1, .86, .64], cloud: .46, heavy: .15 },
      haze: { color: [.56, .56, .70], density: .00017, glow: .3 }, exposure: .95,
      left: { kind: 'valley', drop: 54, run: 200 }, right: { kind: 'bank', amp: [3, 15] }, hills: { height: 820, from: 260, to: 1500 },
      mounds: [{ s: 380, d: 165, h: 66, r: 135, kind: 'dome' }, { s: 900, d: 170, h: 70, r: 140, kind: 'dome' }, { s: 1400, d: 160, h: 60, r: 130, kind: 'dome' }],
      crags: { side: 1, size: 1.2, bare: .5, colors: ['#5a3420', '#a06a42', '#d0a070'] },
      ground: { base: '#a07650', alt: '#bd9468', green: '#7a7238', dirt: '#8a5a38', rock: '#8c5e44', verge: '#b08c62', shrub: '#4c4e22', shrubs: .5 },
      grass: { amount: .4, height: .5, a: '#a89a54', b: '#c8b072', c: '#767c36', bare: .45 },
      plants: [{ kind: 'palm', every: 13, side: 0, near: 4.5, far: 26, size: [.55, .95], tint: ['#4f7a2c', '#86a040'] }, { kind: 'bush', every: 3.4, side: 0, near: 2.8, far: 34, size: [.6, 1.4], tint: ['#5c6e2c', '#94944a'] }],
      rocks: { amount: .8, size: .9, color: '#b8845a' },
      road: { tint: '#8c8a8c', centre: 'single', paint: '#efece2', edge: '#efece2', cracks: .2 },
      birds: ['stork', 'pigeon'], vehicles: ['van', 'suv', 'taxi', 'pickup', 'sedan', 'hatch'], paints: ['#d8c9a8', '#2f6f73', '#b5452c', '#e2ddd0', '#c79a2a', '#4a5560'],
      guard: { left: 'sandstone', right: 'sandstone' }, extras: ['kasbah'],
    },
  },
  cabot: {
    id: 'cabot', name: 'Maple Shore', place: 'Nova Scotia, Canada', blurb: 'Lighthouse road by the ocean', level: 1, heading: 0, endHeight: 10, seed: 139,
    race: [seg(55, 26, .344), seg(55, -26, .251), seg(130, -60, .259), seg(45, -22, .375), seg(45, 22, .274), seg(110, 62, .235), seg(60, 29, .375), seg(60, -29, .274), seg(100, -58, .235), seg(45, -12, .375), seg(45, 25, .274), seg(90, 60, .235), seg(37, -21, .341), seg(76, 42, .38), seg(37, -21, .274), seg(110, -65, .235), seg(110, 44, .259), seg(47, -26, .341), seg(96, 52, .38), seg(47, -26, .274)],
    runout: [seg(115, 16, .166), seg(115, -16, .166), seg(75, 21, .29), seg(75, -21, .29)],
    theme: {
      light: { az: -50, el: 40, color: [1, .94, .84], power: 6, ambient: .68 },
      sky: { top: [.03, .19, .56], mid: [.14, .44, .84], low: [.60, .77, .90], glow: [1, .92, .78], cloud: .20, heavy: .05 },
      haze: { color: [.46, .62, .84], density: .00018, glow: .2 }, exposure: .94,
      left: { kind: 'sea', shelf: 1 }, right: { kind: 'wall', amp: [5, 20] }, hills: { height: 300, from: 90, to: 1100 }, sea: true,
      mounds: [{ s: 360, d: 34, h: 9, r: 36, kind: 'dome' }, { s: 1100, d: 34, h: 9, r: 36, kind: 'dome' }],
      crags: { side: 0, size: 1.5, bare: .55, colors: ['#54463a', '#a88d74', '#dcc0a2'] },
      canopy: 0.9, ground: { base: '#4e6a2a', alt: '#718a3a', green: '#345a1e', dirt: '#6a5236', rock: '#8a7564', verge: '#8e8468', shrub: '#16300f', shrubs: 1 },
      grass: { amount: .9, height: .6, a: '#6d9038', b: '#98a84a', c: '#426c24', bare: .1 },
      plants: [
        { kind: 'pine', every: 4, side: 0, near: 5, far: 44, size: [.7, 1.7], tint: ['#26481f', '#45682a'] }, { kind: 'broad', every: 20, side: 0, near: 6, far: 36, size: [.7, 1.2], tint: ['#42702a', '#6a9036'] },
        { kind: 'bush', every: 2.6, side: 0, near: 2.8, far: 20, size: [.6, 1.6], tint: ['#3f7024', '#749a38'] }],
      forest: { kind: 'pine', amount: 3, tint: ['#20441a', '#3c6026'], side: 1, near: 20 },
      rocks: { amount: 1.2, size: 1, color: '#b09a84' },
      road: { tint: '#868488', centre: 'double', paint: '#e2a02a', edge: '#efece4', cracks: .1 },
      birds: ['gull', 'goose'], vehicles: ['pickup', 'estate', 'suv', 'hatch', 'sedan', 'van'], paints: ['#6d5a48', '#a02a22', '#3d5a63', '#d8d2c4', '#2c3034', '#7b7f45', '#8f9aa0', '#1f3a5a'],
      guard: { left: 'rail', right: 'lowwall' }, extras: ['lighthouse', 'headland'],
    },
  },
};
export const COURSE_LIST = Object.values(COURSES);
export const isCourse = (x: unknown): x is CourseId => typeof x === 'string' && Object.prototype.hasOwnProperty.call(COURSES, x);
