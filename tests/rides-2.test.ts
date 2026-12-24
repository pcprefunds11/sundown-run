import { describe, it } from 'vitest';
import { COURSE_LIST } from '../src/core/courses';
import { races } from './rides';

describe('races, maps 5 to 8', () => {
  it.each(COURSE_LIST.slice(4, 8).map((c) => c.id))('%s has computer riders that finish, in order of skill', (id) => races(id), 60000);
});
