/**
 * 生成客户端请求 ID（检查提交的幂等键）。
 *
 * `crypto.randomUUID` 只在安全上下文（HTTPS / localhost）可用；通过 http://<内网IP>
 * 访问时会直接抛 TypeError，使提交按钮看起来"点了没反应"。这里做降级：手写 RFC 4122 v4。
 */
export function newRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  const version = (Number.parseInt(hex[6] ?? "0", 16) & 0x0f) | 0x40;
  const variant = (Number.parseInt(hex[8] ?? "0", 16) & 0x3f) | 0x80;
  hex[6] = version.toString(16).padStart(2, "0");
  hex[8] = variant.toString(16).padStart(2, "0");
  const joined = hex.join("");
  return [
    joined.slice(0, 8),
    joined.slice(8, 12),
    joined.slice(12, 16),
    joined.slice(16, 20),
    joined.slice(20),
  ].join("-");
}
