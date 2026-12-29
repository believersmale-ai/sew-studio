import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import {
  serializePayment,
  serializeFitting,
  serializeUser,
  serializeCustomer,
  serializeStyleConcept,
  serializeSettings,
} from "@/lib/db/serializers";
import { studioDataAccess, scopedOrder, scopedCustomerIds, scopedTask } from "@/lib/studio-data-access";
import type { MenuKey } from "@/lib/menu-config";

// Payload is deliberately lean: the dashboard already receives payments and
// fittings as their own top-level lists, so embedding them again inside every
// order (plus a full customer + staff row per order) only multiplied the
// response size as the studio grew. Orders carry just the customer name/id.
const ORDER_SELECT = "*, customer:customers(id, name, phone)";

export async function GET() {
  try {
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const policy = await studioDataAccess(ctx);
    if (!policy) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const { rows: menuRows } = await getPool().query(
      "select menu_key, enabled from public.system_menu_settings"
    );
    const menuEnabled = new Map<string, boolean>(
      menuRows.map((row) => [row.menu_key, row.enabled])
    );
    const featureEnabled = (key: MenuKey) =>
      menuEnabled.get(key) !== false && policy.access(key).view;
    const orderAccess = {orders:featureEnabled("orders"),board:featureEnabled("board")};
    const operationalOrders = orderAccess.orders || orderAccess.board;
    let orderQuery = ctx.db.from("orders")
      .select(policy.owner || policy.orderMoney ? ORDER_SELECT : "id,customer_id,garment_design,design_image,order_date,delivery_date,status,production_stage,production_log,production_started_at,assigned_staff_id,notes,priority,created_at,updated_at, customer:customers(id,name)")
      .eq("shop_id",ctx.shopId);
    // Trainee home is an assigned-work summary, not the unassigned Board queue.
    if (ctx.role==="trainee") orderQuery=orderQuery.eq("assigned_staff_id",ctx.userId);
    else if (!policy.allOrders) orderQuery = orderQuery.or(`assigned_staff_id.eq.${ctx.userId},assigned_staff_id.is.null`);
    const orderIds = operationalOrders || featureEnabled("fittings") ? await orderQuery.order("created_at",{ascending:false}) : {data:[],error:null};
    if(orderIds.error) throw orderIds.error;
    const scopedIds = (orderIds.data ?? []).map(o=>o.id);
    let taskQuery=ctx.db.from("tasks").select("*, order:orders(id,garment_design)").eq("shop_id",ctx.shopId);
    if(ctx.role==="trainer") {
      const {data:mentees,error}=await ctx.db.from("profiles").select("id").eq("shop_id",ctx.shopId).eq("mentor_id",ctx.userId).eq("role","trainee").eq("is_active",true);
      if(error) throw error;
      taskQuery=taskQuery.in("staff_id",[ctx.userId,...(mentees??[]).map(m=>m.id)]);
    } else if(!policy.owner) taskQuery=taskQuery.eq("staff_id",ctx.userId);

    let styleQuery=ctx.db.from("style_concepts").select("*,customer:customers(id,name)").eq("shop_id",ctx.shopId);
    const customerIds=featureEnabled("style-assist")&&!policy.allOrders?await scopedCustomerIds(ctx):null;
    if(customerIds?.length) styleQuery=styleQuery.in("customer_id",customerIds);
    const [
      ordersRes,
      paymentsRes,
      fittingsRes,
      tasksRes,
      usersRes,
      customersRes,
      styleConceptsRes,
      settingsRes,
    ] = await Promise.all([
      Promise.resolve(orderIds),
      featureEnabled("payments") && policy.orderMoney && scopedIds.length ?
        ctx.db.from("payments").select("*, order:orders!inner(shop_id)")
        .eq("order.shop_id",ctx.shopId).in("order_id",scopedIds).order("date",{ascending:false}) : Promise.resolve({data:[],error:null}),
      featureEnabled("fittings") && scopedIds.length ?
        ctx.db.from("fittings").select("*, order:orders!inner(id,shop_id,garment_design,customer:customers(id,name))")
        .eq("order.shop_id",ctx.shopId).in("order_id",scopedIds).order("date",{ascending:true}) : Promise.resolve({data:[],error:null}),
      featureEnabled("tasks") ? taskQuery.order("created_at",{ascending:false}) : Promise.resolve({data:[],error:null}),
      featureEnabled("team") || ctx.role==="trainer" ?
        ctx.db.from("profiles").select(policy.owner ? "*" : "id,full_name,role,mentor_id,training_duration_weeks,training_started_at,program_id,avatar_url")
        .eq("shop_id",ctx.shopId).eq("is_active",true).order("created_at",{ascending:true}) : Promise.resolve({data:[],error:null}),
      featureEnabled("customers") && policy.owner ?
        ctx.db.from("customers").select("*").eq("shop_id",ctx.shopId).order("created_at",{ascending:false}) : Promise.resolve({data:[],error:null}),
      featureEnabled("style-assist") && (customerIds===null || customerIds.length) ?
        styleQuery
        .order("created_at", { ascending: false })
        .limit(100) : Promise.resolve({ data: [], error: null }),
      ctx.db.from("settings").select(policy.owner ? "*" : "studio_name,currency,typical_active_orders_per_staff").eq("shop_id", ctx.shopId).maybeSingle(),
    ]);

    for (const res of [ordersRes, paymentsRes, fittingsRes, tasksRes, usersRes, customersRes, styleConceptsRes]) {
      if (res.error) throw res.error;
    }

    if (settingsRes.error) throw settingsRes.error;
    const settings = settingsRes.data;
    return Response.json({
      orderAccess,
      orders: !operationalOrders ? [] : (ordersRes.data ?? []).map(o=>scopedOrder(o,policy)),
      payments: (paymentsRes.data ?? []).map(serializePayment),
      fittings: !featureEnabled("fittings") ? [] : (fittingsRes.data ?? []).map((f) => ({
        ...serializeFitting(f),
        order: f.order ? scopedOrder(f.order,policy) : null,
      })),
      tasks: !featureEnabled("tasks") ? [] : (tasksRes.data ?? []).map(t=>scopedTask(t,policy.owner)),
      users: (usersRes.data ?? []).filter(u=>policy.owner || featureEnabled("team") || u.mentor_id===ctx.userId || u.id===ctx.userId).map(serializeUser),
      customers: !featureEnabled("customers") ? [] : (customersRes.data ?? []).map(serializeCustomer),
      settings: !settings ? null : policy.owner && featureEnabled("settings") ? serializeSettings(settings) : {studioName:settings.studio_name,currency:settings.currency,typicalActiveOrdersPerStaff:settings.typical_active_orders_per_staff},
      styleConcepts: !featureEnabled("style-assist")
        ? []
        : (styleConceptsRes.data ?? []).map(serializeStyleConcept),
    }, {headers:{"Cache-Control":"private, no-store"}});
  } catch (err) {
    console.error("[dashboard] scoped read failed");
    return Response.json({ error: "Unable to load dashboard." }, { status: 500 });
  }
}
