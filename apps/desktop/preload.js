// Preload for the desktop window.
//
// On Windows, Electron's built-in window.alert/confirm leave the page unable
// to take keyboard focus after they close: text fields show no cursor and
// ignore typing until the window is minimized and restored. This exposes
// replacements that show the dialog from the main process instead (see the
// "persfin:dialog" handler in main.js), which then gives focus back to the
// page. web/src/main.tsx swaps them in for window.alert/confirm at startup.
//
// It also tells My Portal it is running in the desktop app: where the
// built-in finance app is and which data folder is in use
// (portal/src/lib/desktop.ts).
const { contextBridge, ipcRenderer } = require("electron");

const show = (kind, message) =>
  ipcRenderer.sendSync("persfin:dialog", { kind, message: message == null ? "" : String(message) });

contextBridge.exposeInMainWorld("persfinDesktop", {
  alert: message => {
    show("alert", message);
  },
  confirm: message => show("confirm", message) === true,
});

const config = ipcRenderer.sendSync("my-portal:config");
if (config) {
  contextBridge.exposeInMainWorld("myPortalDesktop", {
    financeAppUrl: String(config.financeAppUrl),
    dataDir: String(config.dataDir),
  });
}
