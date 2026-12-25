/** What riders call out to each other. Short enough to read at 60 mph. */
const LINES = {
  /** somebody ran into them */
  bumped: ['Easy, tiger!', 'Bit close, no?', 'That was my elbow!', 'This lane is taken!', 'Brakes, anyone?', 'Hands off my board!', 'I just washed this shirt!'],
  /** they ran into somebody */
  sorry: ['Oops, my bad!', 'Sorry, coming through!', 'Didn’t see you!', 'Love tap!', 'Wobbly road, sorry!'],
  /** side by side */
  rub: ['Two’s a crowd!', 'Pick a side!', 'Room for one more?', 'Steady… steady…', 'Mind the elbows!'],
  /** somebody ran into them and fell, they did not */
  spared: ['You okay back there?', 'Watch the road, friend!', 'That looked painful!', 'Brakes, next time!', 'Need a hand?'],
  /** on the ground */
  down: ['Ouch! My pride!', 'Insurance, anyone?', 'Who parked you there?!', 'My fault… all mine.', 'Is my board okay?'],
  /** no touch, but only just */
  close: ['Phew, that was tight!', 'I felt that breeze!', 'Too close for me!', 'Nice line!', 'My heart just stopped!'],
};
export type Mood = keyof typeof LINES;
export const allLines = Object.values(LINES).flat();

/** Picks a line and does not repeat itself until every line of that kind was used. */
export class Chatter {
  private bag: Partial<Record<Mood, string[]>> = {};
  constructor(private rand: () => number = Math.random) {}
  say(mood: Mood) { let b = this.bag[mood]; if (!b?.length) b = this.bag[mood] = [...LINES[mood]]; return b.splice(Math.floor(this.rand() * b.length), 1)[0]; }
}
