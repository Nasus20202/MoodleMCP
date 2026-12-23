import { McpClient, textOf } from '@mcp-commons/e2e';
import { describe, expect, it } from 'vitest';

import { text } from './helpers.ts';
import { useScenario } from './world.ts';

// What Moodle itself refuses, seen through the tools: the Worker adds no permissions of its own, so these check
// that the real error codes reach the caller and that nothing else leaks along the way.
describe('access follows the Moodle account', () => {
  const s = useScenario();
  const clientFor = async (user: 'alice' | 'bob' | 'tina') =>
    McpClient.bearer(s.worker, await s.tokenFor(user));

  it('shows each student only the courses they are enrolled in', async () => {
    const bob = await clientFor('bob');
    const { courses } = JSON.parse(await text(bob, 'list_courses')) as {
      courses: { shortname: string }[];
    };
    expect(courses.map((c) => c.shortname)).toEqual(['DB102']);
  });

  it('refuses a course the user is not enrolled in, with the code Moodle gives', async () => {
    const bob = await clientFor('bob');
    const alice = await clientFor('alice');
    for (const [client, course] of [
      [bob, s.seed.courses.alg],
      [alice, s.seed.courses.private],
    ] as const) {
      const result = await client.call('get_course_contents', { course_id: course });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('errorcoursecontextnotvalid');
    }
  });

  it('does not reveal grades, submissions or participants of a course to someone outside it', async () => {
    const bob = await clientFor('bob');
    const course = s.seed.courses.alg;
    for (const [tool, args] of [
      ['get_grades', { course_id: course }],
      ['list_assignments', { course_id: course }],
      ['get_course_participants', { course_id: course }],
      ['get_course_events', { course_id: course }],
      ['list_forums', { course_id: course }],
    ] as const) {
      const result = await bob.call(tool, args);
      const body = textOf(result);
      expect(body, tool).not.toMatch(/Alice|quicksort|Problem set|Good work/);
    }
  });

  it('lists a classmate in a shared course and not in one they have not joined', async () => {
    const alice = await clientFor('alice');
    const names = async (course: number) =>
      (
        JSON.parse(await text(alice, 'get_course_participants', { course_id: course })) as {
          participants: { fullname: string }[];
        }
      ).participants.map((p) => p.fullname);
    expect(await names(s.seed.courses.db)).toContain('Bob Brown');
    expect(await names(s.seed.courses.alg)).not.toContain('Bob Brown');
  });

  it('gives only the documented fields of a person', async () => {
    const alice = await clientFor('alice');
    const profile = JSON.parse(await text(alice, 'get_user_profile', { user_id: s.seed.users.bob.id })) as {
      user: Record<string, unknown>;
    };
    expect(Object.keys(profile.user).sort()).toEqual(['email', 'fullname', 'id']);
    const participants = JSON.parse(
      await text(alice, 'get_course_participants', { course_id: s.seed.courses.db }),
    ) as {
      participants: Record<string, unknown>[];
    };
    for (const person of participants.participants) {
      expect(Object.keys(person).sort()).toEqual(['email', 'fullname', 'id', 'roles']);
    }
  });

  it('names the roles people hold in a course', async () => {
    const alice = await clientFor('alice');
    const { participants } = JSON.parse(
      await text(alice, 'get_course_participants', { course_id: s.seed.courses.db }),
    ) as { participants: { fullname: string; roles: string[] }[] };
    const rolesOf = (name: string) => participants.find((p) => p.fullname === name)?.roles;
    expect(rolesOf('Bob Brown')).toEqual(['student']);
    expect(rolesOf('Tina Teacher')).toEqual(['editingteacher']);
  });

  it('keeps one person from reading a conversation they are not part of', async () => {
    const alice = await clientFor('alice');
    const bob = await clientFor('bob');
    const tina = await clientFor('tina');
    const list = JSON.parse(await text(alice, 'list_conversations')) as {
      conversations: { id: number; type: string }[];
    };
    const chat = list.conversations.find((c) => c.type === 'individual');

    expect(textOf(await alice.call('get_conversation_messages', { conversation_id: chat?.id }))).toContain(
      'quicksort',
    );
    expect(textOf(await bob.call('get_conversation_messages', { conversation_id: chat?.id }))).toContain(
      'quicksort',
    );

    const outsider = await tina.call('get_conversation_messages', { conversation_id: chat?.id });
    expect(outsider.isError).toBe(true);
    expect(textOf(outsider)).not.toContain('quicksort');
  });

  it('turns away a token Moodle does not know, without echoing it', async () => {
    const stranger = McpClient.bearer(s.worker, 'not-a-real-token-0123456789abcdef');
    const result = await stranger.call('list_courses');
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('invalidtoken');
    expect(textOf(result)).not.toContain('not-a-real-token');
    expect(await s.worker.rawLogs()).not.toContain('not-a-real-token');
  });

  it('never writes a token into the Worker log', async () => {
    const alice = await clientFor('alice');
    const token = await s.tokenFor('alice');
    await text(alice, 'get_site_info');
    expect(await s.worker.rawLogs()).not.toContain(token);
  });
});
