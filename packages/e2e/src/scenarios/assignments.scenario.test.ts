import { beforeAll, describe, expect, it } from 'vitest';

import { McpClient } from '../mcp.ts';
import { expectedResponse } from './golden.ts';
import { changedTables, json, tableCounts } from './helpers.ts';
import { useScenario } from './world.ts';

// Deadlines, submissions, grades and the calendar for Alice, who has handed in and been graded for Problem set 1
// and not started Problem set 2. Expected answers are in expected/assignments.
describe('assignments, grades and the calendar', () => {
  const s = useScenario();
  const expectResponse = expectedResponse(s.seed);
  const { courses, instances } = s.seed;
  let alice: McpClient;

  beforeAll(async () => {
    alice = McpClient.bearer(s.worker, await s.tokenFor('alice'));
  });

  // Runs first: Moodle makes the student's empty record the first time it is asked about an assignment she has not
  // started, and notes when it first synced her enrolments. Those and the log line are all the call writes.
  it('get_submission_status on an unstarted assignment adds one empty record and nothing else but bookkeeping', async () => {
    const sql = (query: string) => s.sql(query);
    const preferences = () => sql(`select coalesce(string_agg(name, ','), '') from mdl_user_preferences`);
    const [before, preferencesBefore] = [await tableCounts(sql), await preferences()];
    const status = await json<{ lastattempt: { submission?: unknown } }>(alice, 'get_submission_status', {
      assign_id: instances.assign2,
    });
    expect(status.lastattempt.submission).toBeUndefined();
    expect(changedTables(before, await tableCounts(sql))).toEqual([
      'mdl_assign_submission',
      'mdl_logstore_standard_log',
      'mdl_user_preferences',
    ]);
    expect(
      await sql(`select status from mdl_assign_submission where assignment = ${instances.assign2}`),
    ).toBe('new');
    expect((await preferences()).replace(preferencesBefore, '')).toContain('last_time_enrolments_synced');
  });

  it('list_assignments gives both assignments with their due dates and maximum grade', async () => {
    expectResponse(
      'assignments/list_assignments',
      await json(alice, 'list_assignments', { course_id: courses.alg }),
    );
  });

  it('get_submission_status shows what Alice handed in, that it is graded, and by whom', async () => {
    expectResponse(
      'assignments/get_submission_status.graded',
      await json(alice, 'get_submission_status', { assign_id: instances.assign }),
    );
  });

  it('get_submission_status says that nothing has been handed in for the open assignment', async () => {
    expectResponse(
      'assignments/get_submission_status.open',
      await json(alice, 'get_submission_status', { assign_id: instances.assign2 }),
    );
  });

  it('get_grades has each item with its grade, range and feedback, and the course total', async () => {
    expectResponse('assignments/get_grades', await json(alice, 'get_grades', { course_id: courses.alg }));
  });

  it('get_grades_overview gives the course totals, and a dash where nothing is graded', async () => {
    expectResponse('assignments/get_grades_overview', await json(alice, 'get_grades_overview'));
  });

  it('get_upcoming_events lists the lecture and both deadlines in time order, as plain events', async () => {
    const result = await json<{ events: { timestart: number }[] }>(alice, 'get_upcoming_events');
    expectResponse('assignments/get_upcoming_events', result);
    const starts = result.events.map((e) => e.timestart);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });

  it('get_course_events lists only the deadline still open', async () => {
    expectResponse(
      'assignments/get_course_events',
      await json(alice, 'get_course_events', { course_id: courses.alg }),
    );
  });
});
