import { McpClient } from '@mcp-commons/e2e';
import { beforeAll, describe, expect, it } from 'vitest';

import { findInOutline, text } from './helpers.ts';
import { useScenario } from './world.ts';

// A student asks her assistant about the week. Each step uses ids found by the step before, as a model does,
// against the real Moodle in the container: its field names, HTML, error codes and permission checks.
describe('a student catches up on the week', () => {
  const s = useScenario();
  let alice: McpClient;
  let outline: string;
  let algId: number;

  beforeAll(async () => {
    alice = McpClient.bearer(s.worker, await s.tokenFor('alice'));
    const { courses } = JSON.parse(await text(alice, 'list_courses')) as {
      courses: { id: number; shortname: string }[];
    };
    algId = courses.find((c) => c.shortname === 'ALG101')?.id ?? 0;
    outline = await text(alice, 'get_course_contents', { course_id: algId });
  });

  it('knows who she is and which courses she takes', async () => {
    const info = JSON.parse(await text(alice, 'get_site_info')) as Record<string, unknown>;
    expect(info).toMatchObject({
      username: 'alice',
      fullname: 'Alice Anderson',
      userid: s.seed.users.alice.id,
    });

    const { courses } = JSON.parse(await text(alice, 'list_courses')) as {
      courses: { shortname: string }[];
    };
    expect(courses.map((c) => c.shortname).sort()).toEqual(['ALG101', 'DB102']);
    // The course she was not enrolled in does not exist for her.
    expect(courses.map((c) => c.shortname)).not.toContain('STAFF');
  });

  it('finds a course by name and sees who teaches it', async () => {
    const found = JSON.parse(await text(alice, 'search_courses', { query: 'Algo' })) as {
      courses: { id: number; contacts: { fullname: string }[] }[];
    };
    expect(found.courses.map((c) => c.id)).toEqual([algId]);
    expect(found.courses[0]?.contacts.map((c) => c.fullname)).toEqual(['Tina Teacher']);
  });

  it('reads the course outline and the page it points to', async () => {
    expect(outline).toContain('## 1.');
    const page = findInOutline(outline, 'page', 'Welcome to Algorithms');
    const reply = await text(alice, 'get_page', { cmid: page.cmid });
    expect(reply).toContain('Lectures are on **Monday**');
    expect(reply).toContain('| Week | Topic |');
  });

  it('reads a file linked from the outline', async () => {
    const syllabus = findInOutline(outline, 'resource', 'Syllabus');
    const url = syllabus.files.find((f) => f.includes('syllabus.txt'));
    expect(url).toBeDefined();
    const reply = await text(alice, 'read_file', { file_url: url });
    expect(reply).toContain('Final exam: pass mark 50 percent.');
  });

  it('works out what is due and how it went', async () => {
    const assign = findInOutline(outline, 'assign', 'Problem set 1');
    const { courses } = JSON.parse(await text(alice, 'list_assignments', { course_id: algId })) as {
      courses: { assignments: { id: number; name: string; cmid: number; duedate: string }[] }[];
    };
    const problemSet = courses[0]?.assignments.find((a) => a.cmid === assign.cmid);
    expect(problemSet).toMatchObject({ name: 'Problem set 1', id: assign.instance });
    expect(Date.parse(problemSet?.duedate ?? '')).toBeGreaterThan(Date.now());

    const status = JSON.parse(await text(alice, 'get_submission_status', { assign_id: assign.instance })) as {
      lastattempt: { submission: { status: string; plugins: { editorfields?: { text: string }[] }[] } };
      feedback: { gradefordisplay: string };
    };
    expect(status.lastattempt.submission.status).toBe('submitted');
    expect(JSON.stringify(status.lastattempt.submission.plugins)).toContain('quicksort, mergesort');
    expect(status.feedback.gradefordisplay).toContain('85.00');

    const grades = JSON.parse(await text(alice, 'get_grades', { course_id: algId })) as {
      usergrades: { gradeitems: { itemname?: string; graderaw?: number; feedback?: string }[] }[];
    };
    expect(grades.usergrades[0]?.gradeitems).toContainEqual(
      expect.objectContaining({ itemname: 'Problem set 1', graderaw: 85, feedback: 'Good work, Alice.' }),
    );
  });

  it('sees the deadline and the guest lecture in the calendar', async () => {
    const upcoming = JSON.parse(await text(alice, 'get_upcoming_events')) as { events: { name: string }[] };
    expect(upcoming.events.map((e) => e.name).sort()).toEqual([
      'Algorithms guest lecture',
      'Problem set 1 is due',
      'Problem set 2 is due',
    ]);

    const course = JSON.parse(await text(alice, 'get_course_events', { course_id: algId })) as {
      events: { name: string; modulename?: string }[];
    };
    expect(course.events).toContainEqual(
      expect.objectContaining({ name: 'Problem set 2 is due', modulename: 'assign' }),
    );
  });

  it('reviews a finished quiz attempt', async () => {
    const { quizzes } = JSON.parse(await text(alice, 'list_quizzes', { course_id: algId })) as {
      quizzes: { id: number; name: string }[];
    };
    const quiz = quizzes.find((q) => q.name === 'Sorting quiz');
    expect(quiz).toBeDefined();

    const { attempts } = JSON.parse(await text(alice, 'get_quiz_attempts', { quiz_id: quiz?.id })) as {
      attempts: { id: number; state: string; userid: number }[];
    };
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ state: 'finished', userid: s.seed.users.alice.id });

    const review = await text(alice, 'get_quiz_attempt_review', { attempt_id: attempts[0]?.id });
    expect(review).toContain('Is mergesort stable?');
    expect(review).toContain('Mark 1.00 out of 1.00');
  });

  it('follows a forum thread to the reply she wrote', async () => {
    const { forums } = JSON.parse(await text(alice, 'list_forums', { course_id: algId })) as {
      forums: { id: number; name: string }[];
    };
    const announcements = forums.find((f) => f.name === 'Announcements');
    const { discussions } = JSON.parse(
      await text(alice, 'list_forum_discussions', { forum_id: announcements?.id }),
    ) as { discussions: { id: number; name: string; numreplies: number }[] };
    expect(discussions).toEqual([expect.objectContaining({ name: 'Exam date', numreplies: 1 })]);

    const { posts } = JSON.parse(
      await text(alice, 'get_forum_posts', { discussion_id: discussions[0]?.id }),
    ) as {
      posts: { message: string; author: { fullname: string } }[];
    };
    expect(posts.map((p) => p.author.fullname)).toEqual(['Tina Teacher', 'Alice Anderson']);
    expect(posts[0]?.message).toContain('first Friday');
  });

  it('looks things up in the glossary and the class wiki', async () => {
    const { glossaries } = JSON.parse(
      await text(alice, 'list_activities', { course_id: algId, type: 'glossary' }),
    ) as {
      glossaries: { id: number }[];
    };
    const entries = JSON.parse(
      await text(alice, 'get_glossary_entries', { glossary_id: glossaries[0]?.id }),
    ) as {
      entries: { concept: string; definition: string }[];
    };
    expect(entries.entries).toEqual([expect.objectContaining({ concept: 'Stable sort' })]);

    const { wikis } = JSON.parse(await text(alice, 'list_wikis', { course_id: algId })) as {
      wikis: { id: number }[];
    };
    const pages = JSON.parse(await text(alice, 'get_wiki_pages', { wiki_id: wikis[0]?.id })) as {
      pages: { title: string }[];
    };
    expect(pages.pages.map((p) => p.title)).toEqual(['Class notes']);
  });

  it('reads her messages without marking them as read', async () => {
    const unread = async () => {
      const list = JSON.parse(await text(alice, 'list_conversations')) as {
        conversations: { id: number; type: string; unread_count: number }[];
      };
      return list.conversations.find((c) => c.type === 'individual');
    };
    const before = await unread();
    expect(before?.unread_count).toBe(2);

    const { messages } = JSON.parse(
      await text(alice, 'get_conversation_messages', { conversation_id: before?.id }),
    ) as {
      messages: { useridfrom: number; text: string }[];
    };
    // Newest first, as the tool documents.
    expect(messages.map((m) => m.useridfrom)).toEqual([
      s.seed.users.bob.id,
      s.seed.users.alice.id,
      s.seed.users.bob.id,
    ]);
    expect(messages[0]?.text).toContain('see you on Monday');
    expect(messages[2]?.text).toContain('Did you finish problem set 1?');

    expect((await unread())?.unread_count).toBe(2);
  });
});
