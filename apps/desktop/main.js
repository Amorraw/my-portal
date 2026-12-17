// Electron main process for the My Portal desktop app.
//
// Starts three child processes, then opens a window on My Portal:
//   - the finance API (server/dist/index.js) on Electron's own Node
//     (ELECTRON_RUN_AS_NODE: no system Node.js install required), which also
//     serves the full finance app (web/dist) on its own port;
//   - the ML service on a bundled, signed Python;
//   - portal-server.js, which serves the built portal (portal/dist), your
//     local files (/local/*.json) and passes /api through to the finance API.
//
// Your data is NOT copied into the app. It is read and written where it
// already is: the same data folder `npm run dev` uses (PORTAL_DATA_DIR, else
// "dataDir" in desktop-settings.json, else MyPortalData in your home folder).
// That holds portal.json, projects.json, ideas.json and finance.db (SQLite,
// through the node:sqlite module built into Electron's Node).
// App-private things (generated secrets, saved ports) stay in Electron's
// user-data folder.
const { app, BrowserWindow, dialog, ipcMain, net: electronNet } = require("electron");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const net = require("net");
const os = require("os");

const isPackaged = app.isPackaged;
const resourcesPath = isPackaged ? process.resourcesPath : path.join(__dirname, "..");

const SERVER_ENTRY = isPackaged
  ? path.join(resourcesPath, "server", "dist", "index.js")
  : path.join(__dirname, "..", "server", "dist", "index.js");

// The ML service runs on a bundled copy of the signed Python 3.14, built by
// `node tools/dev/ml.mjs build` into apps/ml/dist/persfin-ml (python/ plus
// main.py). A PyInstaller exe was used before; it is unsigned, and some
// security software blocks unsigned programs outright.
const ML_DIR = isPackaged
  ? path.join(resourcesPath, "ml")
  : path.join(__dirname, "..", "ml", "dist", "persfin-ml");
const ML_PYTHON = path.join(ML_DIR, "python", process.platform === "win32" ? "python.exe" : "bin/python3");

const PORTAL_SERVER = isPackaged
  ? path.join(resourcesPath, "portal-server.js")
  : path.join(__dirname, "portal-server.js");
const PORTAL_DIST = isPackaged
  ? path.join(resourcesPath, "portal", "dist")
  : path.join(__dirname, "..", "portal", "dist");

const userDataDir = app.getPath("userData");
const secretsPath = path.join(userDataDir, "secrets.json");
// Non-secret launch settings (kept out of secrets.json, whose contents are all
// passed to the server as environment variables).
const settingsPath = path.join(userDataDir, "desktop-settings.json");

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  } catch {
    return {}; // First launch, or an unreadable file: start fresh.
  }
}

// Where your data lives. A pointer only: nothing is copied.
const dataDir = path.resolve(
  process.env.PORTAL_DATA_DIR || readSettings().dataDir || path.join(os.homedir(), "MyPortalData")
);
const dbPath = path.join(dataDir, "finance.db");

let serverProcess = null;
let mlProcess = null;
let portalProcess = null;
let mainWindow = null;
let desktopConfig = null;

// Every secret the server (and ML service) needs in production mode. The
// server refuses to start without SESSION_SECRET, ENCRYPTION_KEY and
// ALTCHA_HMAC_KEY (server/src/config.ts); ML_API_KEY is shared by both
// children so the ML service only answers the local server, as on Render.
const SECRET_GENERATORS = {
  SESSION_SECRET: () => crypto.randomBytes(32).toString("hex"),
  SETUP_SECRET: () => crypto.randomBytes(32).toString("hex"),
  ENCRYPTION_KEY: () => crypto.randomBytes(32).toString("base64"),
  ALTCHA_HMAC_KEY: () => crypto.randomBytes(32).toString("hex"),
  ML_API_KEY: () => crypto.randomBytes(32).toString("hex"),
};

// Any other entry in secrets.json is passed to the server too. That is how the
// optional in-app assistant gets its key: add "ANTHROPIC_API_KEY": "sk-ant-..."
// to the file (or set it as a Windows user environment variable) and restart.
// Without it the assistant shows "not set up" and everything else works.
//
// Stable across restarts: regenerating these on every launch would silently
// invalidate old sessions and make previously-encrypted Plaid tokens
// undecryptable, so generate once and persist to disk. An install made by an
// older version keeps its existing values and only gains the keys it lacks.
function loadOrCreateSecrets() {
  const secrets = fs.existsSync(secretsPath)
    ? JSON.parse(fs.readFileSync(secretsPath, "utf8"))
    : {};
  let changed = false;
  for (const [name, generate] of Object.entries(SECRET_GENERATORS)) {
    if (!secrets[name]) {
      secrets[name] = generate();
      changed = true;
    }
  }
  if (changed) {
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(secretsPath, JSON.stringify(secrets, null, 2), { mode: 0o600 });
  }
  return secrets;
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.listen(port, "127.0.0.1", () => srv.close(() => resolve(true)));
  });
}

