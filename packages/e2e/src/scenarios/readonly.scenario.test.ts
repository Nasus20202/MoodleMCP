import { describe, expect, it } from 'vitest';

import { McpClient, textOf } from '../mcp.ts';
import { findInOutline, text } from './helpers.ts';
import { useScenario } from './world.ts';

/** Row count of every table, as `name=count` lines. */
const ROW_COUNTS = `
  select table_name || '=' || (xpath('/row/c/text()',
    query_to_xml(format('select count(*) as c from %I', table_name), false, true, '')))[1]::text
  from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE'
  order by 1`;

describe('every tool leaves Moodle as it found it', () => {
  const s = useScenario();

  const counts = async (): Promise<Map<string, number>> => {
    const rows = (await s.sql(ROW_COUNTS)).split('\n');
    return new Map(rows.map((row) => [row.split('=')[0] ?? '', Number(row.split('=')[1])]));
  };

  /** One call per tool, the ids taken from earlier answers like a model would. */
  async function callEveryTool(alice: McpClient): Promise<string[]> {
    const { courses, users } = s.seed;
    const outline = await text(alice, 'get_course_contents', { course_id: courses.alg });
    const syllabus = findInOutline(outline, 'resource', 'Syllabus');
    const page = findInOutline(outline, 'page', 'Welcome to Algorithms');
    const conversations = JSON.parse(await text(alice, 'list_conversations')) as {
      conversations: { id: number; type: string }[];
    };
    const chat = conversations.conversations.find((c) => c.type === 'individual');

    const c = courses.alg;
    // Moodle shows a student the analysis only after she has answered the feedback: a refusal is the right answer.
    const REFUSED: Record<string, RegExp> = { get_feedback_analysis: /nopermission/ };
    const calls: [string, Record<string, unknown>][] = [
      ['get_site_info', {}],
      ['list_courses', {}],
      ['search_courses', { query: 'Algo' }],
      ['get_course_contents', { course_id: c }],
      ['get_course_module', { cmid: page.cmid }],
      ['read_file', { file_url: syllabus.files[0] }],
      ['list_activities', { course_id: c, type: 'glossary' }],
      ['get_page', { cmid: page.cmid }],
      ['get_glossary_entries', { glossary_id: 1 }],
      ['get_lesson_pages', { lesson_id: 1 }],
      ['get_choice_results', { choice_id: 1 }],
      ['get_feedback_analysis', { feedback_id: 1 }],
      ['list_wikis', { course_id: c }],
      ['get_wiki_pages', { wiki_id: 1 }],
      ['list_assignments', { course_id: c }],
      ['get_submission_status', { assign_id: 1 }],
      ['list_quizzes', { course_id: c }],
      ['get_quiz_attempts', { quiz_id: 1 }],
      ['get_quiz_attempt_review', { attempt_id: 1 }],
      ['get_upcoming_events', {}],
      ['get_course_events', { course_id: c }],
      ['get_course_completion', { course_id: c }],
      ['get_grades', { course_id: c }],
      ['get_grades_overview', {}],
      ['list_forums', { course_id: c }],
      ['list_forum_discussions', { forum_id: 1 }],
      ['get_forum_posts', { discussion_id: 1 }],
      ['get_course_participants', { course_id: c }],
      ['get_user_profile', { user_id: users.bob.id }],
      ['list_conversations', {}],
      ['get_conversation_messages', { conversation_id: chat?.id }],
      ['get_notifications', {}],
    ];
    const listed = (await alice.listTools()).map((t) => t.name);
    expect(calls.map(([name]) => name).sort(), 'a new tool needs a row here').toEqual(listed.sort());
    for (const [name, args] of calls) {
      const result = await alice.call(name, args);
      const refusal = REFUSED[name];
      if (refusal) expect(textOf(result)).toMatch(refusal);
      else expect(result.isError, `${name}: ${textOf(result).slice(0, 300)}`).not.toBe(true);
    }
    return calls.map(([name]) => name);
  }

  it('changes no rows, marks nothing read and records no views', async () => {
    const alice = McpClient.bearer(s.worker, await s.tokenFor('alice'));
    // Signing in and the first calls create what Moodle makes on first use; measure from there.
    await callEveryTool(alice);
    const before = await counts();
    const unread = () => s.sql(`select count(*) from mdl_notifications where timeread is null`);
    const lastLog = () => s.sql(`select coalesce(max(id), 0) from mdl_logstore_standard_log`);
    const [unreadBefore, logBefore] = [await unread(), await lastLog()];

    await callEveryTool(alice);

    const after = await counts();
    const changed = [...after].filter(([table, n]) => before.get(table) !== n).map(([table]) => table);
    // Moodle logs each web service call. Its own mod_assign_get_submission_status also logs that the
    // student looked at graded feedback; that is a log line, not a change to what the student has read.
    expect(changed).toEqual(['mdl_logstore_standard_log']);
    expect(
      await s.sql(
        `select distinct eventname from mdl_logstore_standard_log where id > ${logBefore} order by 1`,
      ),
    ).toBe(
      String.raw`\core\event\webservice_function_called` +
        '\n' +
        String.raw`\mod_assign\event\feedback_viewed`,
    );
    expect(await unread()).toBe(unreadBefore);
    // Nothing is marked as viewed except that one feedback log line per call.
    expect(
      await s.sql(
        `select count(*) from mdl_logstore_standard_log where action = 'viewed' and id > ${logBefore} and eventname <> '\\mod_assign\\event\\feedback_viewed'`,
      ),
    ).toBe('0');
  });

  it('only ever calls web service functions the Worker allows', async () => {
    const alice = McpClient.bearer(s.worker, await s.tokenFor('alice'));
    s.network.reset();
    await callEveryTool(alice);
    const functions = new Set(s.network.functions);
    expect(functions.size).toBeGreaterThan(20);
    // Moodle names its reads get_* or search_*; anything else (mark_*, view_*, send_*, create_*...) would be a write.
    for (const fn of functions) expect(fn).toMatch(/_(get|search)_/);
    expect(s.network.stray).toEqual([]);
  });
});
