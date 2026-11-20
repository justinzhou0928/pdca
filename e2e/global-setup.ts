import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** 测试库可能被清空；每次 E2E 前确保管理员个人租户存在，用例才能登录。 */
export default function globalSetup(): void {
  const repoRoot = fileURLToPath(new URL("..", import.meta.url));
  execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "apps/server/src/bootstrap-admin.ts", "--test"], {
    cwd: repoRoot,
    stdio: "inherit",
    env: { ...process.env, ALLOW_BOOTSTRAP_SIGNUP: "1" },
  });
}
