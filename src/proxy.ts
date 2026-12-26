import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { studioSessionNotIdle } from "@/lib/db/studio-session-idle";
import { menuForApiPath, menuForPagePath, ACADEMY_MENU_KEYS, additionalWriteMenu } from "@/lib/menu-config";
import { getPlanEntitlements, requiredPlanForFeature, PLANS } from "@/lib/plans";
import { effectiveAccess } from "@/lib/role-access.server";
import { adminAreaForPath, adminHasArea } from "@/lib/admin-access";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Opt-in dedicated application host. Keep existing deployments unchanged.
  const appHost = process.env.SEW_APP_HOST?.trim().toLowerCase();
  if (appHost && request.nextUrl.hostname.toLowerCase() === appHost && pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/app";
    return NextResponse.redirect(destination);
  }
  // Explicit deployment modes are opt-in; legacy combined deployments remain unchanged.
  const mode = process.env.SEW_DEPLOYMENT_MODE;
  const isRead = request.method === "GET" || request.method === "HEAD";
  const publicRoots = ["/our-story", "/ready-to-wear", "/verify-certificate"];
  const isPublicPage = pathname === "/" || publicRoots.some(root => pathname === root || pathname.startsWith(root + "/"));
  const isStudioPage = pathname === "/app" || pathname.startsWith("/app/") || pathname === "/studio" || pathname.startsWith("/studio/");
  if (isRead && ((mode === "app" && isPublicPage) || (mode === "website" && isStudioPage))) {
    const target = mode === "app" && pathname === "/" ? process.env.SEW_APP_URL : mode === "app" ? process.env.SEW_PUBLIC_URL : process.env.SEW_APP_URL;
    if (target) {
      try {
        const destination = new URL(target);
        if (destination.protocol !== "https:") throw new Error("HTTPS required");
        destination.pathname = mode === "app" && pathname === "/" ? "/app" : pathname;
        destination.search = request.nextUrl.search;
        if (destination.href !== request.nextUrl.href) return NextResponse.redirect(destination);
      } catch {
        return NextResponse.json({error:"Deployment routing configuration is invalid"},{status:503});
      }
    }
  }
  const menuKey = menuForApiPath(pathname) ?? menuForPagePath(pathname);
  if (menuKey) {
    try {
      const { rows } = await getPool().query(
        "select enabled from public.system_menu_settings where menu_key = $1",
        [menuKey]
      );
      if (rows[0]?.enabled === false) {
        return NextResponse.json(
          { error: "This feature is currently disabled by the platform administrator." },
          { status: 404 }
        );
      }
    } catch (error) {
      console.error("[proxy] could not verify system menu status", error);
      return NextResponse.json({ error: "Feature availability could not be verified." }, { status: 503 });
    }
  }

  // Platform admins: a super admin can use every admin API; any other admin only the
  // areas ticked for them in /admin/team. Disabled admins are refused everywhere.
  const adminArea = adminAreaForPath(pathname);
  if (adminArea) {
    const adminToken = request.cookies.get("sew_session")?.value;
    if (adminToken) {
      try {
        const { rows } = await getPool().query(
          `select a.is_super, a.areas, a.disabled_at
             from private.sessions s
             join public.system_admins a on a.id = s.user_id
            where s.token_hash = $1 and s.expires_at > now()
              and ${studioSessionNotIdle("s")}
            limit 1`,
          [sha256(adminToken)]
        );
        const admin = rows[0] as { is_super: boolean; areas: string[] | null; disabled_at: string | null } | undefined;
        if (admin) {
          if (admin.disabled_at) {
            return NextResponse.json({ error: "This admin account has been disabled." }, { status: 403 });
          }
          const allowed = admin.is_super || (adminArea !== "super" && adminHasArea({ isSuper: false, areas: admin.areas ?? [] }, adminArea));
          if (!allowed) {
            return NextResponse.json(
              { error: "You do not have access to this area. Ask the main administrator.", code: "ADMIN_NO_ACCESS" },
              { status: 403 }
            );
          }
        }
      } catch (error) {
        console.error("[proxy] could not verify admin access", error);
        return NextResponse.json({ error: "Admin access could not be verified." }, { status: 503 });
      }
    }
  }

  const isApiMutation = pathname.startsWith("/api/") && MUTATING_METHODS.has(request.method);
  if (menuKey || isApiMutation) {
    const token = request.cookies.get("sew_session")?.value;
    if (token) {
      try {
        const { rows } = await getPool().query(
          `select sh.plan, sh.trial_ends_at, sh.academy_paid_until, sh.subscription_ends_at, p.role, coalesce(sh.academy_enabled, exists(select 1 from public.profiles a where a.shop_id=sh.id and a.role in ('trainee','trainer') and a.is_active=true)) as academy_enabled
             from private.sessions s
             join public.profiles p on p.id = s.user_id
             join public.shops sh on sh.id = p.shop_id
            where s.token_hash = $1 and s.expires_at > now()
              and ${studioSessionNotIdle("s")}
            limit 1`,
          [sha256(token)]
        );
        const shop = rows[0] as { plan: string; trial_ends_at: string | null; role: string; academy_enabled: boolean; academy_paid_until: string | null; subscription_ends_at: string | null } | undefined;

        if (shop && menuKey && ACADEMY_MENU_KEYS.includes(menuKey) && !shop.academy_enabled) return NextResponse.json({error:"Academy access is not enabled for this studio.",code:"ACADEMY_DISABLED"},{status:403});
        // Per-role access set by a platform admin (/admin/roles). Fails closed.
        if (shop && menuKey && !pathname.startsWith("/api/admin/")) {
          const role = await effectiveAccess(shop.role, menuKey);
          if (!role.view) {
            return NextResponse.json({ error: "Your role does not have access to this page. Ask the studio owner.", code: "ROLE_NO_ACCESS" }, { status: 403 });
          }
          if (isApiMutation && !role.edit) {
            return NextResponse.json({ error: "Your role can view this page but not change it. Ask the studio owner.", code: "ROLE_VIEW_ONLY" }, { status: 403 });
          }
        }

        if (shop) {
          const access = getPlanEntitlements(shop.plan, shop.trial_ends_at, new Date(), shop.academy_paid_until, shop.subscription_ends_at);
          const canSubmitUpgradeRequest = pathname === "/api/plan/upgrade-request" || pathname === "/api/plan/academy-request";
          // This restricted workspace verifies the destination studio's plan in its own handler.
          const isDestinationStaffWorkspace = pathname === "/api/staff-workspaces";
          // Customer-facing token and shop endpoints authorize the destination,
          // not the studio attached to an unrelated signed-in visitor.
          const isDestinationCustomerRoute = ["/api/public/design-review", "/api/public/remote-measurements", "/api/ready-to-wear/track", "/api/ready-to-wear/payments/initialize", "/api/ready-to-wear/payments/manual", "/api/ready-to-wear/payments/verify", "/api/ready-to-wear/payments/webhook"].includes(pathname)
            || /^\/api\/ready-to-wear\/shop\/[^/]+$/.test(pathname);
          // These are free, personal Academy actions, not paid studio operations.
          // Their route handlers still verify the current learner, publication
          // status and (for studio identity) role/platform learning access.
          const isFreeAcademyLearningWrite =
            (request.method === "POST" && /^\/api\/academy\/(?:courses\/[^/]+\/enroll|lessons\/[^/]+\/(?:progress|quiz)|live\/[^/]+\/messages)$/.test(pathname)) ||
            (request.method === "PATCH" && pathname === "/api/academy/me");
          const isAuthOrPlatformAdmin =
            pathname.startsWith("/api/auth/") ||
            pathname.startsWith("/api/freelancer-auth/") ||
            pathname.startsWith("/api/admin/");

          // Everything stays open to view. New entries and changes pause for a
          // tool outside the studio's plan, and for every tool once an unpaid
          // trial has ended.
          if (isApiMutation && !canSubmitUpgradeRequest && !isAuthOrPlatformAdmin && !isDestinationStaffWorkspace && !isDestinationCustomerRoute && !isFreeAcademyLearningWrite) {
            const writeMenu = menuKey ?? additionalWriteMenu(pathname);
            // Preserve the existing Pro/Enterprise contract on previously unmapped paths;
            // enforce the explicit Starter boundary on those paths and all expiry boundaries.
            const paused = access.readOnly || (menuKey ? !access.canWrite(menuKey) : access.plan === "starter" && (!writeMenu || !access.canWrite(writeMenu)));
            if (paused) {
              const message = access.readOnly
                ? "Your trial or subscription has ended, so your studio is view-only. Choose or renew a plan to add new entries. Everything you entered is kept."
                : `This tool is on the ${writeMenu ? PLANS[requiredPlanForFeature(writeMenu)].name : "higher"} plan. You can still view everything you entered, but adding new entries needs an upgrade.`;
              return NextResponse.json({ error: message, code: "PLAN_VIEW_ONLY" }, { status: 403 });
            }
          }
        }
      } catch (error) {
        console.error("[proxy] could not verify studio plan access", error);
        return NextResponse.json({ error: "Plan access could not be verified." }, { status: 503 });
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/health$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
