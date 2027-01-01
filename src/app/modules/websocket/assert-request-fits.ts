import { KiB } from 'app/constants/bytes.constant';
import { RequestTooLargeError } from 'app/services/errors/error.classes';

/**
 * The longest message middleware reads from a signed-in session (`MsgSizeLimit.AUTHENTICATED` in its
 * `utils/limits.py`), counted on the whole JSON-RPC frame. It is deliberate: every call is audited, and
 * syslog cannot carry more. The few internal methods middleware exempts are none the UI calls.
 */
export const maxRequestLength = 64 * KiB;

/** Stands in for the client's request id, which is always a UUID and so always this long. */
const requestId = '00000000-0000-0000-0000-000000000000';

/**
 * Throws `RequestTooLargeError` for a request over {@link maxRequestLength}. Middleware does not refuse
 * one: it closes the socket (code 1009), which loses every other call in flight and tears down the page
 * along with the form that was being saved. So it has to be caught before it is sent.
 */
export function assertRequestFits(method: string, params: unknown = []): void {
  const { length } = JSON.stringify({
    jsonrpc: '2.0', id: requestId, method, params,
  });

  if (length > maxRequestLength) {
    throw new RequestTooLargeError(method, length, maxRequestLength);
  }
}
