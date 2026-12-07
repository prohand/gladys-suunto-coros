// -----------------------------------------------------------------------------
// Small HTTP layer shared by the cloud clients: a timeout on every request and
// typed errors, so the account logic can tell "log in again" (AuthError) from
// "slow down" (RateLimitError) and from a plain outage (CloudError).
// -----------------------------------------------------------------------------

const REQUEST_TIMEOUT_MS = 20_000;

export class CloudError extends Error {
  constructor(message, { status } = {}) {
    super(message);
    this.name = 'CloudError';
    this.status = status;
  }
}

/** The credentials or the session were refused: the user has to act. */
export class AuthError extends CloudError {
  constructor(message, options) {
    super(message, options);
    this.name = 'AuthError';
  }
}

/** The service asked us to slow down (HTTP 429): retried at the next poll. */
export class RateLimitError extends CloudError {
  constructor(message, options) {
    super(message, options);
    this.name = 'RateLimitError';
  }
}

/**
 * Send a request and decode a JSON answer.
 *
 * The body is decoded from the text rather than with `response.json()`: some
 * cloud endpoints answer valid JSON under a non-JSON content type.
 *
 * @param {typeof fetch} fetchImpl
 * @param {string} url
 * @param {RequestInit} [init]
 * @param {{ service: string }} context  name used in the error messages
 */
export async function requestJson(fetchImpl, url, init = {}, { service }) {
  let response;
  try {
    response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (err) {
    throw new CloudError(`${service} is unreachable: ${err.message}`);
  }
  if (response.status === 401 || response.status === 403) {
    throw new AuthError(`${service} refused the credentials (HTTP ${response.status})`, {
      status: response.status,
    });
  }
  if (response.status === 429) {
    throw new RateLimitError(`${service} rate limit reached (HTTP 429)`, { status: 429 });
  }
  if (!response.ok) {
    throw new CloudError(`${service} answered HTTP ${response.status}`, {
      status: response.status,
    });
  }
  const body = await response.text();
  if (!body) {
    return null;
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new CloudError(`${service} answered a non-JSON body`);
  }
}
