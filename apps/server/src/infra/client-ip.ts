import { BlockList, isIP } from "node:net";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";

function normalizeIp(value: string): string {
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("::ffff:")) {
    const mapped = trimmed.slice(7);
    if (isIP(mapped) === 4) return mapped;
  }
  return trimmed;
}

function parseBlockList(cidrs: string[]): BlockList {
  const list = new BlockList();
  for (const cidr of cidrs) {
    const [address, rawPrefix] = cidr.split("/");
    const type = isIP(address!) === 4 ? "ipv4" : "ipv6";
    const max = type === "ipv4" ? 32 : 128;
    const prefix = rawPrefix === undefined ? max : Number(rawPrefix);
    list.addSubnet(address!, prefix, type);
  }
  return list;
}

/**
 * Normalize the client IP before Better Auth applies IP-based rate limiting.
 * The socket peer is authoritative; forwarding headers are used only from trusted proxies.
 */
export function resolveClientIp(c: Context, trustedProxyCidrs: string[]): string | null {
  let remote = "";
  try {
    remote = normalizeIp(getConnInfo(c).remote.address ?? "");
  } catch {
    // Unit tests and direct app.request() calls do not have a socket.
  }
  if (!remote || isIP(remote) === 0) return null;

  const trusted = parseBlockList(trustedProxyCidrs);
  const type = isIP(remote) === 4 ? "ipv4" : "ipv6";
  if (!trusted.check(remote, type)) return remote;

  const forwarded = (c.req.header("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => normalizeIp(part))
    .filter((part) => isIP(part) !== 0);
  if (forwarded.length === 0) return remote;

  for (let index = forwarded.length - 1; index >= 0; index -= 1) {
    const candidate = forwarded[index]!;
    const candidateType = isIP(candidate) === 4 ? "ipv4" : "ipv6";
    if (trusted.check(candidate, candidateType)) continue;
    return candidate;
  }
  return forwarded[0]!;
}

export function normalizeClientIpHeaders(
  c: Context,
  trustedProxyCidrs: string[],
): Headers {
  const headers = new Headers(c.req.raw.headers);
  headers.delete("x-real-ip");
  const clientIp = resolveClientIp(c, trustedProxyCidrs);
  if (clientIp) headers.set("x-forwarded-for", clientIp);
  else headers.delete("x-forwarded-for");
  return headers;
}

export function isLoopbackIp(value: string | null): boolean {
  if (!value) return false;
  const ip = normalizeIp(value);
  if (isIP(ip) === 4) return ip.startsWith("127.");
  if (isIP(ip) === 6) return ip === "::1" || ip === "0:0:0:0:0:0:0:1";
  return false;
}
