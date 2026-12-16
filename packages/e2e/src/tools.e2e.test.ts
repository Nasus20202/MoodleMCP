import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { expectMatchesFile } from './expected.ts';
import { McpClient, textOf } from './mcp.ts';
import { ALICE, COURSE_ALG, COURSE_DATA, IDS } from './mock/data.ts';
import { useWorld } from './world.ts';

const EXPECTED = join(import.meta.dirname, 'expected');
const SITE_INFO = 'core_webservice_get_site_info';
const alg = COURSE_DATA[COURSE_ALG];
if (!alg) throw new Error('fixture for the Algorithms course is missing');

interface ToolCase {
  tool: string;
  args: Record<string, unknown>;
  /** The Moodle function behind the tool. */
  fn: string;
  /** Tools that act on "the signed-in user" first look up their id. */
  looksUpUser?: true;
}

// One row per tool that relays a Moodle function; `read_file` has its own file. What the model receives is the file
// expected/tools/<tool>.json: the mock's fixtures as the Worker is meant to tidy them.
const CASES: ToolCase[] = [
  {
    tool: 'get_site_info',
    args: {},
    fn: SITE_INFO,
  },
  {
    tool: 'list_courses',
    args: {},
    fn: 'core_enrol_get_users_courses',
    looksUpUser: true,
  },
  {
    tool: 'search_courses',
    args: { query: 'DATABASES' },
    fn: 'core_course_search_courses',
  },
  {
    tool: 'get_course_module',
    args: { cmid: IDS.cmidAssign },
    fn: 'core_course_get_course_module',
  },
  {
    tool: 'list_activities',
    args: { course_id: COURSE_ALG, type: 'resource' },
    fn: 'mod_resource_get_resources_by_courses',
  },
  {
    tool: 'list_wikis',
    args: { course_id: COURSE_ALG },
    fn: 'mod_wiki_get_wikis_by_courses',
  },
  {
    tool: 'get_wiki_pages',
    args: { wiki_id: IDS.wiki },
    fn: 'mod_wiki_get_subwiki_pages',
  },
  {
    tool: 'get_glossary_entries',
    args: { glossary_id: IDS.glossary },
    fn: 'mod_glossary_get_entries_by_letter',
  },
  {
    tool: 'get_lesson_pages',
    args: { lesson_id: IDS.lesson },
    fn: 'mod_lesson_get_pages',
  },
  {
    tool: 'get_choice_results',
    args: { choice_id: IDS.choice },
    fn: 'mod_choice_get_choice_results',
  },
  {
    tool: 'get_feedback_analysis',
    args: { feedback_id: IDS.feedback },
    fn: 'mod_feedback_get_analysis',
  },
  {
    tool: 'list_assignments',
    args: { course_id: COURSE_ALG },
    fn: 'mod_assign_get_assignments',
  },
  {
    tool: 'get_submission_status',
    args: { assign_id: IDS.assign },
    fn: 'mod_assign_get_submission_status',
  },
  {
    tool: 'list_quizzes',
    args: { course_id: COURSE_ALG },
    fn: 'mod_quiz_get_quizzes_by_courses',
  },
  {
    tool: 'get_quiz_attempts',
    args: { quiz_id: IDS.quiz },
    fn: 'mod_quiz_get_user_attempts',
    looksUpUser: true,
  },
  {
    tool: 'get_quiz_attempt_review',
    args: { attempt_id: IDS.attempt },
    fn: 'mod_quiz_get_attempt_review',
  },
  {
    tool: 'get_upcoming_events',
    args: {},
    fn: 'core_calendar_get_calendar_upcoming_view',
  },
  {
    tool: 'get_course_events',
    args: { course_id: COURSE_ALG },
    fn: 'core_calendar_get_action_events_by_course',
  },
  {
    tool: 'get_course_completion',
    args: { course_id: COURSE_ALG },
    fn: 'core_completion_get_activities_completion_status',
    looksUpUser: true,
  },
  {
    tool: 'get_grades',
    args: { course_id: COURSE_ALG },
    fn: 'gradereport_user_get_grade_items',
    looksUpUser: true,
  },
  {
    tool: 'get_grades_overview',
    args: {},
    fn: 'gradereport_overview_get_course_grades',
    looksUpUser: true,
  },
  {
    tool: 'list_forums',
    args: { course_id: COURSE_ALG },
    fn: 'mod_forum_get_forums_by_courses',
  },
  {
    tool: 'list_forum_discussions',
    args: { forum_id: IDS.forum },
    fn: 'mod_forum_get_forum_discussions',
  },
  {
    tool: 'get_forum_posts',
    args: { discussion_id: IDS.discussion },
    fn: 'mod_forum_get_discussion_posts',
  },
  {
    tool: 'get_notifications',
    args: {},
    fn: 'message_popup_get_popup_notifications',
    looksUpUser: true,
  },
];

