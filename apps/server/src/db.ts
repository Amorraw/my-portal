import mongoose from "mongoose";

let memoryServer: any;

// The embedded Mongo runs as a one-member replica set rather than a standalone
// server: multi-document transactions (utils/ledger.ts) only work on a replica
// set, and Atlas already is one. Same name every launch so an existing desktop
// data directory keeps its configuration.
const EMBEDDED_REPL_SET = "persfin";

/**
 * Starts the embedded mongod as a single-member replica set and waits until
 * it accepts writes. Returns a direct-connection URI to it.
 *
 * mongodb-memory-server's own MongoMemoryReplSet can't be used for the
 * persistent desktop database: on a restart it re-applies the stored replica
 * set config, whose member address carries the PREVIOUS launch's random port,
 * so the node never becomes primary. Here the member address is rewritten to
 * this launch's port whenever it differs. A data directory created by an
 * older, standalone build is initiated on first start, keeping its data.
 */
export async function startEmbeddedMongo(
    opts: { dbPath?: string; launchTimeout?: number; args?: string[] } = {},
): Promise<{ uri: string; server: any }> {
    const { MongoMemoryServer } = require("mongodb-memory-server");
    const server = await MongoMemoryServer.create({
        instance: {
            replSet: EMBEDDED_REPL_SET,
            ...(opts.dbPath ? { dbPath: opts.dbPath, storageEngine: "wiredTiger" } : {}),
            launchTimeout: opts.launchTimeout ?? 30000,
            ...(opts.args ? { args: opts.args } : {}),
        },
    });
    const host = `127.0.0.1:${server.instanceInfo.port}`;
    const uri = `mongodb://${host}/?directConnection=true`;
    const withAdmin = async <T>(fn: (admin: any) => Promise<T>): Promise<T> => {
        const client = await mongoose.mongo.MongoClient.connect(uri, { serverSelectionTimeoutMS: 2000 });
        try { return await fn(client.db("admin")); } finally { await client.close().catch(() => {}); }
    };

    // One step towards "writable primary"; repeated until it gets there. A
    // restarted node loads its stored config, finds its old address in it and
    // drops every connection as it marks itself REMOVED, so any step can fail
    // on the network and simply runs again.
    const step = (admin: any) => (async () => {
        if ((await admin.command({ hello: 1 })).isWritablePrimary) return true;
        const status = await admin.command({ replSetGetStatus: 1 }).catch((err: any) => err);
        if (status?.codeName === "NotYetInitialized") {
            await admin.command({ replSetInitiate: { _id: EMBEDDED_REPL_SET, members: [{ _id: 0, host }] } });
        } else if (status instanceof Error && (status as any).codeName !== "InvalidReplicaSetConfig") {
            throw status;
        } else {
            const { config } = await admin.command({ replSetGetConfig: 1 });
            if (config.members.length !== 1 || config.members[0].host !== host) {
                config.members = [{ ...config.members[0], host }];
                config.version += 1;
                await admin.command({ replSetReconfig: config, force: true });
            }
        }
        return false;
    })();

    const deadline = Date.now() + (opts.launchTimeout ?? 30000);
    for (;;) {
        try {
            if (await withAdmin(step)) break;
        } catch (err) {
            const transient = err instanceof mongoose.mongo.MongoNetworkError
                || err instanceof mongoose.mongo.MongoServerSelectionError;
            if (!transient || Date.now() > deadline) throw err;
        }
        if (Date.now() > deadline) throw new Error("Embedded Mongo did not become primary in time");
        await new Promise((r) => setTimeout(r, 200));
    }
    return { uri, server };
}

function isProduction(): boolean {
    return process.env.NODE_ENV === "production";
}

export function getMongoCandidates(uri?: string): string[] {
    // The local-Mongo candidate only makes sense on a dev machine — a
    // production container has no local Mongo to fall back to, so trying it
    // just wastes a connection timeout on every startup.
    const raw = [uri, process.env.MONGO_URI, ...(isProduction() ? [] : ["mongodb://127.0.0.1:27017/persfin"])];
    return Array.from(new Set(raw.filter(Boolean))) as string[];
}

/**
 * Connects mongoose to the first reachable candidate URI. Returns the URI
 * that was actually connected to (callers that need to point other Mongo
 * clients, e.g. the session store, at the same database must use this return
 * value rather than re-reading the original config).
 *
 * In development, falls back to an embedded in-memory Mongo instance if
 * nothing else is reachable — convenient when neither a local nor an Atlas
 * Mongo is reachable from the dev machine. That fallback is deliberately
 * disabled in production: a real connection failure there throws instead, so
 * a misconfigured MONGO_URI fails the deploy loudly rather than silently
 * running the live app on data that vanishes on every restart.
 *
 * Desktop-app builds are a third case, distinct from both: DESKTOP_DB_PATH
 * (set only by the Electron shell, never by Render) signals that the embedded
 * Mongo *is* the intended database, not a fallback — so it runs against a
 * fixed, persistent data directory (survives app restarts) using a bundled
 * mongod binary (MONGOMS_SYSTEM_BINARY, read directly by mongodb-memory-server
 * — no download, no internet needed). Checked first so it's unaffected by,
 * and doesn't weaken, the production guard below.
 */
export async function connectToDatabase(uri?: string): Promise<string> {
    if (process.env.DESKTOP_DB_PATH) {
        const embedded = await startEmbeddedMongo({ dbPath: process.env.DESKTOP_DB_PATH });
        memoryServer = embedded.server;
        const desktopUri = embedded.uri;
        await mongoose.connect(desktopUri, { serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000 });
        console.log(`Mongo connected via persistent desktop instance ${desktopUri} (data: ${process.env.DESKTOP_DB_PATH})`);
        return desktopUri;
    }

    const candidates = getMongoCandidates(uri);

    for (const candidate of candidates) {
        try {
            await mongoose.connect(candidate, {
                serverSelectionTimeoutMS: 1500,
                connectTimeoutMS: 1500,
            });
            console.log(`Mongo connected via ${candidate}`);
            return candidate;
        } catch (error) {
            console.warn(`Mongo connection failed for ${candidate}:`, error);
        }
    }

    if (isProduction()) {
        throw new Error(
            `Unable to connect to Mongo in production: all candidates failed (${candidates.join(", ") || "none configured"}). ` +
            `Check the MONGO_URI environment variable and Atlas network access — the embedded in-memory fallback is disabled in production.`
        );
    }

    try {
        const embedded = await startEmbeddedMongo();
        memoryServer = embedded.server;
        const localUri = embedded.uri;
        await mongoose.connect(localUri, {
            serverSelectionTimeoutMS: 5000,
            connectTimeoutMS: 5000,
        });
        console.log(`Mongo connected via embedded local server ${localUri}`);
        return localUri;
    } catch (error) {
        throw new Error(`Unable to connect to Mongo: all candidates and the embedded fallback failed (${error})`);
    }
}
