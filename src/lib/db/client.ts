import { getPool } from "./pool";
import { QueryBuilder, type Executor } from "./query";

export type DbRole = "authenticated" | "service_role" | "anon";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs each statement in its own short transaction as the right Postgres
 * role, with the caller's id exposed to row-level-security policies through
 * auth.uid(). This is what keeps the tenant boundary inside the database,
 * exactly as it was before.
 */
export type DbTransaction = Executor & { from(table: string): QueryBuilder };

export class DbClient implements Executor {
  /** Only set from a server-verified session, never from request parameters. */
  activeShopId: string | null = null;

  constructor(public role: DbRole, public userId: string | null = null) {}

  from(table: string) {
    return new QueryBuilder(this, table);
  }

  run(sql: string, params: unknown[]): Promise<Record<string, any>[]> {
    return this.withTransaction(db => db.run(sql, params));
  }

  async withTransaction<T>(work: (db: DbTransaction) => Promise<T>): Promise<T> {
    let role = this.role;
    let uid = "";
    let activeShop = "";
    if (role === "authenticated") {
      if (this.userId && UUID.test(this.userId)) {
        uid = this.userId;
        if (this.activeShopId && UUID.test(this.activeShopId)) activeShop = this.activeShopId;
      } else role = "anon";
    }
    const client = await getPool().connect();
    try {
      // role is one of three fixed names; uid is validated as a UUID above.
      await client.query(`begin; set local role ${role}; select set_config('app.user_id', '${uid}', true)`);
      // The value is transaction-local and cannot leak through pooled connections.
      // Existing RLS still uses profiles.shop_id until the complete policy migration.
      await client.query("select set_config('app.active_shop_id', $1, true)", [activeShop]);
      const executor: Executor = { run: async (sql, params) => (await client.query(sql, params as any[])).rows };
      const result = await work({ ...executor, from: (table) => new QueryBuilder(executor, table) });
      await client.query("commit");
      return result;
    } catch (e) {
      await client.query("rollback").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
}
