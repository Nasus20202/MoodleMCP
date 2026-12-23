import { McpClient } from '@mcp-commons/e2e';
import { beforeAll, describe, expect, it } from 'vitest';

import { expectedResponse } from './golden.ts';
import { json } from './helpers.ts';
import { useScenario } from './world.ts';

// The other kinds of activity of Algorithms and Databases: quiz, forums, glossary, choice, lesson, feedback, link,
// label, wiki. Expected answers are in expected/activities.
describe('quiz, forums and the other activities', () => {
  const s = useScenario();
  const expectResponse = expectedResponse(s.seed);
  const { courses, instances } = s.seed;
  let alice: McpClient;

  beforeAll(async () => {
    alice = McpClient.bearer(s.worker, await s.tokenFor('alice'));
  });

  it('list_quizzes and get_quiz_attempts agree with each other and the seed', async () => {
    expectResponse('activities/list_quizzes', await json(alice, 'list_quizzes', { course_id: courses.alg }));
    expectResponse(
      'activities/get_quiz_attempts',
      await json(alice, 'get_quiz_attempts', { quiz_id: instances.quiz }),
    );
  });

  it('get_quiz_attempt_review shows the question, her answer and that it was marked correct', async () => {
    // Moodle's HTML for a question carries ids and dates of its own, so the parts that matter are checked directly.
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

  it('list_forums counts the discussions of each forum', async () => {
    expectResponse(
      'activities/list_forums.alg',
      await json(alice, 'list_forums', { course_id: courses.alg }),
    );
    expectResponse('activities/list_forums.db', await json(alice, 'list_forums', { course_id: courses.db }));
  });

  it('list_forum_discussions gives the topic, its author, the opening text as Markdown and the reply count', async () => {
    expectResponse(
      'activities/list_forum_discussions',
      await json(alice, 'list_forum_discussions', { forum_id: instances.forum }),
    );
  });

  it('get_forum_posts returns the opening post and the reply, linked, with who wrote each', async () => {
    expectResponse(
      'activities/get_forum_posts',
      await json(alice, 'get_forum_posts', { discussion_id: instances.discussion }),
    );
  });

  it('list_activities and get_glossary_entries give the glossary and its term', async () => {
    expectResponse(
      'activities/list_activities.glossary',
      await json(alice, 'list_activities', { course_id: courses.alg, type: 'glossary' }),
    );
    expectResponse(
      'activities/get_glossary_entries',
      await json(alice, 'get_glossary_entries', { glossary_id: instances.glossary }),
    );
  });

  it('get_choice_results shows each option with who chose it and the share of votes', async () => {
    expectResponse(
      'activities/get_choice_results',
      await json(alice, 'get_choice_results', { choice_id: instances.choice }),
    );
  });

  it('gives the lesson, the feedback, the link and the label with their settings', async () => {
    for (const type of ['lesson', 'feedback', 'url', 'label']) {
      expectResponse(
        `activities/list_activities.${type}`,
        await json(alice, 'list_activities', { course_id: courses.alg, type }),
      );
    }
    expectResponse(
      'activities/get_lesson_pages',
      await json(alice, 'get_lesson_pages', { lesson_id: instances.lesson }),
    );
  });

  it('list_wikis and get_wiki_pages give the class notes', async () => {
    expectResponse('activities/list_wikis', await json(alice, 'list_wikis', { course_id: courses.alg }));
    expectResponse(
      'activities/get_wiki_pages',
      await json(alice, 'get_wiki_pages', { wiki_id: instances.wiki }),
    );
  });

  it('get_course_completion is empty for a course that does not track completion', async () => {
    expect(await json(alice, 'get_course_completion', { course_id: courses.alg })).toEqual({
      total: 0,
      count: 0,
      statuses: [],
    });
  });
});
