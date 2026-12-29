import type { Outbound } from '@mcp-commons/e2e';

import { sendToContainer } from './http.ts';

/** One request the Worker sent to the container. */
export interface Forwarded {
  method: string;
  path: string;
  /** The Moodle web service function, for calls to the REST endpoint. */
  fn: string | undefined;
}

/**
 * The Worker's outbound network when Moodle is a container: requests for `site` go to the container's
 * loopback port with the site's `Host` header, so Moodle sees the address it was installed with. Any other
 * host is recorded as `stray` and refused, as in the mock network.
 */
export class ContainerNetwork implements Outbound {
  readonly requests: Forwarded[] = [];
  readonly stray: URL[] = [];
  readonly #site: URL;
  readonly #port: number;

  constructor(site: string, port: number) {
    this.#site = new URL(site);
    this.#port = port;
  }

  reset(): void {
    this.requests.length = 0;
    this.stray.length = 0;
  }

  /** The Moodle functions called so far, in order. */
  get functions(): string[] {
    return this.requests.flatMap((r) => (r.fn ? [r.fn] : []));
  }

  readonly fetch = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.host !== this.#site.host) {
      this.stray.push(url);
      return new Response('Unknown host', { status: 502 });
    }
    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    const body = hasBody ? new Uint8Array(await request.arrayBuffer()) : undefined;
    // The Worker sends the function name in the form body; a GET carries it in the query.
    const isForm = request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded');
    this.requests.push({
      method: request.method,
      path: url.pathname,
      fn:
        url.searchParams.get('wsfunction') ??
        (body && isForm ? new URLSearchParams(new TextDecoder().decode(body)).get('wsfunction') : null) ??
        undefined,
    });
    const headers = Object.fromEntries(request.headers);
    // Miniflare 5.20261217+ injects `Accept-Encoding: gzip, br` into outbound HTTPS requests.
    // Request identity encoding so the container never compresses: the body is forwarded as-is
    // and the `content-encoding` header is stripped below.
    headers['accept-encoding'] = 'identity';
    const upstream = await sendToContainer(this.#port, url.host, `${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      ...(body && { body }),
    });
    // The body is whole, and Moodle's own encoding was never applied by this hop: drop the headers describing it.
    upstream.headers.delete('content-encoding');
    upstream.headers.delete('content-length');
    upstream.headers.delete('transfer-encoding');
    const noBody = upstream.status === 204 || upstream.status === 304;
    return new Response(noBody ? null : new Uint8Array(upstream.body), {
      status: upstream.status,
      headers: upstream.headers,
    });
  };
}
