import { describe, expect, it, vi } from "vitest";
import { newRequestId } from "./request-id";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newRequestId", () => {
  it("在支持 crypto.randomUUID 的环境里返回标准 UUID", () => {
    expect(newRequestId()).toMatch(UUID_V4);
  });

  it("非安全上下文缺少 randomUUID 时仍生成合法 UUID", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (array: Uint8Array) => {
        for (let index = 0; index < array.length; index += 1) {
          array[index] = (index * 37 + 11) & 0xff;
        }
        return array;
      },
    });
    try {
      expect(newRequestId()).toMatch(UUID_V4);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