// Pages' origins are http://127.0.0.1:<port>, and the browser keeps
// localStorage per origin, so a new random port every launch silently wiped
// everything pages save there (Credit Score Optimizer accounts, theme, import
// preferences). Reuse the first port picked; take a new one only if it is busy.
// key: "appPort" (finance server and app) or "portalPort" (My Portal).
async function pickPort(key) {
  const saved = Number(readSettings()[key]);
  if (Number.isInteger(saved) && saved > 1024 && saved < 65536 && (await isPortFree(saved))) return saved;
  if (saved) console.warn(`[main] saved ${key} ${saved} is busy; using a new one (pages' saved browser data will not show this time)`);
  const port = await findFreePort();
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(settingsPath, JSON.stringify({ ...readSettings(), [key]: port }, null, 2));
  } catch (err) {
    console.warn(`[main] could not save ${key}:`, err.message);
  }
  return port;
}

// Uses Electron's own net module (Chromium's network stack) rather than
// Node's http — Node's http client can fail to reach 127.0.0.1 from
// Electron's main process in some environments/sandboxes even though the
// target port is genuinely open, while electron.net does not have that issue.
function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let attempts = 0;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      attempts++;
      const req = electronNet.request({ method: "GET", url });
      req.on("response", (res) => {
        console.log(`[main] waitForHttp ${url} -> ${res.statusCode} after ${attempts} attempts`);
        res.on("data", () => {});
        resolve();
      });
      req.on("error", (err) => {
        if (attempts <= 3 || attempts % 10 === 0) console.log(`[main] waitForHttp ${url} attempt ${attempts} error: ${err.message}`);
        if (Date.now() > deadline) reject(new Error(`Timed out waiting for ${url} after ${attempts} attempts`));
        else setTimeout(attempt, 300);
      });
      req.end();
    };
    attempt();
  });
}

async function startMlService(secrets) {
  const mlPort = await findFreePort();
  console.log(`[main] spawning ML service: ${ML_PYTHON} on port ${mlPort}`);
  mlProcess = spawn(ML_PYTHON, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(mlPort)], {
    cwd: ML_DIR,
    env: { ...process.env, PYTHONNOUSERSITE: "1", ML_API_KEY: secrets.ML_API_KEY },
    stdio: "pipe",
  });
  mlProcess.on("error", (err) => console.error(`[ml] spawn error:`, err));
  mlProcess.on("exit", (code, signal) => console.error(`[ml] exited (code=${code}, signal=${signal})`));
  mlProcess.stdout.on("data", (d) => console.log(`[ml] ${d}`.trim()));
  mlProcess.stderr.on("data", (d) => console.error(`[ml] ${d}`.trim()));
  // Antivirus often subjects newly installed files and their DLLs to
  // real-time scanning on first launch, which can make individual connection
  // attempts take seconds rather than failing instantly, so a generous
  // timeout avoids a false failure.
  await waitForHttp(`http://127.0.0.1:${mlPort}/health`, 180000);
  return mlPort;
}

async function startServer(mlPort, secrets, appPort, portalPort) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  serverProcess = spawn(
    process.execPath,
    [SERVER_ENTRY],
    {
      cwd: path.dirname(SERVER_ENTRY),
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        NODE_ENV: "production",
        PORT: String(appPort),
        DESKTOP_DB_PATH: dbPath,
        PORTAL_DATA_DIR: dataDir,
        ML_SERVICE_URL: `http://127.0.0.1:${mlPort}`,
        APP_URL: `http://127.0.0.1:${appPort}`,
        // My Portal's origin, which reaches /api through portal-server.js.
        FRONTEND_URL: `http://127.0.0.1:${portalPort}`,
        // As under `npm run dev`: the one local account, signed in
        // automatically, listening on 127.0.0.1 only (server/src/utils/localDemo.ts).
        // Without it the window would show a sign-in page for an account
        // whose password is random and never shown.
        LOCAL_DEMO: "1",
        ...secrets,
      },
      stdio: "pipe",
    }
  );
  serverProcess.on("error", (err) => console.error(`[server] spawn error:`, err));
  serverProcess.on("exit", (code, signal) => console.error(`[server] exited (code=${code}, signal=${signal})`));
  serverProcess.stdout.on("data", (d) => console.log(`[server] ${d}`.trim()));
  serverProcess.stderr.on("data", (d) => console.error(`[server] ${d}`.trim()));
  console.log(`[main] spawning server: ${SERVER_ENTRY} on port ${appPort}, cwd=${path.dirname(SERVER_ENTRY)}`);
  await waitForHttp(`http://127.0.0.1:${appPort}/`, 120000);
  return appPort;
}

