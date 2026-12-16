<?php
// Seeds a freshly installed Moodle with the small school the scenario tests walk through.
//
// Run inside the container: `php seed.php`. It prints one line, `SEED {json}`, with the ids the tests need.
// Everything goes through Moodle's own test data generators, so the rows are the ones a real site would have.

define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
require_once($CFG->libdir . '/testing/generator/lib.php');
require_once($CFG->dirroot . '/mod/quiz/locallib.php');
require_once($CFG->libdir . '/gradelib.php');
require_once($CFG->dirroot . '/calendar/lib.php');
require_once($CFG->dirroot . '/mod/choice/lib.php');
require_once($CFG->dirroot . '/mod/assign/locallib.php');

global $DB, $USER;

// No mail server here; Moodle would otherwise try to deliver every notification it creates.
$CFG->noemailever = true;

$PASSWORD = 'Student-pass-1!';
$gen = new testing_data_generator();
$now = time();

// Web services: the REST protocol and the mobile service, which is where a user's token comes from.
set_config('enablewebservices', 1);
set_config('enablemobilewebservice', 1);
set_config('webserviceprotocols', 'rest');
// Signing in from a new address would queue a "new sign in" notification for cron to deliver a little later,
// which the read-only scenario would then mistake for something a tool did.
set_config('moodle_newlogin_disable', 1, 'message');

\core\session\manager::set_user(get_admin());

function user_of($gen, string $username, string $first, string $last, string $password): stdClass {
    return $gen->create_user([
        'username' => $username,
        'password' => $password,
        'firstname' => $first,
        'lastname' => $last,
        'email' => "$username@example.test",
    ]);
}

$alice = user_of($gen, 'alice', 'Alice', 'Anderson', $PASSWORD);
$bob = user_of($gen, 'bob', 'Bob', 'Brown', $PASSWORD);
$tina = user_of($gen, 'tina', 'Tina', 'Teacher', $PASSWORD);

$alg = $gen->create_course(['fullname' => 'Algorithms', 'shortname' => 'ALG101', 'summary' => 'Sorting, graphs and complexity.']);
$db = $gen->create_course(['fullname' => 'Databases', 'shortname' => 'DB102', 'summary' => 'Relational modelling and SQL.']);
$private = $gen->create_course(['fullname' => 'Staff only', 'shortname' => 'STAFF', 'summary' => 'No students here.']);

foreach ([$alg, $db] as $course) {
    $gen->enrol_user($tina->id, $course->id, 'editingteacher');
}
$gen->enrol_user($tina->id, $private->id, 'editingteacher');
$gen->enrol_user($alice->id, $alg->id, 'student');
$gen->enrol_user($alice->id, $db->id, 'student');
$gen->enrol_user($bob->id, $db->id, 'student');

// --- Algorithms ---------------------------------------------------------------------------------------------------

$page = $gen->create_module('page', [
    'course' => $alg->id,
    'section' => 1,
    'name' => 'Welcome to Algorithms',
    'content' => '<h2>Course rules</h2><p>Lectures are on <strong>Monday</strong>. Bring a laptop.</p>'
        . '<table><tr><th>Week</th><th>Topic</th></tr><tr><td>1</td><td>Sorting</td></tr></table>',
    'contentformat' => FORMAT_HTML,
]);

$fs = get_file_storage();
$resource = $gen->create_module('resource', ['course' => $alg->id, 'section' => 1, 'name' => 'Syllabus']);
$fs->create_file_from_string([
    'contextid' => context_module::instance($resource->cmid)->id,
    'component' => 'mod_resource',
    'filearea' => 'content',
    'itemid' => 0,
    'filepath' => '/',
    'filename' => 'syllabus.txt',
], "Syllabus\nFinal exam: pass mark 50 percent.\n");

$label = $gen->create_module('label', ['course' => $alg->id, 'section' => 1, 'intro' => '<p>Read chapter 1 before Monday.</p>']);
$url = $gen->create_module('url', [
    'course' => $alg->id,
    'section' => 1,
    'name' => 'Visualgo',
    'externalurl' => 'https://visualgo.net/en',
]);

