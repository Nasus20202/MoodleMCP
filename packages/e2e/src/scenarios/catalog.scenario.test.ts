import { McpClient } from '@mcp-commons/e2e';
import { beforeAll, describe, expect, it } from 'vitest';

import { expectedResponse } from './golden.ts';
import { json, text } from './helpers.ts';
import { useScenario } from './world.ts';

// What a model learns first: the site, the courses and the outline of a course. Each answer is compared with the file
// in expected/catalog; the tests here are for what the files cannot say (who sees what).
describe('site, courses and outline', () => {
  const s = useScenario();
  const expectResponse = expectedResponse(s.seed);
  const { courses, cmids } = s.seed;
  let alice: McpClient;
  let bob: McpClient;

  beforeAll(async () => {
    alice = McpClient.bearer(s.worker, await s.tokenFor('alice'));
    bob = McpClient.bearer(s.worker, await s.tokenFor('bob'));
  });

  it('get_site_info describes the site and the signed-in user', async () => {
    expectResponse('catalog/get_site_info', await json(alice, 'get_site_info'));
  });

  it('list_courses has each enrolled course with its names and summary', async () => {
    const result = await json<{ courses: { id: number }[] }>(alice, 'list_courses');
    expectResponse('catalog/list_courses', {
      ...result,
      courses: [...result.courses].sort((a, b) => a.id - b.id),
    });
  });

  it('search_courses finds by name or short name, with the teacher, and says when nothing matches', async () => {
    expectResponse(
      'catalog/search_courses.name',
      await json(alice, 'search_courses', { query: 'Algorithms' }),
    );
    expectResponse(
      'catalog/search_courses.shortname',
      await json(alice, 'search_courses', { query: 'DB102' }),
    );
    expectResponse(
      'catalog/search_courses.none',
      await json(alice, 'search_courses', { query: 'no-such-course-xyz' }),
    );
  });

  it('get_course_contents lists every activity of Algorithms, in its section, with the ids the other tools take', async () => {
    expectResponse(
      'catalog/get_course_contents.alg',
      await text(alice, 'get_course_contents', { course_id: courses.alg }),
    );
  });

  it('get_course_contents lists the Databases activities, and the same ones to whoever asks', async () => {
    const outline = await text(alice, 'get_course_contents', { course_id: courses.db });
    expectResponse('catalog/get_course_contents.db', outline);
    expect(await text(bob, 'get_course_contents', { course_id: courses.db })).toBe(outline);
    expect(outline).not.toMatch(/Problem set|Sorting quiz|Announcements/);
  });

  it('get_course_module names the activity behind a cmid', async () => {
    expectResponse(
      'catalog/get_course_module.assign',
      await json(alice, 'get_course_module', { cmid: cmids.assign }),
    );
    expectResponse(
      'catalog/get_course_module.quiz',
      await json(alice, 'get_course_module', { cmid: cmids.quiz }),
    );
  });
});