/** The tests are only as good as their coverage: every tool the server exposes needs a row above. */
const TOOLS_COVERED_ELSEWHERE = [
  'read_file',
  'get_course_contents',
  'get_page',
  'get_course_participants',
  'get_user_profile',
  'list_conversations',
  'get_conversation_messages',
];

describe('MCP tools against a mock Moodle', () => {
  const world = useWorld();
  const alice = () => McpClient.bearer(world.worker, ALICE.token);

  describe('protocol', () => {
    it('completes the MCP initialize handshake and describes the server', async () => {
      const { status, body } = await alice().rpc<{
        serverInfo: { name: string };
        capabilities: { tools?: unknown };
        instructions?: string;
      }>('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'e2e', version: '0' },
      });
      expect(status).toBe(200);
      const result = body.result;
      expect(result?.capabilities.tools).toBeDefined();
      expect(result?.instructions).toContain('Read-only');
      expect(result?.instructions).toContain('generative AI');
      expect(result?.instructions).toContain('solve tasks');
      expect(world.moodle.requests).toHaveLength(0);
    });

    it('lists exactly the tools covered here, all marked read-only', async () => {
      const tools = await alice().listTools();
      expect(tools.map((t) => t.name).sort()).toEqual(
        [...CASES.map((c) => c.tool), ...TOOLS_COVERED_ELSEWHERE].sort(),
      );
      for (const tool of tools) {
        expect(tool.description?.length, tool.name).toBeGreaterThan(40);
        expect(tool.inputSchema.type).toBe('object');
        expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      }
    });

    it('advertises the required arguments of each tool', async () => {
      const byName = new Map((await alice().listTools()).map((t) => [t.name, t]));
      for (const { tool, args } of CASES) {
        const required = byName.get(tool)?.inputSchema.required ?? [];
        expect(required.sort(), tool).toEqual(Object.keys(args).sort());
      }
    });

    it('is stateless: the same request works any number of times without a session', async () => {
      for (let i = 0; i < 3; i++) expect((await alice().rpc('tools/list')).status).toBe(200);
    });
  });

  describe.each(CASES)('$tool', ({ tool, args, fn, looksUpUser }) => {
    it('returns what Moodle returned, for the signed-in user', async () => {
      const result = await alice().call(tool, args);
      expect(result.isError).toBeUndefined();
      expect(result.content).toHaveLength(1);
      expect(result.content[0]?.type).toBe('text');
      expectMatchesFile(EXPECTED, `tools/${tool}`, JSON.parse(textOf(result)));
    });

    it('calls only its Moodle function (after a user lookup when it needs the user id), as the token owner', async () => {
      await alice().call(tool, args);
      expect(world.moodle.restCalls.map((r) => r.fn)).toEqual(looksUpUser ? [SITE_INFO, fn] : [fn]);
      for (const call of world.moodle.restCalls) {
        expect(call.token).toBe(ALICE.token);
        expect(call.method).toBe('POST');
        expect(call.userAgent).toMatch(/^MoodleMobile\//);
        expect(call.url.pathname).toBe('/2025/webservice/rest/server.php');
      }
      expect(world.network.stray).toEqual([]);
    });

    it.skipIf(Object.keys(args).length === 0)(
      'rejects a missing or wrongly typed argument without calling Moodle',
      async () => {
        const wrongType = Object.fromEntries(
          Object.entries(args).map(([key, value]) => [key, typeof value === 'string' ? 123 : 'x']),
        );
        for (const bad of [{}, wrongType]) {
          const { body } = await alice().rpc<{ isError?: boolean }>('tools/call', {
            name: tool,
            arguments: bad,
          });
          expect(body.result?.isError ?? body.error, JSON.stringify(bad)).toBeTruthy();
        }
        expect(world.moodle.requests).toHaveLength(0);
      },
    );
  });

  describe('how arguments reach Moodle', () => {
    it('spells array parameters the way the Moodle REST protocol expects', async () => {
      await alice().call('list_assignments', { course_id: COURSE_ALG });
      expect(world.moodle.restCalls[0]?.params).toEqual({ 'courseids[0]': String(COURSE_ALG) });
    });

    it('asks for the token owner’s own data', async () => {
      await alice().call('get_quiz_attempts', { quiz_id: IDS.quiz });
      expect(world.moodle.restCalls[1]?.params).toEqual({
        quizid: String(IDS.quiz),
        userid: String(ALICE.id),
        status: 'all',
      });
    });

    it('asks for forum posts oldest first and quiz reviews as a single page', async () => {
      await alice().call('get_forum_posts', { discussion_id: IDS.discussion });
      await alice().call('get_quiz_attempt_review', { attempt_id: IDS.attempt });
      expect(world.moodle.restCalls.map((r) => r.params)).toEqual([
        { discussionid: String(IDS.discussion), sortby: 'created', sortdirection: 'ASC' },
        { attemptid: String(IDS.attempt), page: '-1' },
      ]);
    });
  });
});
