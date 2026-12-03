#!/usr/bin/env node
// Python for apps/ml, without touching the system Python.
//   node tools/dev/ml.mjs setup | test | dev | build
// uv (repo copy in .tools/uv, or uv on PATH) provides Python 3.14 in .tools/python
// and installs the exact versions in apps/ml/requirements.lock.
// The environment itself is made with Python's own `venv` module: its launcher is
// signed, while uv's launcher is not and some security software blocks it.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ml = path.join(root, "apps", "ml");
const win = process.platform === "win32";
const tools = path.join(root, ".tools");
const env = {
  ...process.env,
  UV_PYTHON_INSTALL_DIR: path.join(tools, "python"),
  UV_CACHE_DIR: path.join(tools, "uv-cache"),
  UV_PYTHON_PREFERENCE: "only-managed",
};
const localUv = path.join(tools, "uv", win ? "uv.exe" : "uv");
const uv = existsSync(localUv) ? localUv : "uv";
const venvPy = path.join(ml, ".venv", win ? "Scripts/python.exe" : "bin/python");

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: ml, env, stdio: "inherit" });
  if (r.error) throw r.error;
  if (r.status) process.exit(r.status);
}

function setup() {
  run(uv, ["python", "install", "3.14"]);
  const base = execFileSync(uv, ["python", "find", "3.14"], { env, encoding: "utf8" }).trim();
  if (!existsSync(venvPy)) run(base, ["-m", "venv", ".venv"]);
  run(uv, ["pip", "sync", "requirements.lock", "--python", venvPy]);
}

const need = () => { if (!existsSync(venvPy)) setup(); };
const cmd = process.argv[2];
if (cmd === "setup") setup();
else if (cmd === "lock") run(uv, ["pip", "compile", "requirements-dev.txt", "requirements-build.txt", "-o", "requirements.lock", "--python-version", "3.14"]);
else if (cmd === "test") { need(); run(venvPy, ["-m", "pytest", "-q"]); }
else if (cmd === "dev") { need(); run(venvPy, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--reload"]); }
else if (cmd === "build") {
  need();
  run(venvPy, ["-m", "PyInstaller", "--onedir", "--noconfirm", "--log-level", "WARN", "--name", "persfin-ml",
    "--collect-all", "sklearn", "--collect-all", "statsmodels", "--collect-all", "scipy", "--collect-all", "pandas", "main.py"]);
} else {
  console.log("usage: node tools/dev/ml.mjs setup | lock | test | dev | build");
  process.exit(cmd ? 1 : 0);
}
