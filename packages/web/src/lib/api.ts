import { request } from '@mcp-commons/web/lib/api.ts';
import type { ConfigResponse, ExchangeRequest, ExchangeResponse } from '@moodle-mcp/shared';

export { fetchAuthorizeContext, fetchTools, submitConsent } from '@mcp-commons/web/lib/api.ts';

export const fetchConfig = () => request<ConfigResponse>('/api/config');

/** Ask the backend to trade a QR login link for a token (Moodle requires a mobile user agent). */
export async function exchangeQR(qr: string): Promise<string> {
  const body: ExchangeRequest = { qr };
  const exchanged = await request<ExchangeResponse>('/api/exchange', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return exchanged.token;
}
