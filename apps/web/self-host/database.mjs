import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

// Only implement the D1 operations used by the shared provider.
export function openDatabase(path) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  transaction(() => {
    db.exec("CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)");
    const directory = new URL("../migrations/", import.meta.url);
    for (const file of readdirSync(directory).sort()) {
      if (
        !file.endsWith(".sql") ||
        db.prepare("SELECT 1 FROM migrations WHERE name=?").get(file)
      ) {
        continue;
      }
      db.exec(readFileSync(new URL(file, directory), "utf8"));
      db.prepare("INSERT INTO migrations VALUES(?)").run(file);
    }
  });
  function prepare(query, ...values) {
    const stmt = db.prepare(query);
    return {
      all: () => ({ results: stmt.all(...values) }),
      bind: (...params) => prepare(query, ...params),
      first(column) {
        const row = stmt.get(...values);
        if (!row) {
          return null;
        }
        return column ? row[column] : row;
      },
      run: () => ({ meta: stmt.run(...values) }),
    };
  }
  return {
    batch: (statements) => transaction(() => statements.map((s) => s.run())),
    close: () => db.close(),
    prepare,
  };
}
