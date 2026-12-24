import { describe, it } from 'vitest';
import { COURSE_LIST } from '../src/core/courses';
import { races } from './rides';

describe('races, maps 9 to 12', () => {
  it.each(COURSE_LIST.slice(8, 12).map((c) => c.id))('%s has computer riders that finish, in order of skill', (id) => races(id), 60000);
});
