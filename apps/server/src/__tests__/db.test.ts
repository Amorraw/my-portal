import { chooseDatabase, redactUri } from "../db";

describe("chooseDatabase", () => {
  it("uses SQLite in the portal's data folder when nothing is set", () => {
    const c = chooseDatabase({ PORTAL_DATA_DIR: "/data/me" });
    expect(c).toEqual({ kind: "sqlite", file: require("path").join("/data/me", "finance.db") });
  });

  it("prefers the desktop path, then FINANCE_DB_PATH", () => {
    expect(chooseDatabase({ DESKTOP_DB_PATH: "/app/finance.db", FINANCE_DB_PATH: "/x.db", MONGO_URI: "mongodb://h/db" }))
      .toEqual({ kind: "sqlite", file: "/app/finance.db" });
    expect(chooseDatabase({ FINANCE_DB_PATH: "/x.db" })).toEqual({ kind: "sqlite", file: "/x.db" });
  });

  it("uses MongoDB when MONGO_URI is set (the hosted web version)", () => {
    expect(chooseDatabase({ MONGO_URI: "mongodb+srv://u:p@cluster0.example.mongodb.net/persfin", NODE_ENV: "production" }))
      .toEqual({ kind: "mongo", uri: "mongodb+srv://u:p@cluster0.example.mongodb.net/persfin" });
  });

  it("lets DB_KIND override, and refuses nonsense", () => {
    expect(chooseDatabase({ DB_KIND: "sqlite", MONGO_URI: "mongodb://h/db", FINANCE_DB_PATH: "/x.db" }).kind).toBe("sqlite");
    expect(() => chooseDatabase({ DB_KIND: "mongo" })).toThrow(/MONGO_URI/);
    expect(() => chooseDatabase({ DB_KIND: "postgres" })).toThrow(/DB_KIND/);
  });

  it("refuses to fall back to a local file on a production host", () => {
    expect(() => chooseDatabase({ NODE_ENV: "production" })).toThrow(/No database configured/);
    expect(chooseDatabase({ NODE_ENV: "production", DESKTOP_DB_PATH: "/app/finance.db" }).kind).toBe("sqlite");
    expect(chooseDatabase({ NODE_ENV: "production", DB_KIND: "sqlite", FINANCE_DB_PATH: "/x.db" }).kind).toBe("sqlite");
  });

  it("hides passwords in logged connection strings", () => {
    expect(redactUri("mongodb+srv://user:secret@host/db")).toBe("mongodb+srv://user:***@host/db");
  });
});
