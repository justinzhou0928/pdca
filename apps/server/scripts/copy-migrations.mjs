import { cpSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const from = path.join(here, "..", "src", "db", "pg", "migrations");
const to = path.join(here, "..", "dist", "db", "pg", "migrations");

cpSync(from, to, { recursive: true });
console.log(`[build] PG 迁移文件已复制到 ${to}`);