$assign = $gen->create_module('assign', [
    'course' => $alg->id,
    'section' => 2,
    'name' => 'Problem set 1',
    'intro' => '<p>Solve the five sorting exercises.</p>',
    'duedate' => $now + 7 * DAYSECS,
    'assignsubmission_onlinetext_enabled' => 1,
    'assignsubmission_file_enabled' => 0,
    'assignfeedback_comments_enabled' => 1,
    'grade' => 100,
]);
$assigngen = $gen->get_plugin_generator('mod_assign');
$assigngen->create_submission([
    'userid' => $alice->id,
    'cmid' => $assign->cmid,
    'onlinetext' => 'My answers: quicksort, mergesort.',
]);
// Alice hands it in, then Tina grades it with a comment: the way a real course produces these rows.
[$assigncourse, $assigncm] = get_course_and_cm_from_cmid($assign->cmid, 'assign');
\core\session\manager::set_user($alice);
(new assign(context_module::instance($assign->cmid), $assigncm, $assigncourse))
    ->submit_for_grading((object) ['userid' => $alice->id], []);
\core\session\manager::set_user($tina);
(new assign(context_module::instance($assign->cmid), $assigncm, $assigncourse))->save_grade($alice->id, (object) [
    'grade' => 85,
    'attemptnumber' => -1,
    'addattempt' => 0,
    'workflowstate' => '',
    'applytoall' => 0,
    'assignfeedbackcomments_editor' => ['text' => 'Good work, Alice.', 'format' => FORMAT_HTML],
]);
\core\session\manager::set_user(get_admin());

// A second assignment nobody has handed in: it stays an open deadline in the calendar.
$assign2 = $gen->create_module('assign', [
    'course' => $alg->id,
    'section' => 2,
    'name' => 'Problem set 2',
    'intro' => '<p>Implement heapsort.</p>',
    'duedate' => $now + 14 * DAYSECS,
    'assignsubmission_onlinetext_enabled' => 1,
    'assignsubmission_file_enabled' => 0,
    'grade' => 100,
]);

// A quiz with one question and a finished attempt by Alice.
$quizgen = $gen->get_plugin_generator('mod_quiz');
$quiz = $quizgen->create_instance([
    'course' => $alg->id,
    'section' => 2,
    'name' => 'Sorting quiz',
    'grade' => 10,
    'sumgrades' => 1,
    'preferredbehaviour' => 'deferredfeedback',
    'reviewattempt' => 0x11110,
    'reviewcorrectness' => 0x11110,
    'reviewmarks' => 0x11110,
    'reviewspecificfeedback' => 0x11110,
    'reviewgeneralfeedback' => 0x11110,
    'reviewrightanswer' => 0x11110,
    'reviewoverallfeedback' => 0x11110,
]);
$questiongen = $gen->get_plugin_generator('core_question');
$category = $questiongen->create_question_category(['contextid' => context_course::instance($alg->id)->id]);
// The question generator needs PHPUnit, which the image leaves out: save the question through its type instead.
$question = new stdClass();
$question->category = $category->id;
$question->qtype = 'truefalse';
$question->createdby = $USER->id;
$form = new stdClass();
$form->category = $category->id . ',' . $category->contextid;
$form->name = 'Is mergesort stable?';
$form->questiontext = ['text' => 'Is mergesort stable?', 'format' => FORMAT_HTML];
$form->generalfeedback = ['text' => 'Merging keeps equal elements in order.', 'format' => FORMAT_HTML];
$form->defaultmark = 1;
$form->penalty = 1;
$form->correctanswer = 1;
$form->feedbacktrue = ['text' => 'Right.', 'format' => FORMAT_HTML];
$form->feedbackfalse = ['text' => 'No.', 'format' => FORMAT_HTML];
$question = question_bank::get_qtype('truefalse')->save_question($question, $form);
quiz_add_quiz_question($question->id, $quiz, 0, 1);
\core\session\manager::set_user($alice);
$attempt = $quizgen->create_attempt($quiz->id, $alice->id);
// The generator's submit_responses() is for PHPUnit only: answer "true" through the attempt API.
$attemptobj = \mod_quiz\quiz_attempt::create($attempt->id);
$qa = $attemptobj->get_question_attempt(1);
$attemptobj->process_submitted_actions(time(), false, [
    $qa->get_qt_field_name('answer') => '1',
    $qa->get_control_field_name('sequencecheck') => (string) $qa->get_sequence_check_count(),
]);
$attemptobj->process_submit(time(), false);
$attemptobj->process_grade_submission(time());
\core\session\manager::set_user(get_admin());

