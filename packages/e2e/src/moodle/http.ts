import { request } from 'node:http';

export interface RawResponse {
  status: number;
  headers: Headers;
  body: Buffer;
}

/**
 * Sends a request to the container's loopback port with `host` as the Host header. `fetch` cannot do this (it
 * overrides Host from the URL), and Moodle redirects any request whose Host is not its configured address.
 */
export function sendToContainer(
  port: number,
  host: string,
  path: string,
  init: { method?: string; headers?: Record<string, string>; body?: Uint8Array } = {},
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, path, method: init.method ?? 'GET', headers: { ...init.headers, host } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          const headers = new Headers();
          for (const [name, value] of Object.entries(res.headers)) {
            for (const v of Array.isArray(value) ? value : [value])
              if (v !== undefined) headers.append(name, v);
          }
          resolve({ status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks) });
        });
      },
    );
    req.on('error', reject);
    req.end(init.body);
  });
}
