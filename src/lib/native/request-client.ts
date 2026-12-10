import "server-only";
import { DbClient } from "@/lib/db/client";
import { verifyNativeAccess } from "./authorization";

/** Internal server-only client. Never expose arbitrary SQL or table names to mobile callers.
 * Feature routes must separately enforce menu, role and plan permissions.
 */
export class NativeRequestClient extends DbClient {
  constructor(private readonly authorization: string | null) {
    super("authenticated", null);
  }

  override async run(sql: string, params: unknown[]) {
    if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") throw new Error("Native access disabled");
    const identity = await verifyNativeAccess(this.authorization);
    if (!identity) throw new Error("Native session unauthorized");
    // A fresh client per statement prevents shared mutable identity across concurrent queries.
    const db = new DbClient("authenticated", identity.userId);
    db.activeShopId = identity.shopId;
    return db.run(sql, params);
  }
}
