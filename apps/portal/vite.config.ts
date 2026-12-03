/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { localDataPlugin } from "./localData";

// Content Security Policy for built pages. Development skips it because Vite's
// hot reload injects an inline script.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "frame-src http://localhost:* http://127.0.0.1:* https:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

const csp = (): Plugin => ({
  name: "my-portal-csp",
  apply: "build",
  transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" }],
});

// Ports can be moved with PORTAL_PORT / FINANCE_API_PORT / FINANCE_WEB_PORT (tools/dev/run-dev.mjs).
const portalPort = Number(process.env.PORTAL_PORT || 5174);
const apiTarget = `http://localhost:${Number(process.env.FINANCE_API_PORT || 3000)}`;
const financeAppUrl = `http://localhost:${Number(process.env.FINANCE_WEB_PORT || 5173)}`;

export default defineConfig({
  plugins: [react(), localDataPlugin(), csp()],
  // "public" under `npm run dev:public`: the portal then labels itself as the sample-data preview.
  define: {
    __PORTAL_PROFILE__: JSON.stringify(process.env.PORTAL_PROFILE || "personal"),
    // Where the full finance app runs when your settings do not say otherwise.
    __FINANCE_APP_URL__: JSON.stringify(financeAppUrl),
  },
  resolve: {
    alias: {
      "@my-portal/core": path.resolve(__dirname, "../../libs/core/src/index.ts"),
      "@my-portal/ui-tokens/tokens.css": path.resolve(__dirname, "../../libs/ui-tokens/src/tokens.css"),
    },
  },
  server: {
    // localhost (not 127.0.0.1) so the finance session cookie set on localhost:5173 is shared.
    host: "localhost",
    port: portalPort,
    strictPort: true,
    fs: { allow: [path.resolve(__dirname, "../..")] },
    // The finance API, through the same origin so its session cookie is sent.
    proxy: { "/api": { target: apiTarget, changeOrigin: false } },
  },
  preview: { host: "localhost", port: 4174, strictPort: true, proxy: { "/api": { target: apiTarget } } },
  test: { environment: "node", include: ["src/**/*.test.ts", "src/**/*.test.tsx", "localData.test.ts"] },
});
