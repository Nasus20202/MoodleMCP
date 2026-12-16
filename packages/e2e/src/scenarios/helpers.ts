import type { McpClient } from '../mcp.ts';
import { textOf } from '../mcp.ts';

/** Ids of one activity in a `get_course_contents` outline, which a model reads to pick the next tool's input. */
export interface OutlineEntry {
  cmid: number;
  instance: number;
  /** The file URLs listed under the activity. */
  files: string[];
}

/** Finds the activity called `name` in the Markdown outline, as a model would. */
export function findInOutline(outline: string, kind: string, name: string): OutlineEntry {
  const lines = outline.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`- ${kind} **${name}**`));
  if (start < 0) throw new Error(`No ${kind} "${name}" in the outline:\n${outline}`);
  const ids = /\(cmid (\d+), instance (\d+)\)/.exec(lines[start] ?? '');
  const files: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ')) break;
    const url = /^ {2}- file .*?: (https:\S+)$/.exec(line)?.[1];
    if (url) files.push(url);
  }
  return { cmid: Number(ids?.[1]), instance: Number(ids?.[2]), files };
}

/** Calls a tool that must succeed and returns its text. */
export async function text(
  client: McpClient,
  tool: string,
  args: Record<string, unknown> = {},
): Promise<string> {
  const result = await client.call(tool, args);
  if (result.isError) throw new Error(`${tool} reported an error: ${textOf(result)}`);
  return textOf(result);
}

/** Calls a tool that must succeed and parses its JSON text. */
export async function json<T = unknown>(
  client: McpClient,
  tool: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  return JSON.parse(await text(client, tool, args)) as T;
}

/** A Unix time as the outline prints it: `2026-12-23 09:05 UTC`. */
export const utc = (unix: number): string =>
  `${new Date(unix * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

export const DAY = 86_400;
