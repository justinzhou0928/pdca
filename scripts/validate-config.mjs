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

// The deployment guide's variable table is the authority. Templates, Compose files and
// runtime source must not introduce operator-facing variables that are undocumented, and
// both templates must stay in sync with the table.
function documentedEnvironment() {
  const names = new Set();
  let inTable = false;
  for (const line of read("docs/DEPLOY.md").split(/\r?\n/)) {
    if (/^\|\s*变量\s*\|\s*必需\s*\|\s*说明\s*\|/.test(line)) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    if (!line.startsWith("|")) {
      inTable = false;
      continue;
    }
    if (/^\|\s*-+/.test(line)) continue;
    const firstCell = line.split("|")[1] ?? "";
    for (const match of firstCell.matchAll(/`([A-Z][A-Z0-9_]*)`/g)) names.add(match[1]);
  }
  return names;
}

const documentedEnv = documentedEnvironment();
if (documentedEnv.size < 15) fail("docs/DEPLOY.md 环境变量表解析失败或条目过少");

const templateFiles = [".env.example", "deploy/docker.env.example"];
for (const file of templateFiles) {
  const seen = new Set();
  for (const line of read(file).split(/\r?\n/)) {
    const match = /^#?\s*([A-Z][A-Z0-9_]*)=/.exec(line);
    if (!match) continue;
    const name = match[1];
    if (seen.has(name)) fail(`${file}: 环境变量重复：${name}`);
    seen.add(name);
    if (!documentedEnv.has(name)) {
      fail(`${file}: 变量 ${name} 未在 docs/DEPLOY.md 环境变量表中说明`);
    }
  }
}

const internalEnvironment = new Set([
  "PDCA_DESKTOP",
  "PDCA_DESKTOP_ALLOW_NODE_MISMATCH",
  "PDCA_DESKTOP_BOOTSTRAP_TOKEN",
  "PDCA_DESKTOP_EMAIL",
  "PDCA_DESKTOP_HANDSHAKE_FILE",
  "PDCA_DESKTOP_HEALTH_CHALLENGE",
  "PDCA_DESKTOP_NODE_BIN",
  "PDCA_E2E_API_PORT",
  "PDCA_E2E_RESET",
  "PDCA_E2E_SETUP_TOKEN",
  "PDCA_INSECURE_DEV",
  "PDCA_TEST_DATABASE_URL",
]);

function sourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!["node_modules", "dist", "test"].includes(entry.name)) sourceFiles(full, out);
    } else if (/\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const usedEnvironment = new Set();
for (const file of sourceFiles(path.join(root, "apps/server/src"))) {
  const text = fs.readFileSync(file, "utf8");
  for (const match of text.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g))
    usedEnvironment.add(match[1]);
  for (const match of text.matchAll(/\benv\.([A-Z][A-Z0-9_]*)/g)) usedEnvironment.add(match[1]);
}
for (const name of usedEnvironment) {
  if (!internalEnvironment.has(name) && !documentedEnv.has(name)) {
    fail(`apps/server/src 使用了未在 docs/DEPLOY.md 环境变量表中说明的变量：${name}`);
  }
}

for (const file of ["docker-compose.yml", "docker-compose.postgres.yml"]) {
  const document = parseYaml(file);
  if (!document) continue;
  const names = new Set();
  for (const service of Object.values(document.services ?? {})) {
    if (Array.isArray(service?.environment)) {
      for (const item of service.environment) names.add(String(item).split("=")[0]);
    } else if (service?.environment && typeof service.environment === "object") {
      for (const name of Object.keys(service.environment)) names.add(name);
    }
  }
  for (const match of read(file).matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)) names.add(match[1]);
  for (const name of names) {
    if (!documentedEnv.has(name)) {
      fail(`${file}: 变量 ${name} 未在 docs/DEPLOY.md 环境变量表中说明`);
    }
  }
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
  `配置校验通过：${workflows.length} 个 workflow、2 个 Compose 文件、固定 Action SHA 与工具链版本、${documentedEnv.size} 个环境变量与模板/Compose/服务端代码一致。`,
);
