import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { connectSqlite } from "./sqlite/driver";

/**
 * Which database the server uses.
 *
 * - **SQLite** (a single file, Node's built-in node:sqlite) for local
 *   development and the desktop app. The default whenever MONGO_URI is unset.
 *   The file is DESKTOP_DB_PATH (set by the Electron shell), else
 *   FINANCE_DB_PATH (set by `npm run dev`), else finance.db in the portal's
 *   data folder (PORTAL_DATA_DIR, or MyPortalData in your home folder).
 * - **MongoDB** for the hosted web version: MONGO_URI is set (Render, Atlas).
 *
 * DB_KIND=sqlite|mongo overrides the choice. A production server that is not
 * the desktop app must say which it wants, so a missing MONGO_URI on the host
 * fails the deploy loudly instead of quietly writing to a local file.
 */
export type DbChoice = { kind: "sqlite"; file: string } | { kind: "mongo"; uri: string };

export function chooseDatabase(env: NodeJS.ProcessEnv = process.env): DbChoice {
  const kind = env.DB_KIND?.trim().toLowerCase();
  if (kind && kind !== "sqlite" && kind !== "mongo") throw new Error(`DB_KIND must be "sqlite" or "mongo", not "${env.DB_KIND}"`);
  const desktop = env.DESKTOP_DB_PATH;

  if (kind === "mongo" || (!kind && !desktop && env.MONGO_URI)) {
    if (!env.MONGO_URI) throw new Error("DB_KIND=mongo needs MONGO_URI");
    return { kind: "mongo", uri: env.MONGO_URI };
  }
  if (env.NODE_ENV === "production" && !desktop && kind !== "sqlite") {
    throw new Error("No database configured for production: set MONGO_URI for the hosted version, or DB_KIND=sqlite to use a local file.");
  }
  const dataDir = env.PORTAL_DATA_DIR || path.join(os.homedir(), "MyPortalData");
  return { kind: "sqlite", file: desktop || env.FINANCE_DB_PATH || path.join(dataDir, "finance.db") };
}

/** A connection string with any password hidden, for logs. */
export function redactUri(uri: string): string {
  return uri.replace(/\/\/([^:/@]+):[^@]*@/, "//$1:***@");
}

/** Connects Mongoose to the chosen database and says which one in the log. */
export async function connectToDatabase(choice: DbChoice = chooseDatabase()): Promise<DbChoice> {
  if (choice.kind === "sqlite") {
    if (choice.file !== ":memory:") mkdirSync(path.dirname(choice.file), { recursive: true });
    await connectSqlite(choice.file);
    console.log(`Database: SQLite (${choice.file})`);
  } else {
    await mongoose.connect(choice.uri, { serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000 });
    console.log(`Database: MongoDB (${redactUri(choice.uri)})`);
  }
  return choice;
}
