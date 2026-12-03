import { isIP } from "node:net";

/**
 * The caller's IP address as reported by the reverse proxy in front of the app, or null when it cannot
 * be trusted. Next.js does not expose the socket address, and a client can send any X-Forwarded-For it
 * likes, so:
 *
 *  - CLIENT_IP_HEADER names the header your proxy sets (x-forwarded-for, x-real-ip, cf-connecting-ip, ...).
 *    In production the IP limits are off until it is set; outside production it defaults to
 *    x-forwarded-for so development and the tests work.
 *  - For x-forwarded-for, TRUSTED_PROXY_HOPS (default 1) is the number of proxies you run: the address
 *    is read that many entries from the right, where your own proxy wrote it, never from the left,
 *    where the client can write anything.
 */
export function getClientIp(headers: Headers): string | null {
  const name = (process.env.CLIENT_IP_HEADER ?? (process.env.NODE_ENV === "production" ? "" : "x-forwarded-for"))
    .trim()
    .toLowerCase();
  if (!name) return null;

  const raw = headers.get(name);
  if (!raw) return null;

  let candidate: string | undefined;
  if (name === "x-forwarded-for") {
    const hops = Math.max(1, Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? "1", 10) || 1);
    const parts = raw.split(",").map((p) => p.trim());
    candidate = parts[parts.length - hops];
  } else {
    candidate = raw.trim();
  }
  return candidate && isIP(candidate) ? candidate.toLowerCase() : null;
}
