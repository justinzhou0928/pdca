import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import i18n, { changeAppLocale } from "./index";

function messages(locale: "en" | "zh-CN"): Record<string, string> {
  return i18n.getResourceBundle(locale, "translation") as Record<string, string>;
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!["test", "i18n"].includes(entry.name)) sourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("internationalization", () => {
  afterEach(async () => {
    await changeAppLocale("zh-CN");
  });

  it("中文与英文目录的键完全一致且没有空文案", () => {
    const en = messages("en");
    const zh = messages("zh-CN");
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
    for (const [key, value] of [...Object.entries(en), ...Object.entries(zh)]) {
      expect(value.trim(), key).not.toBe("");
    }
  });

  it("代码中直接引用的文案键都存在于默认语言目录", () => {
    const en = messages("en");
    const root = path.resolve(process.cwd(), "src");
    const missing: string[] = [];
    for (const file of sourceFiles(root)) {
      const text = fs.readFileSync(file, "utf8");
      for (const match of text.matchAll(/(?:\bt|i18n\.t)\(\s*["']([a-zA-Z0-9_.-]+)["']/g)) {
        const key = match[1]!;
        if (!(key in en)) missing.push(`${path.relative(root, file)} → ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("切换语言会立即更新文案与文档语言，插值保持正确", async () => {
    await changeAppLocale("en");
    expect(i18n.t("objectives.detail.tasks")).toBe("Tasks");
    expect(i18n.t("common.unassigned")).toBe("Unassigned");
    expect(
      i18n.t("activity.workItem.statusChanged", {
        title: "Release",
        from: i18n.t("status.work.todo"),
        to: i18n.t("status.work.done"),
      }),
    ).toBe("Moved “Release” from “Not started” to “Done”");
    expect(document.documentElement.lang).toBe("en");

    await changeAppLocale("zh-CN");
    expect(i18n.t("objectives.detail.tasks")).toBe("任务");
    expect(i18n.t("today.eyebrow", { date: "12月29日" })).toBe("今日 · 12月29日");
    expect(document.documentElement.lang).toBe("zh-CN");
  });
});