$forum = $gen->create_module('forum', [
    'course' => $alg->id,
    'section' => 1,
    'name' => 'Announcements',
    'type' => 'general',
]);
$forumgen = $gen->get_plugin_generator('mod_forum');
$discussion = $forumgen->create_discussion([
    'course' => $alg->id,
    'forum' => $forum->id,
    'userid' => $tina->id,
    'name' => 'Exam date',
    'message' => '<p>The exam is on the <b>first Friday</b> of the session.</p>',
]);
$forumgen->create_post([
    'discussion' => $discussion->id,
    'userid' => $alice->id,
    'subject' => 'Re: Exam date',
    'message' => '<p>Will it cover graphs?</p>',
    'parent' => $DB->get_field('forum_discussions', 'firstpost', ['id' => $discussion->id]),
]);

$glossary = $gen->create_module('glossary', ['course' => $alg->id, 'section' => 3, 'name' => 'Terms']);
$gen->get_plugin_generator('mod_glossary')->create_content($glossary, [
    'concept' => 'Stable sort',
    'definition' => 'A sort that keeps equal elements in their original order.',
    'approved' => 1,
]);

$choice = $gen->create_module('choice', [
    'course' => $alg->id,
    'section' => 3,
    'name' => 'Preferred exam slot',
    'option' => ['Morning', 'Afternoon'],
    'showresults' => 1,
    'publish' => 1,
]);

// Alice votes for the morning slot.
$morning = $DB->get_field('choice_options', 'id', ['choiceid' => $choice->id, 'text' => 'Morning'], MUST_EXIST);
[$choicecourse, $choicecm] = get_course_and_cm_from_cmid($choice->cmid, 'choice');
choice_user_submit_response($morning, $DB->get_record('choice', ['id' => $choice->id], '*', MUST_EXIST), $alice->id, $choicecourse, $choicecm);

$lesson = $gen->create_module('lesson', ['course' => $alg->id, 'section' => 3, 'name' => 'Recursion lesson']);
$gen->get_plugin_generator('mod_lesson')->create_content($lesson, ['title' => 'What is recursion?', 'contents' => 'See: recursion.']);
$feedback = $gen->create_module('feedback', ['course' => $alg->id, 'section' => 3, 'name' => 'Course feedback', 'publish_stats' => 1]);

// A page long enough to read in several chunks: numbered lines, so that a gap or a repeat shows.
$longpage = $gen->create_module('page', [
    'course' => $alg->id,
    'section' => 3,
    'name' => 'Course reader',
    'content' => implode('', array_map(
        fn ($n) => sprintf('<p>Line %03d: the quick brown fox jumps over the lazy dog.</p>', $n),
        range(1, 60),
    )),
    'contentformat' => FORMAT_HTML,
]);

$wiki = $gen->create_module('wiki', ['course' => $alg->id, 'section' => 3, 'name' => 'Class notes', 'wikimode' => 'collaborative']);
$gen->get_plugin_generator('mod_wiki')->create_first_page($wiki, ['title' => 'Class notes', 'content' => '<p>Notes on sorting.</p>']);

// --- Databases ----------------------------------------------------------------------------------------------------

$dbpage = $gen->create_module('page', [
    'course' => $db->id,
    'section' => 1,
    'name' => 'Databases handbook',
    'content' => '<p>Normal forms: 1NF, 2NF, 3NF.</p>',
    'contentformat' => FORMAT_HTML,
]);
$dbforum = $gen->create_module('forum', ['course' => $db->id, 'section' => 1, 'name' => 'Database questions', 'type' => 'general']);

