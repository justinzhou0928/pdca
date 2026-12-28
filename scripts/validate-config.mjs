import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

function fail(message) {
  failures.push(message);
}

function read(relative) {
  return fs.readFileSync(path.join(root, relative), "utf8");
}

function parseYaml(relative) {
  try {
    return parse(read(relative));
  } catch (error) {
    fail(`${relative} 不是有效的 YAML：${error.message}`);
    return null;
  }
}

function visit(value, callback) {
  if (Array.isArray(value)) {
    for (const item of value) visit(item, callback);
  } else if (value && typeof value === "object") {
    callback(value);
    for (const item of Object.values(value)) visit(item, callback);
  }
}

const workflows = fs
  .readdirSync(path.join(root, ".github/workflows"))
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => `.github/workflows/${name}`);

for (const file of workflows) {
  const document = parseYaml(file);
  if (!document) continue;
  visit(document, (node) => {
    if (typeof node.uses === "string" && !node.uses.startsWith("./")) {
      if (!/^[^@]+@[0-9a-f]{40}$/.test(node.uses)) {
        fail(`${file}: Action 未固定完整 commit SHA：${node.uses}`);
      }
    }
  });
}

for (const file of ["docker-compose.yml", "docker-compose.postgres.yml"]) {
  const document = parseYaml(file);
  if (!document) continue;
  visit(document, (node) => {
    if (typeof node.image === "string" && !node.image.includes("${{")) {
      if (node.image.includes(":latest") || node.image === "postgres" || node.image === "node") {
        fail(`${file}: 基础镜像使用浮动或无版本标签：${node.image}`);
      }
      if (node.image.startsWith("pdca:")) return;
      const tag = node.image.split("@")[0]?.split(":").at(-1) ?? "";
      if (!/\d+\.\d+/.test(tag)) {
        fail(`${file}: 镜像标签未固定到具体版本：${node.image}`);
      }
    }
  });
}

const dockerfile = read("Dockerfile");
for (const match of dockerfile.matchAll(/^FROM\s+(\S+)/gm)) {
  const image = match[1];
  const tag = image.split("@")[0]?.split(":").at(-1) ?? "";
  if (image.startsWith("node:") && !/^\d+\.\d+\.\d+/.test(tag)) {
    fail(`Dockerfile: Node 基础镜像未固定到精确版本：${image}`);
  }
}

if (!fs.existsSync(path.join(root, ".node-version"))) fail("缺少 .node-version");
if (!fs.existsSync(path.join(root, "rust-toolchain.toml"))) fail("缺少 rust-toolchain.toml");
const rootManifest = JSON.parse(read("package.json"));
if (!rootManifest.packageManager) fail("package.json 缺少 packageManager");
if (!/^\d+\.\d+\.\d+$/.test(rootManifest.packageManager?.split("@")[1] ?? "")) {
  fail("packageManager 未固定精确 npm 版本");
}

const trackedCache = execFileSync("git", ["ls-files", ".npm"], {
  cwd: root,
  encoding: "utf8",
}).trim();
if (trackedCache) fail("仓库仍在跟踪 .npm 缓存文件");

if (failures.length > 0) {
  console.error("配置校验未通过：");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(
  `配置校验通过：${workflows.length} 个 workflow、2 个 Compose 文件、固定 Action SHA 与工具链版本。`,
);
