/** What `seed.php` reports about the data it created. */
export interface Seed {
  users: Record<'alice' | 'bob' | 'tina', { id: number }>;
  /** Every seeded user's password. */
  password: string;
  courses: Record<'alg' | 'db' | 'private', number>;
  /** Course module ids, for the tools that take a `cmid`. */
  cmids: Record<'page' | 'resource' | 'assign' | 'quiz' | 'forum', number>;
}
