import fs from "node:fs";
import path from "node:path";

// 工作区依赖还没安装时（例如刚从 GitHub clone、只跑过 Docker 部署），
// npm run db:migrate 会以一句难懂的 "tsx: not found" 失败。
// 这里提前给出可操作的提示，避免把问题误判成代码缺陷。
const required = ["node_modules/.bin/tsx", "node_modules/pg"];

const missing = required.filter((item) => !fs.existsSync(path.resolve(item)));

if (missing.length > 0) {
  console.error(
    `[preflight] 依赖尚未安装（缺少 ${missing.join("、")}）。` +
      "请先在仓库根目录执行 npm ci（npm workspaces 会安装 server/web/shared 的依赖），再重试。",
  );
  console.error("[preflight] 如果是在 Docker 运行时镜像里，请改用 npm run db:migrate:dist。");
  process.exit(1);
}