$gen->create_module('page', [
    'course' => $private->id,
    'section' => 1,
    'name' => 'Marking scheme',
    'content' => '<p>Confidential.</p>',
    'contentformat' => FORMAT_HTML,
]);

// --- Messages -----------------------------------------------------------------------------------------------------

$conversation = \core_message\api::create_conversation(
    \core_message\api::MESSAGE_CONVERSATION_TYPE_INDIVIDUAL,
    [$alice->id, $bob->id],
);
\core_message\api::send_message_to_conversation($bob->id, $conversation->id, 'Did you finish problem set 1?', FORMAT_MOODLE);
\core_message\api::send_message_to_conversation($alice->id, $conversation->id, 'Almost, quicksort is left.', FORMAT_MOODLE);
\core_message\api::send_message_to_conversation($bob->id, $conversation->id, 'Same here, see you on Monday.', FORMAT_MOODLE);

// Messages sent in the same second have no defined order: space them out like a real conversation.
$messageids = array_keys($DB->get_records('messages', ['conversationid' => $conversation->id], 'id', 'id'));
foreach ($messageids as $i => $messageid) {
    $DB->set_field('messages', 'timecreated', $now - 600 + $i * 60, ['id' => $messageid]);
}

// --- Calendar -----------------------------------------------------------------------------------------------------

calendar_event::create((object) [
    'name' => 'Algorithms guest lecture',
    'description' => '',
    'format' => FORMAT_HTML,
    'courseid' => $alg->id,
    'groupid' => 0,
    'userid' => 0,
    'modulename' => '',
    'instance' => 0,
    'eventtype' => 'course',
    'timestart' => $now + 3 * DAYSECS,
    'timeduration' => 0,
    'visible' => 1,
], false);

cache_helper::purge_all();

echo 'SEED ' . json_encode([
    // The clock the seed used, so tests can check dates against it.
    'now' => $now,
    'users' => [
        'alice' => ['id' => (int) $alice->id],
        'bob' => ['id' => (int) $bob->id],
        'tina' => ['id' => (int) $tina->id],
    ],
    'password' => $PASSWORD,
    'courses' => ['alg' => (int) $alg->id, 'db' => (int) $db->id, 'private' => (int) $private->id],
    // Course module ids (what get_page and get_course_module take).
    'cmids' => [
        'page' => (int) $page->cmid,
        'resource' => (int) $resource->cmid,
        'label' => (int) $label->cmid,
        'url' => (int) $url->cmid,
        'assign' => (int) $assign->cmid,
        'quiz' => (int) $quiz->cmid,
        'forum' => (int) $forum->cmid,
        'glossary' => (int) $glossary->cmid,
        'choice' => (int) $choice->cmid,
        'lesson' => (int) $lesson->cmid,
        'feedback' => (int) $feedback->cmid,
        'wiki' => (int) $wiki->cmid,
        'assign2' => (int) $assign2->cmid,
        'longPage' => (int) $longpage->cmid,
        'dbPage' => (int) $dbpage->cmid,
        'dbForum' => (int) $dbforum->cmid,
    ],
    // Activity instance ids (what the per-type tools take).
    'instances' => [
        'page' => (int) $page->id,
        'resource' => (int) $resource->id,
        'url' => (int) $url->id,
        'assign2' => (int) $assign2->id,
        'longPage' => (int) $longpage->id,
        'dbPage' => (int) $dbpage->id,
        'dbForum' => (int) $dbforum->id,
        'assign' => (int) $assign->id,
        'quiz' => (int) $quiz->id,
        'attempt' => (int) $attempt->id,
        'forum' => (int) $forum->id,
        'discussion' => (int) $discussion->id,
        'glossary' => (int) $glossary->id,
        'choice' => (int) $choice->id,
        'lesson' => (int) $lesson->id,
        'feedback' => (int) $feedback->id,
        'wiki' => (int) $wiki->id,
        'conversation' => (int) $conversation->id,
    ],
]) . "\n";
