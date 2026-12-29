import {getPool} from "../db/pool";
import {digestNativeToken} from "./session-token";
import {studioNativeFactorGuard} from "../studio-mfa.server";

/** Only explicit authenticated activity updates the idle clock. A receipt
 * is not cryptographic proof of a human; the trusted app tracks real input.
 * Expired or revoked sessions cannot be revived. */
export async function touchNativeActivity(authorization:string|null):Promise<boolean>{
 const digest=digestNativeToken(authorization?.match(/^Bearer (sna_[A-Za-z0-9_-]{43})$/)?.[1],"access");
 if(!digest)return false;
 const result=await getPool().query(
 `update private.native_device_sessions s set last_user_activity_at=now()
 from public.profiles p,public.shops sh,public.studio_memberships m,private.credentials c,auth.users u
 where s.access_digest=$1 and s.revoked_at is null
 and ${studioNativeFactorGuard("s")}
 and s.access_expires_at>now() and s.refresh_expires_at>now()
 and s.last_user_activity_at>now()-interval '20 minutes 35 seconds'
 and p.id=s.user_id and p.shop_id=s.shop_id and sh.id=s.shop_id
 and m.user_id=s.user_id and m.shop_id=s.shop_id and c.user_id=s.user_id and u.id=s.user_id
 and p.is_active is true and sh.suspended_at is null and m.status='active' and m.role=p.role
 and p.role in ('madam','staff','trainer','trainee') and c.must_change_password is false
 and not u.studio_activation_pending and (u.banned_until is null or u.banned_until<=now()) returning s.id`,[digest]);
 if(result.rowCount===1)return true;
 await getPool().query("update private.native_device_sessions set revoked_at=coalesce(revoked_at,now()) where access_digest=$1 and revoked_at is null and last_user_activity_at<=now()-interval '20 minutes 35 seconds'",[digest]);
 return false;
}
