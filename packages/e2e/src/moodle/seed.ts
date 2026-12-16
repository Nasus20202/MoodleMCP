/** What `seed.php` reports about the data it created. */
export interface Seed {
  /** Unix time the seed ran at: due dates and event times are offsets from it. */
  now: number;
  users: Record<'alice' | 'bob' | 'tina', { id: number }>;
  /** Every seeded user's password. */
  password: string;
  courses: Record<'alg' | 'db' | 'private', number>;
  /** Course module ids, for the tools that take a `cmid`. */
  cmids: Record<
    | 'page'
    | 'resource'
    | 'label'
    | 'url'
    | 'assign'
    | 'quiz'
    | 'forum'
    | 'glossary'
    | 'choice'
    | 'lesson'
    | 'feedback'
    | 'wiki'
    | 'assign2'
    | 'longPage'
    | 'dbPage'
    | 'dbForum',
    number
  >;
  /** Activity instance ids, which the per-type tools take. */
  instances: Record<
    | 'page'
    | 'resource'
    | 'url'
    | 'dbPage'
    | 'dbForum'
    | 'assign2'
    | 'longPage'
    | 'assign'
    | 'quiz'
    | 'attempt'
    | 'forum'
    | 'discussion'
    | 'glossary'
    | 'choice'
    | 'lesson'
    | 'feedback'
    | 'wiki'
    | 'conversation',
    number
  >;
}
