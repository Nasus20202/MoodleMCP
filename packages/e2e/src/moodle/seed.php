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

// More kinds of file on the same resource, built here so the seed needs no binary data: a PDF with a text
// layer, a Word and a PowerPoint document (zip archives of XML), and a small PNG.
$resourcefiles = [];
$pdfobjects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
];
$pdfstream = "BT /F1 14 Tf 20 150 Td (Exam schedule) Tj 0 -20 Td (Algorithms: Monday 9:00, room 12) Tj ET";
$pdfobjects[3] = '<< /Length ' . strlen($pdfstream) . " >>\nstream\n$pdfstream\nendstream";
$pdf = "%PDF-1.4\n";
$offsets = [];
foreach ($pdfobjects as $i => $body) {
    $offsets[] = strlen($pdf);
    $pdf .= ($i + 1) . " 0 obj\n$body\nendobj\n";
}
$xref = strlen($pdf);
$pdf .= "xref\n0 " . (count($pdfobjects) + 1) . "\n0000000000 65535 f \n";
foreach ($offsets as $offset) {
    $pdf .= sprintf("%010d 00000 n \n", $offset);
}
$pdf .= "trailer\n<< /Size " . (count($pdfobjects) + 1) . " /Root 1 0 R >>\nstartxref\n$xref\n%%EOF\n";
$resourcefiles['exam-schedule.pdf'] = $pdf;

$zip = function (array $entries): string {
    $path = tempnam(sys_get_temp_dir(), 'seed');
    $archive = new ZipArchive();
    $archive->open($path, ZipArchive::OVERWRITE);
    foreach ($entries as $name => $body) {
        $archive->addFromString($name, $body);
    }
    $archive->close();
    $bytes = file_get_contents($path);
    unlink($path);
    return $bytes;
};
$resourcefiles['reading-list.docx'] = $zip([
    '[Content_Types].xml' => '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml' => '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
        . '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Reading list</w:t></w:r></w:p>'
        . '<w:p><w:r><w:t xml:space="preserve">Read </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>Introduction to Algorithms</w:t></w:r><w:r><w:t xml:space="preserve"> chapters 1 &amp; 2.</w:t></w:r></w:p>'
        . '</w:body></w:document>',
]);
$resourcefiles['lecture-1.pptx'] = $zip([
    '[Content_Types].xml' => '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>',
    '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>',
    'ppt/presentation.xml' => '<?xml version="1.0" encoding="UTF-8"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels' => '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>',
    'ppt/slides/slide1.xml' => '<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Sorting algorithms</a:t></a:r></a:p><a:p><a:r><a:t>Quicksort and mergesort</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
]);
$image = imagecreatetruecolor(4, 4);
imagefill($image, 0, 0, imagecolorallocate($image, 200, 30, 30));
ob_start();
imagepng($image);
$resourcefiles['red.png'] = ob_get_clean();
foreach ($resourcefiles as $name => $bytes) {
    $fs->create_file_from_string([
        'contextid' => context_module::instance($resource->cmid)->id,
        'component' => 'mod_resource',
        'filearea' => 'content',
        'itemid' => 0,
        'filepath' => '/',
        'filename' => $name,
    ], $bytes);
}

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
