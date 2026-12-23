import { Sealer as SharedSealer } from '@mcp-commons/worker';
import type * as z from 'zod/v4';

/** Every sealed value carries this prefix, so a raw Moodle token is never mistaken for one of ours. */
const PREFIX = 'mm1.';

/**
 * Seals client ids, codes and tokens with the shared AES-GCM sealer, under Moodle's own prefix.
 * Kept as a class so call sites and tests keep the `new Sealer(secret)` shape.
 */
export class Sealer {
  readonly #sealer: SharedSealer;

  constructor(secret: string, now: () => number = Date.now) {
    this.#sealer = new SharedSealer({ prefix: PREFIX, secret, now });
  }

  /** True for strings that look like ours, so raw Moodle tokens are never mistaken for them. */
  static isSealed(value: string): boolean {
    return value.startsWith(PREFIX);
  }

  seal(kind: string, data: object, ttlSeconds?: number): Promise<string> {
    return this.#sealer.seal(kind, data, ttlSeconds);
  }

  open<S extends z.ZodType>(kind: string, value: string, schema: S): Promise<z.output<S> | undefined> {
    return this.#sealer.open(kind, value, schema);
  }
}
