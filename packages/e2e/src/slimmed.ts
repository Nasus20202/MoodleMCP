/**
 * What the Worker is expected to leave of a Moodle fixture: no null, empty string or empty object, and no empty `warnings`
 * (other empty lists stay: they say "none"), and none of the fields that say nothing (text formats, people's picture links, AI-tool flags,
 * display settings, icons). Zero and false stay. Written out here on purpose, so the e2e tests state the rule
 * rather than borrow the server's code. Matchers such as `expect.objectContaining` are left alone.
 */
const NOISE =
  /^(?:profileimageurl\w*|\w+format|legacyfiles(?:last)?|enableaitools|enabledaiactions|displayoptions|modicon)$/;

/**
 * Fields the server turns from Unix seconds into ISO 8601 instants; the mock fixtures hold the raw numbers.
 * Durations (`timelimit`, `timeduration`) are not instants and stay numbers.
 */
const INSTANT =
  /^(?:time|date|created|modified|startdate|enddate|duedate|lastaccess|timestart|timefinish|timeopen|timeclose|timecreated|timemodified|timecompleted|timestamp)$/;

const asInstant = (key: string, value: unknown): unknown =>
  INSTANT.test(key) && typeof value === 'number' && value > 1_000_000_000
    ? new Date(value * 1000).toISOString().replace(/\.\d{3}Z$/, '+00:00')
    : value;

const plain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;

const empty = (key: string, value: unknown) =>
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0 && key === 'warnings') ||
  (plain(value) && Object.keys(value).length === 0);

export function slimmed<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => slimmed(item as unknown)) as T;
  if (!plain(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !NOISE.test(key))
      .map(([key, item]) => [key, asInstant(key, slimmed(item))] as const)
      .filter(([key, item]) => !empty(key, item)),
  ) as T;
}
