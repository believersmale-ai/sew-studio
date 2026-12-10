import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getPool } from "../src/lib/db/pool";
import { AppClient } from "../src/lib/db/appClient";
import { issueNativeToken } from "../src/lib/native/session-token";
import { rotateNativeRefresh, revokeNativeSession } from "../src/lib/native/session-repository";

async function main() {
  if (process.env.NATIVE_TEST_DISPOSABLE_DB !== "1") throw new Error("Disposable database required");
  const tag = randomUUID();
  const email = tag + "@example.invalid";
  const admin = new AppClient("service_role");
  const created = await admin.auth.admin.createUser({
    email, password: "Test-only-password-123!",
    provision: async (client,user) => {
      const shop = await client.query("insert into public.shops(name,slug) values ($1,$2) returning id",["Native test",tag]);
      const shopId = shop.rows[0].id;
      await client.query("insert into public.profiles(id,email,full_name,role,shop_id) values ($1,$2,$3,'madam',$4)",[user.id,email,"Native test",shopId]);
      return {userId:user.id,shopId};
    }
  });
  assert.ifError(created.error);
  const fixture = created.data.provisioned!;
  async function session(expired = false) {
    const access = issueNativeToken("access",expired ? 0 : Date.now());
    const refresh = issueNativeToken("refresh",expired ? 0 : Date.now());
    const result = await getPool().query("insert into private.native_device_sessions(user_id,shop_id,access_digest,refresh_digest,access_expires_at,refresh_expires_at) values ($1,$2,$3,$4,$5,$6) returning id",[fixture.userId,fixture.shopId,access.digest,refresh.digest,access.expiresAt,refresh.expiresAt]);
    return {id:result.rows[0].id,refresh};
  }
  const a = await session();
  const rotated = await rotateNativeRefresh(a.refresh.token);
  assert.ok(rotated);
  assert.notEqual(rotated.refreshToken,a.refresh.token);
  assert.equal(await rotateNativeRefresh(a.refresh.token),null);
  assert.equal(await rotateNativeRefresh(rotated.refreshToken),null);
  const b = await session();
  await revokeNativeSession(b.id,fixture.userId);
  assert.equal(await rotateNativeRefresh(b.refresh.token),null);
  const c = await session(true);
  assert.equal(await rotateNativeRefresh(c.refresh.token),null);
  const concurrent = await session();
  const outcomes = await Promise.all([
    rotateNativeRefresh(concurrent.refresh.token),
    rotateNativeRefresh(concurrent.refresh.token)
  ]);
  const winners = outcomes.filter(x => x !== null);
  assert.equal(winners.length,1,"Only one concurrent rotation may succeed");
  assert.equal(await rotateNativeRefresh(winners[0]!.refreshToken),null,"Replay must revoke replacement credentials");

  const isolated = await session();
  await revokeNativeSession(isolated.id,randomUUID());
  assert.ok(await rotateNativeRefresh(isolated.refresh.token),"Unrelated user cannot revoke another user's session");

  const mismatched = await session();
  const otherShop = await getPool().query("insert into public.shops(name,slug) values ($1,$2) returning id",["Other native test",randomUUID()]);
  await getPool().query("update private.native_device_sessions set shop_id=$1 where id=$2",[otherShop.rows[0].id,mismatched.id]);
  assert.equal(await rotateNativeRefresh(mismatched.refresh.token),null,"Session cannot renew for an unrelated studio");

  const d = await session();
  await getPool().query("update public.profiles set is_active=false where id=$1",[fixture.userId]);
  assert.equal(await rotateNativeRefresh(d.refresh.token),null);
  console.log("Native session database assertions passed");
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>getPool().end());
