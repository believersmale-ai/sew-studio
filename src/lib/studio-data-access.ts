import type { TenantContext } from "@/lib/db/session";
import { defaultCell, type StudioRole, type AccessCell } from "@/lib/role-access";
import type { MenuKey } from "@/lib/menu-config";
import { getPool } from "@/lib/db/pool";
import { serializeOrder,serializeTask } from "@/lib/db/serializers";

/** Scoped read policy for operational data. Unrelated legacy tools are not
 * switched to new defaults in this isolated draft. Explicit platform denies
 * win over both default and personal grants; owner authorization is unchanged. */
export async function studioDataAccess(ctx: Pick<TenantContext,"userId"|"shopId"|"role">) {
  const {rows:overrideRows}=await getPool().query("select menu_key,can_view,can_edit from public.system_role_access where role=$1",[ctx.role]);
  const overrides=new Map<string,AccessCell>(overrideRows.map(r=>[r.menu_key,{view:r.can_view===true,edit:r.can_view===true&&r.can_edit===true}]));
  const {rows: switches} = await getPool().query("select menu_key,enabled from public.system_menu_settings");
  const disabled = new Set(switches.filter(r=>r.enabled===false).map(r=>r.menu_key));
  const { rows } = await getPool().query(
    `select p.can_access_orders and m.can_access_orders as orders,
            p.can_access_board and m.can_access_board as board
       from public.profiles p join public.studio_memberships m
       on m.shop_id=p.shop_id and m.user_id=p.id
       join public.shops s on s.id=p.shop_id
       where p.id=$1 and p.shop_id=$2 and p.role=$3
         and p.is_active=true and m.status='active' and m.role=p.role
         and s.suspended_at is null`, [ctx.userId, ctx.shopId, ctx.role]
  );
  if (!rows.length) return null;
  const grants = rows[0] as { orders: boolean; board: boolean };
  const access = (key: MenuKey): AccessCell => {
    if (disabled.has(key)) return {view:false,edit:false};
    if (ctx.role === "madam") return { view: true, edit: true };
    const override = overrides.get(key);
    if (override) return override;
    if (ctx.role === "trainee" && (key === "orders" || key === "board")) {
      const allowed = grants[key] === true;
      return { view: allowed, edit: allowed };
    }
    // Documented operational customer read: trainers oversee all customers;
    // staff/trainees may see only the customers assigned to them. It does not
    // imply a management or write grant.
    if (key === "customers") return { view: true, edit: false };
    return defaultCell(ctx.role as StudioRole, key);
  };
  return { access, allOrders: ctx.role === "madam" || ctx.role === "trainer",
    orderMoney: !disabled.has("payments") && (ctx.role === "madam" || (overrides.get("payments")?.view ?? (ctx.role === "trainer"))),
    owner: ctx.role === "madam" };
}
export type StudioDataPolicy = NonNullable<Awaited<ReturnType<typeof studioDataAccess>>>;

/** Only fields needed by operational UI; never serialize customer or staff
 * contact details as incidental order relations. Financial fields require the
 * documented owner/trainer business role or an explicit finance grant. */
export function scopedOrder(row: Record<string, any>, policy: StudioDataPolicy) {
  const order = serializeOrder(row);
  if (policy.owner) return order;
  const base = {
    id: order.id, customerId: order.customerId,
    customer: order.customer ? { id: order.customer.id, name: order.customer.name } : undefined,
    garmentDesign: order.garmentDesign, designImage: order.designImage, customerSuppliedFabric: order.customerSuppliedFabric,
    orderDate: order.orderDate, deliveryDate: order.deliveryDate, status: order.status,
    productionStage: order.productionStage, productionLog: order.productionLog,
    productionStartedAt: order.productionStartedAt, assignedStaffId: order.assignedStaffId,
    assignedStaff: order.assignedStaff ? { id: order.assignedStaff.id, fullName: order.assignedStaff.fullName, role: order.assignedStaff.role } : undefined,
    notes: order.notes, priority: order.priority, fittings: order.fittings,
    createdAt: order.createdAt, updatedAt: order.updatedAt,
  };
  return policy.orderMoney ? { ...base,
    sellingPrice: order.sellingPrice, fabricCost: order.fabricCost, labourCost: order.labourCost,
    otherCost: order.otherCost, markupPercent: order.markupPercent,
    overheadAmountSnapshot: order.overheadAmountSnapshot, overheadRateSnapshot: order.overheadRateSnapshot,
    overheadAllocationMethod: order.overheadAllocationMethod, suggestedPrice: order.suggestedPrice,
    payments: order.payments,
  } : base;
}

export async function scopedCustomerIds(ctx: TenantContext) {
  const {data,error}=await ctx.db.from("orders").select("customer_id")
    .eq("shop_id",ctx.shopId).eq("assigned_staff_id",ctx.userId);
  if(error) throw error;
  return [...new Set((data??[]).map(o=>o.customer_id))];
}

/** A valid task assignment does not confer access to customer or financial records. */
export function scopedTask(row: Record<string,any>,owner:boolean) {
  const task=serializeTask(row);
  if(owner) return task;
  const person=(p:ReturnType<typeof serializeTask>["staff"])=>p?{id:p.id,fullName:p.fullName,role:p.role}:undefined;
  return {...task, staff:person(task.staff),gradedBy:person(task.gradedBy),
    order:task.order?{id:task.order.id,garmentDesign:task.order.garmentDesign,status:task.order.status}:undefined};
}
