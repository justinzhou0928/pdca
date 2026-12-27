// E2E 服务器入口：默认使用独立的 PGlite 数据目录，不需要外部 PostgreSQL。
import fs from "node:fs";
import path from "node:path";

if (process.env.PDCA_E2E_RESET === "1" && process.env.PDCA_DATA_DIR) {
  const dataRoot = path.resolve("data");
  const target = path.resolve(process.env.PDCA_DATA_DIR);
  if (target === dataRoot || !target.startsWith(dataRoot + path.sep)) {
    throw new Error(`拒绝清理非 data/ 目录：${target}`);
  }
  fs.rmSync(target, { recursive: true, force: true });
}

await import("../apps/server/src/index.ts");
