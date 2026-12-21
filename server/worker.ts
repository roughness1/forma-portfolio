import type { D1Database } from '@cloudflare/workers-types'
import { api, type Config, type Store } from './api'
const stores = new WeakMap<D1Database, Store>()
export default {
  fetch(request: Request, env: Config & { DB: D1Database }) {
    const db = env.DB
    const store: Store = stores.get(db) ?? {
      async all<T>(sql: string, ...args: (string | number | null)[]) {
        return (
          await db
            .prepare(sql)
            .bind(...args)
            .all<T>()
        ).results
      },
      async run(sql, ...args) {
        return (
          await db
            .prepare(sql)
            .bind(...args)
            .run()
        ).meta.changes
      },
    }
    stores.set(db, store)
    return api(request, env, store)
  },
}
