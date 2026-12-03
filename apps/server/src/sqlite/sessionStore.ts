// express-session store in the same SQLite file as the data, used when the
// server runs on SQLite (local development and the desktop app). The hosted
// web version keeps connect-mongo.
import session from "express-session";
import type { DatabaseSync } from "node:sqlite";

export class SqliteSessionStore extends session.Store {
  private timer: NodeJS.Timeout;

  constructor(private db: DatabaseSync, private ttlSeconds: number) {
    super();
    db.exec("CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL)");
    db.exec("CREATE INDEX IF NOT EXISTS sessions_expires ON sessions (expires)");
    this.prune();
    this.timer = setInterval(() => this.prune(), 15 * 60 * 1000);
    this.timer.unref();
  }

  private expiry(sess: session.SessionData): number {
    const e = sess?.cookie?.expires;
    return e ? new Date(e).getTime() : Date.now() + this.ttlSeconds * 1000;
  }

  private prune() {
    if (this.db.isOpen) this.db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
  }

  private safely<T>(cb: ((err: any, v?: T) => void) | undefined, fn: () => T) {
    let value: T;
    try { value = fn(); } catch (err) { cb?.(err); return; }
    cb?.(null, value);
  }

  get(sid: string, cb: (err: any, s?: session.SessionData | null) => void) {
    this.safely(cb, () => {
      const row = this.db.prepare("SELECT data, expires FROM sessions WHERE sid = ?").get(sid) as { data: string; expires: number } | undefined;
      if (!row || row.expires <= Date.now()) return null;
      return JSON.parse(row.data);
    });
  }

  set(sid: string, sess: session.SessionData, cb?: (err?: any) => void) {
    this.safely(cb, () => {
      this.db.prepare("INSERT INTO sessions (sid, expires, data) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET expires = excluded.expires, data = excluded.data")
        .run(sid, this.expiry(sess), JSON.stringify(sess));
    });
  }

  touch(sid: string, sess: session.SessionData, cb?: () => void) {
    this.safely(cb, () => { this.db.prepare("UPDATE sessions SET expires = ? WHERE sid = ?").run(this.expiry(sess), sid); });
  }

  destroy(sid: string, cb?: (err?: any) => void) {
    this.safely(cb, () => { this.db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid); });
  }

  clear(cb?: (err?: any) => void) {
    this.safely(cb, () => { this.db.exec("DELETE FROM sessions"); });
  }

  length(cb: (err: any, length?: number) => void) {
    this.safely(cb, () => (this.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE expires > ?").get(Date.now()) as { n: number }).n);
  }

  close() { clearInterval(this.timer); }
}
