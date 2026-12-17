// The desktop app (apps/desktop) tells the portal, through its preload script,
// where its built-in finance app runs and which data folder it uses.
// In a browser this is undefined.
export type DesktopInfo = { financeAppUrl: string; dataDir: string };

export const desktop: DesktopInfo | undefined =
  (globalThis as { myPortalDesktop?: DesktopInfo }).myPortalDesktop;

function onThisComputer(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}

/**
 * The finance app address to use.
 * Browser: the address saved in portal.json, else the development default.
 * Desktop: the app's own built-in finance app, unless portal.json points at
 * another computer (a hosted copy). A saved address on this computer means the
 * development server, which is not running when the desktop app is.
 */
export function financeAppUrl(saved: string | undefined, fallback: string, info: DesktopInfo | undefined = desktop): string {
  if (info && (!saved || onThisComputer(saved))) return info.financeAppUrl;
  return saved || fallback;
}
