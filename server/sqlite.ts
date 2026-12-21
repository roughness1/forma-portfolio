import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import type { Store } from './api'
export function sqlite(path = ':memory:'): Store {
  const db = new DatabaseSync(path)
  db.exec('CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)')
  for (const name of readdirSync('migrations')
    .filter((x) => x.endsWith('.sql'))
    .sort()) {
    if (db.prepare('SELECT 1 FROM migrations WHERE name=?').get(name)) continue
    db.exec('BEGIN')
    db.exec(readFileSync('migrations/' + name, 'utf8'))
    db.prepare('INSERT INTO migrations VALUES(?)').run(name)
    db.exec('COMMIT')
  }
  return {
    async all<T>(query: string, ...args: (string | number | null)[]) {
      return db.prepare(query).all(...args) as T[]
    },
    async run(query, ...args) {
      return Number(db.prepare(query).run(...args).changes)
    },
  }
}
