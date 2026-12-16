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

/** Row count of every table, as `name=count` lines. */
const ROW_COUNTS = `
  select table_name || '=' || (xpath('/row/c/text()',
    query_to_xml(format('select count(*) as c from %I', table_name), false, true, '')))[1]::text
  from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE'
  order by 1`;

/** The number of rows in each table of Moodle's database. */
export async function tableCounts(sql: (query: string) => Promise<string>): Promise<Map<string, number>> {
  const rows = (await sql(ROW_COUNTS)).split('\n');
  return new Map(rows.map((row) => [row.split('=')[0] ?? '', Number(row.split('=')[1])]));
}

/** The names of the tables whose row count differs between two snapshots. */
export const changedTables = (before: Map<string, number>, after: Map<string, number>): string[] =>
  [...after].filter(([table, n]) => before.get(table) !== n).map(([table]) => table);
