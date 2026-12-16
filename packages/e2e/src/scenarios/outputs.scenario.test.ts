/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- tool results are probed as untyped JSON, which is the point of these checks */
import { beforeAll, describe, expect, it } from 'vitest';

import { McpClient } from '../mcp.ts';
import { SCENARIO_SITE } from '../moodle/docker.ts';
import { DAY, json, text, utc } from './helpers.ts';
import { useScenario } from './world.ts';

// Checks what each tool returns against what the seed put into Moodle: the right records, the right values, nothing
// of someone else's, and nothing a model cannot use. Expectations are written from the seed, not copied from output.
describe('tool outputs match the seeded data', () => {
  const s = useScenario();
  let alice: McpClient;
  let bob: McpClient;
  const { courses, cmids, instances, users } = s.seed;
  /** Moodle stamps rows as it creates them, a few minutes after the seed's clock was read. */
  const nearSeed = (unix: number) => Math.abs(unix - s.seed.now) < 900;

  beforeAll(async () => {
    alice = McpClient.bearer(s.worker, await s.tokenFor('alice'));
    bob = McpClient.bearer(s.worker, await s.tokenFor('bob'));
  });

  describe('site and courses', () => {
    it('get_site_info describes the site and the signed-in user', async () => {
      expect(await json(alice, 'get_site_info')).toMatchObject({
        siteurl: SCENARIO_SITE,
        username: 'alice',
        firstname: 'Alice',
        lastname: 'Anderson',
        fullname: 'Alice Anderson',
        userid: users.alice.id,
        lang: 'en',
        release: expect.stringMatching(/^5\.3\./) as unknown,
      });
    });

    it('list_courses has each enrolled course with its names and summary', async () => {
      const list = await json<{ id: number }[]>(alice, 'list_courses');
      expect([...list].sort((a, b) => a.id - b.id)).toMatchObject([
        {
          id: courses.alg,
          shortname: 'ALG101',
          fullname: 'Algorithms',
          summary: 'Sorting, graphs and complexity.',
          hidden: false,
        },
        {
          id: courses.db,
          shortname: 'DB102',
          fullname: 'Databases',
          summary: 'Relational modelling and SQL.',
          hidden: false,
        },
      ]);
    });

    it('search_courses finds by name or short name, with the teacher, and says when nothing matches', async () => {
      const byName = await json<{ total: number; courses: unknown[] }>(alice, 'search_courses', {
        query: 'Algorithms',
      });
      expect(byName.total).toBe(1);
      expect(byName.courses).toMatchObject([
        {
          id: courses.alg,
          fullname: 'Algorithms',
          shortname: 'ALG101',
          contacts: [{ id: users.tina.id, fullname: 'Tina Teacher' }],
        },
      ]);
      expect(
        await json<{ courses: { id: number }[] }>(alice, 'search_courses', { query: 'DB102' }),
      ).toMatchObject({
        courses: [{ id: courses.db }],
      });
      expect(await json(alice, 'search_courses', { query: 'no-such-course-xyz' })).toMatchObject({
        total: 0,
        courses: [],
      });
    });
  });

  describe('course outline', () => {
    /** File URLs carry the context id, which the seed does not know. */
    const withoutContextIds = (outline: string) =>
      outline.replace(/pluginfile\.php\/\d+\//g, 'pluginfile.php/CTX/');
    const HEADER =
      "An activity's `cmid` is for get_page and get_course_module; its `instance` is the id the tool for its type takes; a file URL goes to read_file.";

    it('lists every activity of Algorithms, in its section, with the ids the other tools take', async () => {
      const outline = withoutContextIds(await text(alice, 'get_course_contents', { course_id: courses.alg }));
      const file = (name: string, size: string, dir: string, extra = '') =>
        `  - file ${name} (${size}): ${SCENARIO_SITE}/webservice/pluginfile.php/CTX/${dir}/${extra}${name}?forcedownload=1`;
      expect(outline.trim()).toBe(
        [
          '# Course outline: 6 sections, 14 activities',
          HEADER,
          '',
          '## 0. General',
          '',
          '## 1. New section',
          `- page **Welcome to Algorithms** (cmid ${cmids.page}, instance ${instances.page})`,
          file('index.html', '0 B', 'mod_page/content'),
          `- resource **Syllabus** (cmid ${cmids.resource}, instance ${instances.resource})`,
          file('resource1.txt', '32 B', 'mod_resource/content', '0/'),
          file('syllabus.txt', '43 B', 'mod_resource/content', '0/'),
          file('exam-schedule.pdf', '635 B', 'mod_resource/content', '0/'),
          file('reading-list.docx', '974 B', 'mod_resource/content', '0/'),
          file('lecture-1.pptx', '2 KB', 'mod_resource/content', '0/'),
          file('red.png', '98 B', 'mod_resource/content', '0/'),
          `- label (cmid ${cmids.label}): Read chapter 1 before Monday.`,
          `- url **Visualgo** (cmid ${cmids.url}, instance ${instances.url})`,
          '  - link: https://visualgo.net/en',
          `- forum **Announcements** (cmid ${cmids.forum}, instance ${instances.forum})`,
          '',
          '## 2. New section',
          `- assign **Problem set 1** (cmid ${cmids.assign}, instance ${instances.assign}) — Due: ${utc(s.seed.now + 7 * DAY)}`,
          `- assign **Problem set 2** (cmid ${cmids.assign2}, instance ${instances.assign2}) — Due: ${utc(s.seed.now + 14 * DAY)}`,
          `- quiz **Sorting quiz** (cmid ${cmids.quiz}, instance ${instances.quiz})`,
          '',
          '## 3. New section',
          `- glossary **Terms** (cmid ${cmids.glossary}, instance ${instances.glossary})`,
          `- choice **Preferred exam slot** (cmid ${cmids.choice}, instance ${instances.choice})`,
          `- lesson **Recursion lesson** (cmid ${cmids.lesson}, instance ${instances.lesson})`,
          `- feedback **Course feedback** (cmid ${cmids.feedback}, instance ${instances.feedback})`,
          `- page **Course reader** (cmid ${cmids.longPage}, instance ${instances.longPage})`,
          file('index.html', '0 B', 'mod_page/content'),
          `- wiki **Class notes** (cmid ${cmids.wiki}, instance ${instances.wiki})`,
          '',
          '## 4. New section',
          '',
          '## 5. New section',
        ].join('\n'),
      );
    });

    it('lists only the Databases activities for Databases, whoever asks', async () => {
      for (const client of [alice, bob]) {
        const outline = await text(client, 'get_course_contents', { course_id: courses.db });
        expect(outline).toContain('# Course outline: 6 sections, 2 activities');
        expect(outline).toContain(
          `- page **Databases handbook** (cmid ${cmids.dbPage}, instance ${instances.dbPage})`,
        );
        expect(outline).toContain(
          `- forum **Database questions** (cmid ${cmids.dbForum}, instance ${instances.dbForum})`,
        );
        expect(outline).not.toMatch(/Problem set|Sorting quiz|Announcements/);
      }
    });

    it('get_course_module names the activity behind a cmid', async () => {
      expect(await json(alice, 'get_course_module', { cmid: cmids.assign })).toMatchObject({
        cm: {
          id: cmids.assign,
          course: courses.alg,
          name: 'Problem set 1',
          modname: 'assign',
          instance: instances.assign,
          sectionnum: 2,
        },
      });
      expect(await json(alice, 'get_course_module', { cmid: cmids.quiz })).toMatchObject({
        cm: { id: cmids.quiz, name: 'Sorting quiz', modname: 'quiz', instance: instances.quiz },
      });
    });
  });

  describe('pages and files', () => {
    const PAGE_TEXT =
      '## Course rules\n\nLectures are on **Monday**. Bring a laptop.\n\n| Week | Topic |\n| --- | --- |\n| 1 | Sorting |';

    it('get_page returns the page record and its content as Markdown', async () => {
      const result = await alice.call('get_page', { cmid: cmids.page });
      const [record, content] = (result.content ?? []).map(
        (c) => JSON.parse(c.text ?? '{}') as Record<string, unknown>,
      );
      expect(record).toMatchObject({
        page: { cmid: cmids.page, id: instances.page, name: 'Welcome to Algorithms' },
      });
      expect(content).toMatchObject({
        filename: 'Welcome to Algorithms.html',
        mime_type: 'text/html',
        readable: true,
        format: 'html',
        mode: 'extract',
        offset: 0,
        next_offset: null,
        text: PAGE_TEXT,
        total_chars: PAGE_TEXT.length,
      });
    });

    it('reading a long page in chunks gives back the whole text, with no gap and no overlap', async () => {
      const whole = Array.from(
        { length: 60 },
        (_, i) => `Line ${String(i + 1).padStart(3, '0')}: the quick brown fox jumps over the lazy dog.`,
      ).join('\n\n');
      let offset = 0;
      let joined = '';
      let chunks = 0;
      for (let guard = 0; guard < 20; guard++) {
        const result = await alice.call('get_page', { cmid: cmids.longPage, offset, max_chars: 1000 });
        const chunk = JSON.parse(result.content[1]?.text ?? '{}') as {
          text: string;
          offset: number;
          total_chars: number;
          next_offset: number | null;
        };
        expect(chunk.offset).toBe(offset);
        expect(chunk.total_chars).toBe(whole.length);
        expect(chunk.text.length).toBeLessThanOrEqual(1000);
        joined += chunk.text;
        chunks++;
        if (chunk.next_offset === null) break;
        expect(chunk.next_offset).toBe(offset + chunk.text.length);
        offset = chunk.next_offset;
      }
      expect(chunks).toBeGreaterThan(1);
      expect(joined).toBe(whole);
    });

    it('read_file returns a text file with its name, type, size and exact content', async () => {
      const outline = await text(alice, 'get_course_contents', { course_id: courses.alg });
      const url = /(https:\S+syllabus\.txt\S*)/.exec(outline)?.[1];
      expect(await json(alice, 'read_file', { file_url: url })).toEqual({
        filename: 'syllabus.txt',
        mime_type: 'text/plain',
        size_bytes: 43,
        readable: true,
        format: 'txt',
        mode: 'extract',
        total_chars: 43,
        offset: 0,
        next_offset: null,
        text: 'Syllabus\nFinal exam: pass mark 50 percent.\n',
      });
    });
  });

  describe('files served by Moodle', () => {
    /** The `fileurl` of a file of the syllabus resource, as the outline lists it. */
    const fileUrl = async (name: string) => {
      const outline = await text(alice, 'get_course_contents', { course_id: courses.alg });
      const url = new RegExp(`(https:\\S+/${name.replace('.', '\\.')}\\S*)`).exec(outline)?.[1];
      expect(url, `${name} is in the outline`).toBeDefined();
      return url;
    };

    it('read_file extracts the text of a PDF', async () => {
      const result = await json<Record<string, any>>(alice, 'read_file', {
        file_url: await fileUrl('exam-schedule.pdf'),
      });
      expect(result).toMatchObject({
        filename: 'exam-schedule.pdf',
        mime_type: 'application/pdf',
        readable: true,
        format: 'pdf',
        mode: 'extract',
        next_offset: null,
      });
      expect(result.text).toContain('Exam schedule');
      expect(result.text).toContain('Algorithms: Monday 9:00, room 12');
    });

    it('read_file turns a Word document into Markdown, with the heading and the bold text', async () => {
      const result = await json<Record<string, any>>(alice, 'read_file', {
        file_url: await fileUrl('reading-list.docx'),
      });
      expect(result).toMatchObject({ filename: 'reading-list.docx', format: 'docx', readable: true });
      expect(result.text).toBe('# Reading list\n\nRead **Introduction to Algorithms** chapters 1 & 2.');
    });

    it('read_file gives the text of each slide of a PowerPoint file', async () => {
      const result = await json<Record<string, any>>(alice, 'read_file', {
        file_url: await fileUrl('lecture-1.pptx'),
      });
      expect(result).toMatchObject({ filename: 'lecture-1.pptx', format: 'pptx', readable: true });
      expect(result.text).toContain('Sorting algorithms');
      expect(result.text).toContain('Quicksort and mergesort');
    });

    it('read_file returns a picture as an image block with the right type', async () => {
      const result = await alice.call('read_file', { file_url: await fileUrl('red.png') });
      expect(result.isError).not.toBe(true);
      const image = result.content.find((c: { type: string }) => c.type === 'image');
      expect(image).toMatchObject({ type: 'image', mimeType: 'image/png' });
      // The PNG signature, base64-encoded: a real picture from Moodle, not a placeholder.
      expect(image?.data?.slice(0, 8)).toBe('iVBORw0K');
    });
  });

  describe('assignments, grades and the calendar', () => {
    it('list_assignments gives the assignment with its due date and maximum grade', async () => {
      const { courses: found } = await json<{ courses: { id: number; assignments: unknown[] }[] }>(
        alice,
        'list_assignments',
        {
          course_id: courses.alg,
        },
      );
      expect(found).toHaveLength(1);
      expect(found[0]?.id).toBe(courses.alg);
      const assignments = [...(found[0]?.assignments ?? [])] as { id: number }[];
      expect(assignments.sort((a, b) => a.id - b.id)).toMatchObject([
        {
          id: instances.assign,
          cmid: cmids.assign,
          course: courses.alg,
          name: 'Problem set 1',
          intro: 'Solve the five sorting exercises.',
          duedate: s.seed.now + 7 * DAY,
          grade: 100,
        },
        {
          id: instances.assign2,
          cmid: cmids.assign2,
          name: 'Problem set 2',
          intro: 'Implement heapsort.',
          duedate: s.seed.now + 14 * DAY,
          grade: 100,
        },
      ]);
    });

    it('get_submission_status shows what Alice handed in, that it is graded, and by whom', async () => {
      const status = await json<Record<string, any>>(alice, 'get_submission_status', {
        assign_id: instances.assign,
      });
      expect(status.lastattempt).toMatchObject({
        submission: { userid: users.alice.id, status: 'submitted', attemptnumber: 0 },
        graded: true,
        gradingstatus: 'graded',
        cansubmit: false,
      });
      expect(JSON.stringify(status.lastattempt.submission.plugins)).toContain(
        'My answers: quicksort, mergesort.',
      );
      expect(status.feedback.grade).toMatchObject({ grade: '85.00000', grader: users.tina.id });
      expect(status.feedback.gradefordisplay).toBe('85.00 / 100.00');
      expect(JSON.stringify(status.feedback.plugins)).toContain('Good work, Alice.');
    });

    it('get_submission_status says that nothing has been handed in for the open assignment', async () => {
      const status = await json<Record<string, any>>(alice, 'get_submission_status', {
        assign_id: instances.assign2,
      });
      expect(status.lastattempt).toMatchObject({
        canedit: true,
        graded: false,
        gradingstatus: 'notgraded',
      });
      expect(status.lastattempt.submission?.status ?? 'new').toBe('new');
      expect(JSON.stringify(status)).not.toContain('Good work');
    });

    it('get_grades has each graded item with its grade, range and feedback, and the course total', async () => {
      const { usergrades } = await json<{
        usergrades: { userid: number; courseid: number; gradeitems: Record<string, unknown>[] }[];
      }>(alice, 'get_grades', { course_id: courses.alg });
      expect(usergrades).toHaveLength(1);
      expect(usergrades[0]).toMatchObject({ userid: users.alice.id, courseid: courses.alg });
      const items = usergrades[0]?.gradeitems ?? [];
      expect(items.find((i) => i.itemname === 'Problem set 1')).toMatchObject({
        itemmodule: 'assign',
        iteminstance: instances.assign,
        cmid: cmids.assign,
        graderaw: 85,
        gradeformatted: '85.00',
        grademin: 0,
        grademax: 100,
        rangeformatted: '0–100',
        percentageformatted: '85.00 %',
        feedback: 'Good work, Alice.',
      });
      expect(items.find((i) => i.itemname === 'Problem set 2')).toMatchObject({
        cmid: cmids.assign2,
        gradeformatted: '-',
        grademax: 100,
      });
      expect(items.find((i) => i.itemname === 'Problem set 2')).not.toHaveProperty('graderaw');
      expect(items.find((i) => i.itemname === 'Sorting quiz')).toMatchObject({
        itemmodule: 'quiz',
        cmid: cmids.quiz,
        graderaw: 10,
        grademax: 10,
        percentageformatted: '100.00 %',
      });
      expect(items.find((i) => i.itemtype === 'course')).toMatchObject({
        graderaw: 95,
        gradeformatted: '95.00',
        grademax: 110,
        percentageformatted: '86.36 %',
      });
    });

    it('get_grades_overview gives the course totals, and a dash where nothing is graded', async () => {
      const { grades } = await json<{ grades: { courseid: number; grade: string }[] }>(
        alice,
        'get_grades_overview',
      );
      expect(grades.find((g) => g.courseid === courses.alg)).toMatchObject({ grade: '95.00' });
      expect(grades.find((g) => g.courseid === courses.db)).toMatchObject({ grade: '-' });
    });

    it('get_upcoming_events lists the lecture and both deadlines in time order, as plain events', async () => {
      const result = await json<Record<string, unknown> & { events: Record<string, unknown>[] }>(
        alice,
        'get_upcoming_events',
      );
      expect(result.events.map((e) => e.name)).toEqual([
        'Algorithms guest lecture',
        'Problem set 1 is due',
        'Problem set 2 is due',
      ]);
      expect(result.events[0]).toMatchObject({
        eventtype: 'course',
        timestart: s.seed.now + 3 * DAY,
        course: { id: courses.alg, shortname: 'ALG101' },
      });
      // Handed in and graded: due, but nothing left to do.
      expect(result.events[1]).toMatchObject({
        eventtype: 'due',
        modulename: 'assign',
        cmid: cmids.assign,
        timestart: s.seed.now + 7 * DAY,
        description: 'Solve the five sorting exercises.',
      });
      expect(result.events[1]).not.toHaveProperty('action');
      // Still open: it says what to do.
      expect(result.events[2]).toMatchObject({
        eventtype: 'due',
        modulename: 'assign',
        cmid: cmids.assign2,
        timestart: s.seed.now + 14 * DAY,
        description: 'Implement heapsort.',
        action: { name: 'Add submission', actionable: true },
      });
      // The page furniture of the calendar view is not for a model.
      expect(Object.keys(result).sort()).toEqual(['events']);
    });

    it('get_course_events lists only the deadline still open, and gives the course-module id as cmid', async () => {
      const { events } = await json<{ events: Record<string, unknown>[] }>(alice, 'get_course_events', {
        course_id: courses.alg,
      });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        name: 'Problem set 2 is due',
        modulename: 'assign',
        cmid: cmids.assign2,
        timestart: s.seed.now + 14 * DAY,
        action: { name: 'Add submission', actionable: true },
      });
      // Moodle's `instance` here is the course-module id; the tool names it for what it is.
      expect(events[0]).not.toHaveProperty('instance');
    });
  });

  describe('quiz', () => {
    it('list_quizzes, get_quiz_attempts and get_quiz_attempt_review agree with each other and the seed', async () => {
      const { quizzes } = await json<{ quizzes: Record<string, unknown>[] }>(alice, 'list_quizzes', {
        course_id: courses.alg,
      });
      expect(quizzes).toMatchObject([
        {
          id: instances.quiz,
          coursemodule: cmids.quiz,
          name: 'Sorting quiz',
          grade: 10,
          sumgrades: 1,
          hasquestions: 1,
        },
      ]);

      const { attempts } = await json<{ attempts: Record<string, unknown>[] }>(alice, 'get_quiz_attempts', {
        quiz_id: instances.quiz,
      });
      expect(attempts).toMatchObject([
        {
          id: instances.attempt,
          quiz: instances.quiz,
          userid: users.alice.id,
          attempt: 1,
          state: 'finished',
          sumgrades: 1,
        },
      ]);
      const [attempt] = attempts as { timestart: number; timefinish: number }[];
      expect(nearSeed(attempt?.timestart ?? 0)).toBe(true);
      expect(attempt?.timefinish).toBeGreaterThanOrEqual(attempt?.timestart ?? 0);

      const review = await json<{
        grade: number;
        attempt: { id: number };
        questions: { slot: number; type: string; html: string }[];
      }>(alice, 'get_quiz_attempt_review', { attempt_id: instances.attempt });
      expect(review).toMatchObject({ grade: 10, attempt: { id: instances.attempt } });
      expect(review.questions).toHaveLength(1);
      expect(review.questions[0]).toMatchObject({ slot: 1, type: 'truefalse' });
      expect(review.questions[0]?.html).toContain('Is mergesort stable?');
      expect(review.questions[0]?.html).toContain('Mark 1.00 out of 1.00');
      expect(review.questions[0]?.html).toMatch(/class="que truefalse [^"]*\bcorrect\b/);
    });
  });

  describe('forums', () => {
    it('list_forums counts the discussions of each forum', async () => {
      expect(await json(alice, 'list_forums', { course_id: courses.alg })).toMatchObject([
        {
          id: instances.forum,
          cmid: cmids.forum,
          course: courses.alg,
          name: 'Announcements',
          type: 'general',
          numdiscussions: 1,
        },
      ]);
      expect(await json(alice, 'list_forums', { course_id: courses.db })).toMatchObject([
        { id: instances.dbForum, name: 'Database questions', numdiscussions: 0 },
      ]);
    });

    it('list_forum_discussions gives the topic, its author, the opening text as Markdown and the reply count', async () => {
      const { discussions } = await json<{ discussions: Record<string, unknown>[] }>(
        alice,
        'list_forum_discussions',
        {
          forum_id: instances.forum,
        },
      );
      expect(discussions).toMatchObject([
        {
          id: instances.discussion,
          name: 'Exam date',
          subject: 'Exam date',
          userid: users.tina.id,
          userfullname: 'Tina Teacher',
          message: 'The exam is on the **first Friday** of the session.',
          numreplies: 1,
          pinned: false,
          locked: false,
        },
      ]);
    });

    it('get_forum_posts returns the opening post and the reply, linked, with who wrote each', async () => {
      const { posts } = await json<{ posts: Record<string, any>[] }>(alice, 'get_forum_posts', {
        discussion_id: instances.discussion,
      });
      expect(posts).toHaveLength(2);
      const [first, reply] = posts;
      expect(first).toMatchObject({
        subject: 'Exam date',
        discussionid: instances.discussion,
        author: { id: users.tina.id, fullname: 'Tina Teacher' },
      });
      expect(first?.message).toContain('<b>first Friday</b>');
      expect(first).not.toHaveProperty('parentid');
      expect(reply).toMatchObject({
        subject: 'Re: Exam date',
        parentid: first?.id,
        author: { id: users.alice.id, fullname: 'Alice Anderson' },
      });
      expect(reply?.message).toContain('Will it cover graphs?');
    });
  });

  describe('other activities', () => {
    it('list_activities and get_glossary_entries give the glossary and its term', async () => {
      expect(
        await json(alice, 'list_activities', { course_id: courses.alg, type: 'glossary' }),
      ).toMatchObject({
        glossaries: [{ id: instances.glossary, coursemodule: cmids.glossary, name: 'Terms' }],
      });
      const entries = await json<{ count: number; entries: Record<string, unknown>[] }>(
        alice,
        'get_glossary_entries',
        {
          glossary_id: instances.glossary,
        },
      );
      expect(entries.count).toBe(1);
      expect(entries.entries).toMatchObject([
        {
          concept: 'Stable sort',
          definition: 'A sort that keeps equal elements in their original order.',
          glossaryid: instances.glossary,
        },
      ]);
    });

    it('get_choice_results shows each option with who chose it and the share of votes', async () => {
      const result = await json<{ options: Record<string, any>[]; userresponse: unknown }>(
        alice,
        'get_choice_results',
        {
          choice_id: instances.choice,
        },
      );
      expect(result.options).toMatchObject([
        {
          text: 'Morning',
          numberofuser: 1,
          percentageamount: 100,
          userresponses: [{ userid: users.alice.id, fullname: 'Alice Anderson' }],
        },
        { text: 'Afternoon', numberofuser: 0, percentageamount: 0, userresponses: [] },
      ]);
      expect(result.userresponse).toMatchObject([{ text: 'Morning' }]);
    });

    it('list_activities gives the lesson and the feedback with their settings, and get_lesson_pages its page', async () => {
      expect(await json(alice, 'list_activities', { course_id: courses.alg, type: 'lesson' })).toMatchObject({
        lessons: [{ id: instances.lesson, coursemodule: cmids.lesson, name: 'Recursion lesson', grade: 100 }],
      });
      expect(
        await json(alice, 'list_activities', { course_id: courses.alg, type: 'feedback' }),
      ).toMatchObject({
        feedbacks: [
          {
            id: instances.feedback,
            coursemodule: cmids.feedback,
            name: 'Course feedback',
            anonymous: 1,
            publish_stats: true,
          },
        ],
      });
      expect(await json(alice, 'get_lesson_pages', { lesson_id: instances.lesson })).toMatchObject({
        pages: [{ page: { lessonid: instances.lesson, typestring: 'Content' }, jumps: [] }],
      });
    });

    it('list_activities gives the link and the label, and list_wikis and get_wiki_pages the class notes', async () => {
      expect(await json(alice, 'list_activities', { course_id: courses.alg, type: 'url' })).toMatchObject({
        urls: [{ id: instances.url, name: 'Visualgo', externalurl: 'https://visualgo.net/en' }],
      });
      expect(await json(alice, 'list_activities', { course_id: courses.alg, type: 'label' })).toMatchObject({
        labels: [{ coursemodule: cmids.label, intro: 'Read chapter 1 before Monday.' }],
      });
      expect(await json(alice, 'list_wikis', { course_id: courses.alg })).toMatchObject({
        wikis: [
          { id: instances.wiki, coursemodule: cmids.wiki, name: 'Class notes', wikimode: 'collaborative' },
        ],
      });
      expect(await json(alice, 'get_wiki_pages', { wiki_id: instances.wiki })).toMatchObject({
        pages: [{ title: 'Class notes', cachedcontent: '<p>Notes on sorting.</p>\n' }],
      });
    });

    it('get_course_completion is empty for a course that does not track completion', async () => {
      expect(await json(alice, 'get_course_completion', { course_id: courses.alg })).toEqual({
        statuses: [],
      });
    });
  });

  describe('people and messages', () => {
    it('get_course_participants lists exactly who is enrolled, with roles, and filters and pages by them', async () => {
      const all = await json<{ total: number; participants: { id: number }[] }>(
        alice,
        'get_course_participants',
        { course_id: courses.alg },
      );
      expect(all.total).toBe(2);
      expect([...all.participants].sort((a, b) => a.id - b.id)).toEqual([
        { id: users.alice.id, fullname: 'Alice Anderson', email: 'alice@example.test', roles: ['student'] },
        {
          id: users.tina.id,
          fullname: 'Tina Teacher',
          email: 'tina@example.test',
          roles: ['editingteacher'],
        },
      ]);
      expect(
        await json(alice, 'get_course_participants', { course_id: courses.alg, role: 'teachers' }),
      ).toMatchObject({
        total: 1,
        participants: [{ id: users.tina.id, roles: ['editingteacher'] }],
      });
      expect(
        await json(alice, 'get_course_participants', { course_id: courses.alg, role: 'students' }),
      ).toMatchObject({
        total: 1,
        participants: [{ id: users.alice.id, roles: ['student'] }],
      });
      const firstPage = await json<{ participants: unknown[]; next_offset: number | null }>(
        alice,
        'get_course_participants',
        {
          course_id: courses.alg,
          limit: 1,
        },
      );
      expect(firstPage.participants).toHaveLength(1);
      expect(firstPage.next_offset).toBe(1);
    });

    it('get_user_profile gives the name and email of the person asked for, and nothing else', async () => {
      expect(await json(alice, 'get_user_profile', { user_id: users.tina.id })).toEqual({
        user: { id: users.tina.id, fullname: 'Tina Teacher', email: 'tina@example.test' },
      });
    });

    it('list_conversations gives the chat with Bob, his unread messages, and the newest message', async () => {
      const { conversations } = await json<{ conversations: Record<string, any>[] }>(
        alice,
        'list_conversations',
      );
      const chat = conversations.find((c) => c.id === instances.conversation);
      expect(chat?.last_messages).toHaveLength(1);
      expect(chat?.last_messages[0].text).toBe('Same here, see you on Monday.');
      expect(chat).toMatchObject({
        type: 'individual',
        member_count: 2,
        unread_count: 2,
        members: [{ id: users.bob.id, fullname: 'Bob Brown' }],
        last_messages: [
          {
            useridfrom: users.bob.id,
            timecreated: s.seed.now - 600 + 2 * 60,
          },
        ],
      });
      expect(conversations.filter((c) => c.type === 'individual')).toHaveLength(1);
    });

    it('get_conversation_messages gives every message, newest first, with sender and time, and pages by offset', async () => {
      const page = await json<{
        members: unknown[];
        messages: Record<string, unknown>[];
        next_offset: number | null;
      }>(alice, 'get_conversation_messages', { conversation_id: instances.conversation });
      expect(page.members).toHaveLength(2);
      expect(page.next_offset).toBeNull();
      expect(page.messages.map((m) => [m.useridfrom, m.text, m.timecreated])).toEqual([
        [users.bob.id, 'Same here, see you on Monday.', s.seed.now - 600 + 120],
        [users.alice.id, 'Almost, quicksort is left.', s.seed.now - 600 + 60],
        [users.bob.id, 'Did you finish problem set 1?', s.seed.now - 600],
      ]);

      const first = await json<{ messages: { text: string }[]; next_offset: number | null }>(
        alice,
        'get_conversation_messages',
        {
          conversation_id: instances.conversation,
          limit: 2,
        },
      );
      expect(first.messages.map((m) => m.text)).toEqual([
        'Same here, see you on Monday.',
        'Almost, quicksort is left.',
      ]);
      expect(first.next_offset).toBe(2);
      const rest = await json<{ messages: { text: string }[]; next_offset: number | null }>(
        alice,
        'get_conversation_messages',
        {
          conversation_id: instances.conversation,
          limit: 2,
          offset: 2,
        },
      );
      expect(rest.messages.map((m) => m.text)).toEqual(['Did you finish problem set 1?']);
      expect(rest.next_offset).toBeNull();
    });

    it('get_notifications lists what happened to Alice, newest first, all unread, with who sent it', async () => {
      const result = await json<{ notifications: Record<string, unknown>[]; unreadcount: number }>(
        alice,
        'get_notifications',
      );
      expect(result.unreadcount).toBe(4);
      expect(result.notifications.map((n) => n.subject).sort()).toEqual([
        'Assignment submission confirmation - Problem set 1',
        'Tina Teacher has given feedback for assignment Problem set 1',
        'Welcome to Algorithms',
        'Welcome to Databases',
      ]);
      expect(result.notifications.every((n) => n.read === false)).toBe(true);
      const times = result.notifications.map((n) => n.timecreated as number);
      expect(times).toEqual([...times].sort((a, b) => b - a));
      expect(result.notifications.find((n) => n.subject === 'Welcome to Algorithms')).toMatchObject({
        useridfrom: users.tina.id,
        eventtype: 'enrolcoursewelcomemessage',
        contexturlname: 'Algorithms',
      });
      for (const n of result.notifications) expect(nearSeed(n.timecreated as number)).toBe(true);
    });
  });

  describe('what Bob sees', () => {
    it('is his own courses, his own messages and his own notifications', async () => {
      expect((await json<{ id: number }[]>(bob, 'list_courses')).map((c) => c.id)).toEqual([courses.db]);
      const { conversations } = await json<{ conversations: Record<string, any>[] }>(
        bob,
        'list_conversations',
      );
      const chat = conversations.find((c) => c.id === instances.conversation);
      // He sent two of the three messages, so only Alice's one is unread for him.
      expect(chat).toMatchObject({
        unread_count: 1,
        members: [{ id: users.alice.id, fullname: 'Alice Anderson' }],
      });
      const { notifications } = await json<{ notifications: { subject: string }[] }>(
        bob,
        'get_notifications',
      );
      expect(notifications.map((n) => n.subject)).toEqual(['Welcome to Databases']);
    });
  });
});