async function startPortal(appPort, portalPort) {
  portalProcess = spawn(process.execPath, [PORTAL_SERVER], {
    cwd: path.dirname(PORTAL_SERVER),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PORTAL_PORT: String(portalPort),
      PORTAL_DATA_DIR: dataDir,
      PORTAL_DIST: PORTAL_DIST,
      FINANCE_API_URL: `http://127.0.0.1:${appPort}`,
    },
    stdio: "pipe",
  });
  portalProcess.on("error", (err) => console.error(`[portal] spawn error:`, err));
  portalProcess.on("exit", (code, signal) => console.error(`[portal] exited (code=${code}, signal=${signal})`));
  portalProcess.stdout.on("data", (d) => console.log(`[portal] ${d}`.trim()));
  portalProcess.stderr.on("data", (d) => console.error(`[portal] ${d}`.trim()));
  console.log(`[main] spawning portal: ${PORTAL_SERVER} on port ${portalPort}`);
  await waitForHttp(`http://127.0.0.1:${portalPort}/`, 60000);
}

function stopChildren() {
  for (const proc of [serverProcess, mlProcess, portalProcess]) {
    if (proc && !proc.killed) proc.kill();
  }
}

async function createWindow() {
  try {
    console.log(`[main] data folder: ${dataDir}`);
    const secrets = loadOrCreateSecrets();
    const appPort = await pickPort("appPort");
    const portalPort = await pickPort("portalPort");
    const mlPort = await startMlService(secrets);
    await startServer(mlPort, secrets, appPort, portalPort);
    await startPortal(appPort, portalPort);

    mainWindow = new BrowserWindow({
      width: 1360,
      height: 900,
      title: "My Portal",
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        // Also in the embedded finance app (an iframe), for its alert/confirm.
        nodeIntegrationInSubFrames: true,
        preload: path.join(__dirname, "preload.js"),
      },
    });
    // Read by preload.js ("my-portal:config"): where the portal finds the
    // built-in finance app, and the data folder to show in Sources & settings.
    desktopConfig = { financeAppUrl: `http://127.0.0.1:${appPort}/`, dataDir };
    await mainWindow.loadURL(`http://127.0.0.1:${portalPort}/`);
  } catch (err) {
    console.error("Startup failed:", err);
    dialog.showErrorBox(
      "My Portal failed to start",
      `The app's background services didn't start correctly:\n\n${err.message}\n\n` +
        `Data folder: ${dataDir}\n\n` +
        `If this is the first time you've run My Portal, your antivirus may be scanning the ` +
        `newly-installed files and slowing this down — try running it again, and consider ` +
        `adding an exclusion for the install folder if this keeps happening.`
    );
    app.quit();
  }
}

ipcMain.on("my-portal:config", (event) => {
  event.returnValue = desktopConfig;
});

// The page's alert/confirm, routed here by preload.js. A native message box
// owned by the window, followed by an explicit focus, avoids Electron's
// built-in dialogs leaving text fields unable to take typing on Windows.
ipcMain.on("persfin:dialog", (event, { kind, message }) => {
  const owner = BrowserWindow.fromWebContents(event.sender);
  const isConfirm = kind === "confirm";
  const options = {
    type: isConfirm ? "question" : "info",
    title: "My Portal",
    message: String(message ?? ""),
    buttons: isConfirm ? ["OK", "Cancel"] : ["OK"],
    defaultId: 0,
    cancelId: isConfirm ? 1 : 0,
    noLink: true,
  };
  const choice = owner ? dialog.showMessageBoxSync(owner, options) : dialog.showMessageBoxSync(options);
  if (owner && !owner.isDestroyed()) {
    owner.focus();
    owner.webContents.focus();
  }
  event.returnValue = isConfirm ? choice === 0 : undefined;
});

// One copy at a time: a second launch brings the open window forward instead
// of starting a second set of servers on the same data.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(createWindow);
}

app.on("window-all-closed", () => {
  stopChildren();
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", stopChildren);
