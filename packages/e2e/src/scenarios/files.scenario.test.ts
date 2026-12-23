import { McpClient } from '@mcp-commons/e2e';
import { beforeAll, describe, expect, it } from 'vitest';

import { expectedResponse } from './golden.ts';
import { json, text } from './helpers.ts';
import { useScenario } from './world.ts';

// Pages and files as Moodle serves them: the page text, and PDF, Word, PowerPoint, text and picture files read
// through the real pluginfile.php. Expected answers are in expected/files.
describe('pages and files', () => {
  const s = useScenario();
  const expectResponse = expectedResponse(s.seed);
  const { courses, cmids } = s.seed;
  let alice: McpClient;

  beforeAll(async () => {
    alice = McpClient.bearer(s.worker, await s.tokenFor('alice'));
  });

  /** The `fileurl` of a file of the Algorithms outline, as a model finds it there. */
  const fileUrl = async (name: string) => {
    const outline = await text(alice, 'get_course_contents', { course_id: courses.alg });
    const url = new RegExp(`(https:\\S+/${name.replace('.', '\\.')}\\S*)`).exec(outline)?.[1];
    expect(url, `${name} is in the outline`).toBeDefined();
    return url;
  };

  it('get_page returns the page record and its content as Markdown', async () => {
    const result = await alice.call('get_page', { cmid: cmids.page });
    expectResponse(
      'files/get_page',
      (result.content ?? []).map((c) => JSON.parse(c.text ?? 'null') as unknown),
    );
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

  it.each([
    ['syllabus.txt', 'files/read_file.txt'],
    ['exam-schedule.pdf', 'files/read_file.pdf'],
    ['reading-list.docx', 'files/read_file.docx'],
    ['lecture-1.pptx', 'files/read_file.pptx'],
  ])('read_file reads %s', async (name, expected) => {
    expectResponse(expected, await json(alice, 'read_file', { file_url: await fileUrl(name) }));
  });

  it('read_file returns a picture as an image block with the right type', async () => {
    const result = await alice.call('read_file', { file_url: await fileUrl('red.png') });
    expect(result.isError).not.toBe(true);
    const image = result.content.find((c) => c.type === 'image');
    expect(image).toMatchObject({ type: 'image', mimeType: 'image/png' });
    // The PNG signature, base64-encoded: a real picture from Moodle, not a placeholder.
    expect(image?.data?.slice(0, 8)).toBe('iVBORw0K');
  });
});
