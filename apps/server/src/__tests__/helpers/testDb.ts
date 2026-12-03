// The database a test file runs against: SQLite in memory by default (the
// backend local development and the desktop app use), or a throwaway MongoDB
// with TEST_DB=mongo (the hosted web version's backend). `npm test` runs the
// first, `npm run test:mongo` the second; both must pass.
import mongoose from "mongoose";
import { connectSqlite } from "../../sqlite/driver";

export type TestDbKind = "sqlite" | "mongo";
export const TEST_DB: TestDbKind = process.env.TEST_DB === "mongo" ? "mongo" : "sqlite";

export interface TestDb {
  kind: TestDbKind;
  stop(): Promise<void>;
}

export async function startTestDb(opts: { args?: string[] } = {}): Promise<TestDb> {
  if (TEST_DB === "mongo") {
    const { MongoMemoryServer } = require("mongodb-memory-server");
    const server = await MongoMemoryServer.create(opts.args ? { instance: { args: opts.args } } : undefined);
    await mongoose.connect(server.getUri());
    return { kind: "mongo", stop: async () => { await server.stop(); } };
  }
  await connectSqlite(":memory:");
  return { kind: "sqlite", stop: async () => { if (mongoose.connection.readyState !== 0) await mongoose.disconnect(); } };
}
