import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
rmSync(path.join(here, "..", "dist"), { recursive: true, force: true });
console.log("[build] 已清理旧的 dist 产物");
