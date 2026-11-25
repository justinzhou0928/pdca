import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const MAX_FILE_LINES = 400;
const SOURCE_ROOTS = ["apps/server/src", "apps/web/src", "packages/shared/src"];
const MIGRATIONS_DIR = "apps/server/src/db/pg/migrations";

const failures = [];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

// 1) 单文件行数：超过阈值说明组件/服务该拆了
const oversized = [];
for (const root of SOURCE_ROOTS) {
  for (const file of walk(root)) {
    const lines = fs.readFileSync(file, "utf8").split("\n").length - 1;
    if (lines > MAX_FILE_LINES) oversized.push(`${file} ${lines} 行`);
  }
}
if (oversized.length > 0) {
  failures.push(`文件超过 ${MAX_FILE_LINES} 行：\n  ${oversized.join("\n  ")}`);
}

// 2) 迁移账本：文件名、序号、journal 必须一一对应
const sqlFiles = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((name) => /^\d{4}_.+\.sql$/.test(name))
  .sort();
const journal = JSON.parse(
  fs.readFileSync(path.join(MIGRATIONS_DIR, "meta", "_journal.json"), "utf8"),
);
const journalTags = journal.entries.map((entry) => entry.tag);
const journalIdx = journal.entries.map((entry) => entry.idx);
const fileTags = sqlFiles.map((name) => name.replace(/\.sql$/, ""));

if (JSON.stringify(fileTags) !== JSON.stringify(journalTags)) {
  failures.push(
    `迁移文件与 journal 不一致：\n  文件 ${fileTags.join(", ")}\n  账本 ${journalTags.join(", ")}`,
  );
}
const expectedIdx = journalTags.map((_, index) => index);
if (JSON.stringify(journalIdx) !== JSON.stringify(expectedIdx)) {
  failures.push(`迁移序号不连续：${journalIdx.join(", ")}`);
}

// 3) 重复代码：阈值随基线收紧，只允许不上升
console.log("检测重复代码…");
const jscpd = spawnSync(
  process.execPath,
  ["node_modules/jscpd/run-jscpd.js", "--config", ".jscpd.json"],
  { encoding: "utf8" },
);
const jscpdOutput = `${jscpd.stdout ?? ""}${jscpd.stderr ?? ""}`;
// 退出码 1 表示超过阈值；其他错误单独报告，避免配置问题被误判成重复率超标
if (jscpd.status === 1) {
  failures.push(`重复率超过 .jscpd.json 中的 threshold\n  ${jscpdOutput.trim()}`);
} else if (jscpd.status !== 0) {
  failures.push(`jscpd 执行失败：${jscpdOutput.trim() || jscpd.error?.message || "未知错误"}`);
} else {
  const match = /(\d+(?:\.\d+)?)%\)/.exec(jscpdOutput);
  console.log(`重复率 ${match ? `${match[1]}%` : "达标"}`);
}

if (failures.length > 0) {
  console.error("\n护栏未通过：");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`护栏通过：文件 ≤ ${MAX_FILE_LINES} 行，迁移账本一致，重复率达标。`);
