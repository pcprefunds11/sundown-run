export interface Segment {
  /** metres */ len: number;
  /** total degrees turned over the segment, positive = right */ turn: number;
  /** downhill slope, 0.1 = 10% */ grade: number;
}
export type CourseId = 'coast' | 'canyon';
export interface Course {
  id: CourseId;
  name: string;
  blurb: string;
  heading: number;
  endHeight: number;
  seed: number;
  race: Segment[];
  runout: Segment[];
}

const seg = (len: number, turn: number, grade: number): Segment => ({ len, turn, grade });

export const COURSES: Record<CourseId, Course> = {
  coast: {
    id: 'coast', name: 'The coast', blurb: 'Fast sweepers above the sea',
    heading: 0, endHeight: 9, seed: 11,
    race: [
      seg(90, 0, 0.11), seg(130, 48, 0.11), seg(50, 0, 0.1), seg(120, -62, 0.1),
      seg(100, 0, 0.12), seg(74, 68, 0.1), seg(80, -12, 0.12), seg(88, -78, 0.09),
      seg(85, 0, 0.12), seg(78, 66, 0.1), seg(145, 0, 0.12), seg(120, -40, 0.09), seg(170, 10, 0.11),
    ],
    runout: [seg(230, 6, 0.09), seg(150, 0, 0.17)],
  },
  canyon: {
    id: 'canyon', name: 'The canyon', blurb: 'Tight, steep and rocky',
    heading: 2.35, endHeight: 60, seed: 29,
    race: [
      seg(100, 0, 0.12), seg(100, -50, 0.11), seg(70, 0, 0.12), seg(90, 78, 0.1),
      seg(60, 0, 0.12), seg(85, -80, 0.1), seg(120, 10, 0.13), seg(75, 70, 0.1),
      seg(75, -66, 0.1), seg(140, 0, 0.13), seg(105, 88, 0.09), seg(60, 0, 0.12),
      seg(110, -84, 0.1), seg(110, 30, 0.12), seg(180, 0, 0.12),
    ],
    runout: [seg(240, -20, 0.08), seg(140, 0, 0.1)],
  },
};
