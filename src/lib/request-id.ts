/** A request id from the load balancer is kept when it is a plain token; anything else is replaced, so a log line cannot be forged through it. */
export function requestIdFrom(header: string | null): string {
  return header && /^[A-Za-z0-9._-]{8,64}$/.test(header) ? header : crypto.randomUUID();
}
