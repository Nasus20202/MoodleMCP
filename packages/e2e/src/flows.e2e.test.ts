import { McpClient, textOf } from '@mcp-commons/e2e';
import { describe, expect, it } from 'vitest';

import type { COURSES, DISCUSSIONS, POSTS, SUBMISSION } from './mock/data.ts';
import { ALICE, BOB, COURSE_ALG, COURSE_DB, IDS } from './mock/data.ts';
import { useWorld } from './world.ts';

const SITE_INFO = 'core_webservice_get_site_info';

// What a model does with the tools together, whose data it sees, and how failures reach it.
describe('a model using the tools', () => {
  const world = useWorld();
  const alice = () => McpClient.bearer(world.worker, ALICE.token);
  const bob = () => McpClient.bearer(world.worker, BOB.token);

  describe('a model working through a course', () => {
    it('follows ids from one tool to the next, down to the text of a file', async () => {
      const client = alice();
      const { courses } = await client.json<{ courses: typeof COURSES }>('list_courses');
      const course = courses.find((c) => c.shortname === 'ALG');
      expect(course).toBeDefined();

      // The outline is Markdown: ids and file URLs are read from its lines, as a model reads them.
      const outline = textOf(await client.call('get_course_contents', { course_id: course?.id }));
      const assign = /assign \*\*Homework 1\*\* \(cmid \d+, instance (\d+)\)/.exec(outline);
      const submission = await client.json<typeof SUBMISSION>('get_submission_status', {
        assign_id: Number(assign?.[1]),
      });
      expect(submission.feedback.gradefordisplay).toBe('8.50 / 10');

      const fileUrl = /resource \*\*Lecture notes\*\*[^\n]*\n(?: {2}>[^\n]*\n)? {2}- file [^:]*: (\S+)/.exec(
        outline,
      )?.[1];
      const file = await client.json<{ text: string }>('read_file', { file_url: fileUrl });
      expect(file.text).toContain('Big-O notes');
    });

    it('resolves a pasted Moodle link: the cmid in the URL leads to the instance id', async () => {
      const client = alice();
      const { cm } = await client.json<{ cm: { modname: string; instance: number } }>('get_course_module', {
        cmid: IDS.cmidAssign,
      });
      expect(cm.modname).toBe('assign');
      const status = await client.json<typeof SUBMISSION>('get_submission_status', {
        assign_id: cm.instance,
      });
      expect(status.lastattempt.submission.status).toBe('submitted');
    });

    it('lets a model reach discussions through the forum list', async () => {
      const client = alice();
      const { forums } = await client.json<{ forums: { id: number; type: string }[] }>('list_forums', {
        course_id: COURSE_ALG,
      });
      const news = forums.find((f) => f.type === 'news');
      const discussions = await client.json<typeof DISCUSSIONS>('list_forum_discussions', {
        forum_id: news?.id,
      });
      const posts = await client.json<typeof POSTS>('get_forum_posts', {
        discussion_id: discussions.discussions[0]?.discussion,
      });
      expect(posts.posts.map((p) => p.subject)).toEqual(['Exam date', 'Re: Exam date']);
    });
  });

  describe('data of different users', () => {
    it('shows each user only their own courses', async () => {
      const [a, b] = await Promise.all([
        alice().json<{ courses: { id: number }[] }>('list_courses'),
        bob().json<{ courses: { id: number }[] }>('list_courses'),
      ]);
      expect(a.courses.map((c) => c.id)).toEqual([COURSE_ALG, COURSE_DB]);
      expect(b.courses.map((c) => c.id)).toEqual([COURSE_DB]);
    });

    it('uses the right token for each of many concurrent requests', async () => {
      const calls = Array.from({ length: 12 }, (_, i) =>
        (i % 2 === 0 ? alice() : bob()).json<{ userid: number }>('get_site_info'),
      );
      const users = (await Promise.all(calls)).map((r) => r.userid);
      expect(users).toEqual(Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? ALICE.id : BOB.id)));
    });

    it('lets Moodle refuse a course the user is not enrolled in, and tells the model why', async () => {
      const result = await bob().call('get_course_contents', { course_id: COURSE_ALG });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('not enrolled');
    });
  });

  describe('failures', () => {
    it('reports a Moodle exception as a tool error carrying its error code', async () => {
      const result = await alice().call('get_submission_status', { assign_id: 999 });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('invalidrecord');
    });

    it('reports a revoked token as an invalid token', async () => {
      world.moodle.revoke(ALICE.token);
      const result = await alice().call('list_courses');
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('invalidtoken');
    });

    it('reports an unknown token the same way', async () => {
      const result = await McpClient.bearer(world.worker, 'not-a-real-token').call('get_site_info');
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('invalidtoken');
    });

    it('reports an unreachable Moodle without leaking internals', async () => {
      world.moodle.down = true;
      const result = await alice().call('get_site_info');
      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe('Moodle returned HTTP 503');
    });

    it('reports a non-JSON answer from Moodle (maintenance page, wrong URL)', async () => {
      world.moodle.override(SITE_INFO, () => new Response('<html>Maintenance</html>', { status: 200 }));
      const result = await alice().call('get_site_info');
      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe('Moodle returned a non-JSON response');
    });

    it('rejects an unknown tool', async () => {
      const { body } = await alice().rpc('tools/call', {
        name: 'delete_course',
        arguments: { course_id: 1 },
      });
      expect(body.error ?? (body.result as { isError?: boolean }).isError).toBeTruthy();
      expect(world.moodle.requests).toHaveLength(0);
    });
  });
});
