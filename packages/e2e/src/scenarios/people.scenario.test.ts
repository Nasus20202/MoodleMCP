import { McpClient } from '@mcp-commons/e2e';
import { beforeAll, describe, expect, it } from 'vitest';

import { expectedResponse } from './golden.ts';
import { json } from './helpers.ts';
import { useScenario } from './world.ts';

// Who is in a course and what they wrote to Alice. Expected answers are in expected/people.
describe('people, messages and notifications', () => {
  const s = useScenario();
  const expectResponse = expectedResponse(s.seed);
  const { courses, instances, users } = s.seed;
  let alice: McpClient;
  let bob: McpClient;

  beforeAll(async () => {
    alice = McpClient.bearer(s.worker, await s.tokenFor('alice'));
    bob = McpClient.bearer(s.worker, await s.tokenFor('bob'));
  });

  it('get_course_participants lists exactly who is enrolled, with roles', async () => {
    const all = await json<{ participants: { id: number }[] }>(alice, 'get_course_participants', {
      course_id: courses.alg,
    });
    expectResponse('people/get_course_participants', {
      ...all,
      participants: [...all.participants].sort((a, b) => a.id - b.id),
    });
  });

  it('get_course_participants filters by role and pages', async () => {
    expectResponse(
      'people/get_course_participants.teachers',
      await json(alice, 'get_course_participants', { course_id: courses.alg, role: 'teachers' }),
    );
    expectResponse(
      'people/get_course_participants.students',
      await json(alice, 'get_course_participants', { course_id: courses.alg, role: 'students' }),
    );
    const firstPage = await json<{ participants: unknown[]; next_offset: number | null }>(
      alice,
      'get_course_participants',
      { course_id: courses.alg, limit: 1 },
    );
    expect(firstPage.participants).toHaveLength(1);
    expect(firstPage.next_offset).toBe(1);
  });

  it('get_user_profile gives the name and email of the person asked for, and nothing else', async () => {
    expectResponse(
      'people/get_user_profile',
      await json(alice, 'get_user_profile', { user_id: users.tina.id }),
    );
  });

  it('list_conversations gives the chat with Bob, his unread messages, and the newest message', async () => {
    const { conversations } = await json<{ conversations: { type: string }[] }>(alice, 'list_conversations');
    expectResponse('people/list_conversations', { conversations });
    expect(conversations.filter((c) => c.type === 'individual')).toHaveLength(1);
  });

  it('get_conversation_messages gives every message, newest first, and pages by offset', async () => {
    const id = instances.conversation;
    expectResponse(
      'people/get_conversation_messages',
      await json(alice, 'get_conversation_messages', { conversation_id: id }),
    );
    const first = await json<{ messages: { text: string }[]; next_offset: number | null }>(
      alice,
      'get_conversation_messages',
      { conversation_id: id, limit: 2 },
    );
    expect(first.messages).toHaveLength(2);
    expect(first.next_offset).toBe(2);
    const rest = await json<{ messages: { text: string }[]; next_offset: number | null }>(
      alice,
      'get_conversation_messages',
      { conversation_id: id, limit: 2, offset: 2 },
    );
    expect(rest.messages.map((m) => m.text)).toEqual(['Did you finish problem set 1?']);
    expect(rest.next_offset).toBeNull();
  });

  it('get_notifications lists what happened to Alice, newest first, all unread, with who sent it', async () => {
    const result = await json<{ notifications: { timecreated: number; read: boolean }[] }>(
      alice,
      'get_notifications',
    );
    expectResponse('people/get_notifications', result);
    const times = result.notifications.map((n) => n.timecreated);
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it('shows Bob his own courses, messages and notifications', async () => {
    expectResponse('people/bob.list_courses', await json(bob, 'list_courses'));
    expectResponse('people/bob.list_conversations', await json(bob, 'list_conversations'));
    expectResponse('people/bob.get_notifications', await json(bob, 'get_notifications'));
  });
});
