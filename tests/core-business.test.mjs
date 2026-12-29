import { test } from "node:test";
import assert from "node:assert/strict";
import { monthlyOverheadTotal, overheadRecoveryRatePercent, orderOverheadMargin, orderTrueCost, suggestedPriceFor, markupAchieved, defaultMarkupPercent, bookedOrderProfitSummary, currentGhanaOrderProfitSummary, isBookedPricedOrder } from "../src/lib/format.ts";
import { cleanImageRef } from "../src/lib/image-ref.ts";

const settings = { overheadItems: [{amount: 300}, {amount: 200}], overheadAmount: 900, overheadRecoveryBasis: 2500 };
test("itemised overhead takes precedence and recovery excludes labour", () => {
  assert.equal(monthlyOverheadTotal(settings), 500);
  assert.equal(overheadRecoveryRatePercent(settings), 20);
  assert.equal(orderOverheadMargin({fabricCost: 250, labourCost: 180}, settings), 50);
  assert.equal(orderTrueCost({fabricCost: 250, labourCost: 180, otherCost: 70}, settings), 550);
});
test("legacy flat overhead and missing settings remain supported", () => {
  assert.equal(orderTrueCost({fabricCost: 100}, {overheadAmount: 40}), 140);
  assert.equal(orderTrueCost({fabricCost: 100}, null), 100);
});
test("markup is distinct from profit margin and zero cost is undefined", () => {
  assert.equal(suggestedPriceFor(500, 30), 650);
  assert.ok(Math.abs(markupAchieved(650, 500)-30)<1e-9);
  assert.equal(markupAchieved(100, 0), null);
  assert.equal(defaultMarkupPercent({defaultMarkupPercent: 0}), 0);
  assert.equal(defaultMarkupPercent(undefined), 30);
});
test("image references reject executable schemes and invalid upload paths", () => {
  assert.equal(cleanImageRef(" javascript:alert(1) "), undefined);
  assert.equal(cleanImageRef("data:image/svg+xml,test"), undefined);
  assert.equal(cleanImageRef("/api/files/not-a-uuid"), undefined);
  assert.equal(cleanImageRef(" "), null);
  assert.equal(cleanImageRef(" https://example.com/photo.jpg "), "https://example.com/photo.jpg");
  assert.equal(cleanImageRef("/api/files/12345678-1234-1234-1234-123456789abc"), "/api/files/12345678-1234-1234-1234-123456789abc");
});

test("revenue allocation recovers overhead on client-supplied fabric",()=>{
 const cfg={overheadItems:[{amount:2000}],overheadAllocationMethod:"revenue",overheadRevenueBasis:20000,defaultMarkupPercent:30};
 const order={fabricCost:0,labourCost:400,otherCost:100,markupPercent:30};
 assert.equal(overheadRecoveryRatePercent(cfg),10);
 assert.equal(orderOverheadMargin(order,cfg),65);
 assert.equal(orderTrueCost(order,cfg),565);
 assert.equal(orderOverheadMargin({...order,markupPercent:0},cfg),50);
 assert.equal(orderOverheadMargin(order,{...cfg,overheadRevenueBasis:0}),0);
});
test("saved overhead including zero overrides later settings",()=>{
 const order={fabricCost:0,labourCost:400,otherCost:100,overheadAmountSnapshot:65};
 assert.equal(orderTrueCost(order,{...settings,overheadAllocationMethod:"revenue",overheadRevenueBasis:100}),565);
 assert.equal(orderTrueCost({...order,overheadAmountSnapshot:0},settings),500);
});

import { DEFAULT_MEASUREMENT_UNIT, inputToCm, fromCm, toCm } from "../src/lib/measurements.ts";
test("inches are the default without changing canonical centimetre storage", () => {
  assert.equal(DEFAULT_MEASUREMENT_UNIT, "in");
  assert.equal(inputToCm("40", DEFAULT_MEASUREMENT_UNIT), 101.6);
  assert.equal(fromCm(toCm(101.6, "cm"), DEFAULT_MEASUREMENT_UNIT), 40);
  assert.equal(fromCm(toCm(40, "in"), DEFAULT_MEASUREMENT_UNIT), 40);
  assert.equal(inputToCm("101.6", "cm"), 101.6);
  assert.equal(inputToCm("", DEFAULT_MEASUREMENT_UNIT), null);
});

import { formatReceiptAmount, receiptNumber, receiptPayments } from "../src/lib/payment-receipt.ts";

const first = { id: "payment-first", orderId: "order-1", amount: 125.5, date: "2026-12-01T09:00:00Z", method: "Cash" };
const second = { id: "payment-second", orderId: "order-1", amount: 200, date: "2026-12-02T10:00:00Z", method: "Transfer" };

test("receipt references use the entire stable payment ID", () => {
  assert.equal(receiptNumber(first), "RCPT-payment-first");
  assert.notEqual(receiptNumber(first), receiptNumber(second));
});

test("only valid payments belonging to this order can be receipted, newest first", () => {
  const data = [first, second, { ...first, id: "other", orderId: "order-2" }, { ...first, id: "zero", amount: 0 }, { ...first, id: "invalid", date: "invalid" }, { ...first, id: "refund", amount: -25 }];
  assert.deepEqual(receiptPayments(data, "order-1"), [second, first]);
  assert.equal(data[0], first);
  assert.deepEqual(receiptPayments(undefined, "order-1"), []);
});

test("receipt formatting preserves both decimal places and currency code", () => {
  assert.equal(formatReceiptAmount(125.5, "GHS").replace(/\s/g, " "), "GHS 125.50");
  assert.equal(formatReceiptAmount(10.01, "USD").replace(/\s/g, " "), "USD 10.01");
});

import { ACADEMY_STAFF_ROLES, academyStaffRole, adminHasArea, adminAreaForPath } from "../src/lib/admin-access.ts";
const academyAdmin = { isSuper: false, areas: ["academy"] };
const academyAssessor = { isSuper: false, areas: ["academy_assessor"] };
const academyCoordinator = { isSuper: false, areas: ["academy_coordinator"] };
function academyAllows(admin, path) {
  const area = adminAreaForPath(path);
  return admin.isSuper || (area !== null && area !== "super" && adminHasArea(admin, area));
}
test("Academy staff presets contain only one narrowly scoped platform area", () => {
  assert.equal(ACADEMY_STAFF_ROLES.length, 3);
  assert.equal(academyStaffRole(["academy"]).key, "administrator");
  assert.equal(academyStaffRole(["academy_assessor"]).key, "assessor");
  assert.equal(academyStaffRole(["academy_coordinator"]).key, "coordinator");
  assert.equal(academyStaffRole(["academy", "integrations"]), undefined);
  assert.equal(academyStaffRole(["trainer"]), undefined);
});
test("only Academy administrators author official programmes, assessments and materials", () => {
  for (const path of ["/api/admin/academy/curriculum", "/api/admin/academy/courses", "/api/admin/academy/assessments", "/api/admin/academy/materials", "/api/admin/academy/certification/issue", "/api/admin/academy/live"]) {
    assert.equal(academyAllows(academyAdmin, path), true, path);
    assert.equal(academyAllows(academyAssessor, path), false, path);
    assert.equal(academyAllows(academyCoordinator, path), false, path);
  }
});
test("assessors may review pending moderation and evidence but not manage training", () => {
  for (const path of ["/api/admin/academy/assessments/moderation", "/api/admin/academy/assessments/moderation/evidence", "/api/admin/academy/assessments/moderation/"]) {
    assert.equal(academyAllows(academyAssessor, path), true);
    assert.equal(academyAllows(academyAdmin, path), true);
    assert.equal(academyAllows(academyCoordinator, path), false);
  }
  assert.equal(academyAllows(academyAssessor, "/api/admin/academy/assessments/moderation/unrecognized"), false);
  assert.equal(academyAllows(academyAssessor, "/api/admin/trainings"), false);
});
test("coordinators manage training and admissions but have no broad admin authority", () => {
  for (const path of ["/api/admin/trainings", "/api/admin/trainings/interest", "/api/admin/trainings/interest/allocations"]) {
    assert.equal(academyAllows(academyCoordinator, path), true);
    assert.equal(academyAllows(academyAssessor, path), false);
  }
  for (const admin of [academyAdmin, academyAssessor, academyCoordinator]) {
    for (const path of ["/api/admin/admins", "/api/admin/academy-staff/trainers", "/api/admin/integrations", "/api/admin/roles", "/api/admin/shops"]) {
      assert.equal(academyAllows(admin, path), false, path);
      assert.equal(academyAllows({isSuper: true, areas: []}, path), true, path);
    }
  }
});

import { canOfferTeamPasswordReset, canResetTeamCredential } from "../src/lib/team-password-reset.ts";

test("studio owner sees password reset for each eligible account role", () => {
  for (const role of ["staff", "trainer", "trainee"]) {
    assert.equal(canOfferTeamPasswordReset(true, "owner", { id: "member", role }), true);
    assert.equal(canOfferTeamPasswordReset(false, "owner", { id: "member", role }), false);
    assert.equal(canOfferTeamPasswordReset(true, "owner", { id: "owner", role }), false);
    assert.equal(canOfferTeamPasswordReset(true, "owner", { id: "member", role, manual: true }), false);
  }
  for (const role of ["madam", "freelancer", "customer"]) {
    assert.equal(canOfferTeamPasswordReset(true, "owner", { id: "member", role }), false);
  }
});
test("credential reset requires an active exclusive studio account", () => {
  const valid = { active: true, sameStudio: true, role: "trainer", membershipRole: "trainer",
    shared: false, hasCredential: true, protectedIdentity: false };
  assert.equal(canResetTeamCredential(valid), true);
  for (const rejected of [
    { active: false }, { sameStudio: false }, { shared: true }, { hasCredential: false },
    { protectedIdentity: true }, { membershipRole: "staff" }, { role: "madam", membershipRole: "madam" },
  ]) assert.equal(canResetTeamCredential({ ...valid, ...rejected }), false);
});

import { emptyStudioDetails, emptyStudioContact, validateStudioDetails, validateStudioContact, validStudioPhone } from "../src/lib/studio-registration.ts";

test("legacy studio signup preserves optional registration and GHS defaults",()=>{
  assert.deepEqual(validateStudioDetails({}).details,emptyStudioDetails);
  assert.deepEqual(validateStudioContact({}).contact,emptyStudioContact);
});
test("studio registration validates and normalizes business details without accepting privileges",()=>{
  const result=validateStudioDetails({businessType:"Fashion design atelier",businessStructure:"Sole proprietor",establishedYear:"2018",country:" Ghana ",town:"Accra",staffCount:"04",apprenticeCount:"0",specialities:"Bridal",plan:"enterprise",role:"admin",academyEnabled:true},2026);
  assert.equal(result.error,undefined);
  assert.equal(result.details.country,"Ghana");
  assert.equal(result.details.staffCount,"4");
  assert.equal(result.details.apprenticeCount,"0");
  assert.equal(result.details.plan,undefined);
  assert.equal(result.details.role,undefined);
  assert.equal(result.details.academyEnabled,undefined);
});
test("invalid business profile fields are rejected before studio creation",()=>{
  for(const item of [null,[],{businessType:"admin"},{businessStructure:"unknown"},{establishedYear:"2027"},{establishedYear:"1899"},{staffCount:"1.5"},{apprenticeCount:"-1"},{staffCount:"10001"},{region:"x".repeat(101)},{town:123}]){
    assert.ok(validateStudioDetails(item,2026).error,JSON.stringify(item));
  }
});
test("studio contacts are independent of owner identity and support selected currency",()=>{
  const result=validateStudioContact({contactPhone:"+233 24 123 4567",contactEmail:" studio@example.com ",address:"Accra",taxId:"BR-123",currency:"usd",email:"owner@example.com",phone:"+233 20 000 0000"});
  assert.deepEqual(result.contact,{contactPhone:"+233 24 123 4567",contactEmail:"studio@example.com",address:"Accra",taxId:"BR-123",currency:"USD"});
  assert.equal(validateStudioContact({email:"owner@example.com",phone:"+233 20 000 0000"}).contact.contactEmail,"");
  assert.equal(validateStudioContact({email:"owner@example.com",phone:"+233 20 000 0000"}).contact.contactPhone,"");
});
test("invalid contacts, unsupported currencies and malformed phone values fail closed",()=>{
  for(const item of [{contactPhone:"abcd 1234567"},{contactPhone:"123"},{contactEmail:"name@"},{currency:"ZZZ"},{currency:""},{taxId:"x".repeat(101)},{address:123}]){
    assert.ok(validateStudioContact(item).error,JSON.stringify(item));
  }
  assert.equal(validStudioPhone("+233 24 123 4567"),true);
  assert.equal(validStudioPhone(""),true);
  assert.equal(validStudioPhone("a1234567"),false);
});

import { firstInvalidRegistrationStep } from "../src/lib/registration-steps.ts";

test("registration may advance without validating a future required field",()=>{
  const visited=[];
  assert.equal(firstInvalidRegistrationStep(1,index=>{visited.push(index);return index===3?"Email required":null;}),null);
  assert.deepEqual(visited,[0,1]);
});
test("final registration submission returns the earliest invalid visited step",()=>{
  const visited=[];
  assert.deepEqual(firstInvalidRegistrationStep(3,index=>{visited.push(index);return index===1?"Invalid location":index===3?"Invalid email":null;}),{step:1,message:"Invalid location"});
  assert.deepEqual(visited,[0,1]);
  assert.equal(firstInvalidRegistrationStep(3,()=>null),null);
});

import { normalizeStudioActivities, hasPersonalizedWorkspace, hasBespokeWorkflow, prioritizeWorkspaceViews, workspacePriority } from "../src/lib/studio-registration.ts";

test("multi-activity registration preserves ordering and legacy primary type without granting access",()=>{
  const selected=["Ready-to-wear brand","Training / apprenticeship studio","Ready-to-wear brand"];
  const result=validateStudioDetails({businessActivities:selected,academyEnabled:true,plan:"enterprise"});
  assert.deepEqual(result.details.businessActivities,selected.slice(0,2));
  assert.equal(result.details.businessType,selected[0]);
  assert.equal(result.details.academyEnabled,undefined);
  assert.equal(result.details.plan,undefined);
});
test("reject malformed and unsupported activity choices",()=>{
  for(const raw of [null,"Ready-to-wear brand",["admin"],[1],["Other","Alterations studio"],Array(7).fill("Other")]){
    assert.equal(normalizeStudioActivities(raw),null);
    assert.ok(validateStudioDetails({businessActivities:raw}).error);
  }
});
test("legacy single types remain valid and do not create an activity preference",()=>{
  const result=validateStudioDetails({businessType:"Alterations studio"});
  assert.equal(result.details.businessType,"Alterations studio");
  assert.deepEqual(result.details.businessActivities,[]);
  for(const selected of [[],["Other"]])assert.equal(hasPersonalizedWorkspace(selected),false);
});
test("every activity retains all permitted core and specialist tools without granting disabled ones",()=>{
  const permitted=["dashboard","orders","customers","board","fittings","quote","payments","costing","assets","asset-register","accra-runs","contacts","team","tasks","projection","style-assist","messages","community","ready-to-wear","settings"];
  for(const selected of [[],["Dressmaking / tailoring"],["Fashion design atelier"],["Ready-to-wear brand"],["Alterations studio"],["Training / apprenticeship studio"],["Other"],["Ready-to-wear brand","Training / apprenticeship studio"]]){
    const ordered=prioritizeWorkspaceViews(selected,permitted);
    assert.equal(ordered.length,permitted.length);
    assert.deepEqual(new Set(ordered),new Set(permitted));
    assert.equal(ordered.includes("curriculum"),false,"activity must not grant Academy access");
    assert.ok(ordered.includes("orders"),"core orders are always available");
    const authorized=[...permitted,"curriculum","progress","certificate"];
    assert.deepEqual(new Set(prioritizeWorkspaceViews(selected,authorized)),new Set(authorized));
  }
});
test("activity shortcuts prioritize relevant permitted destinations while retaining normal operations",()=>{
  const retail=["Ready-to-wear brand"];
  const training=["Training / apprenticeship studio"];
  assert.equal(hasBespokeWorkflow(retail),false);
  assert.equal(hasBespokeWorkflow(training),false);
  assert.deepEqual(workspacePriority(retail).slice(0,2),["dashboard","ready-to-wear"]);
  assert.ok(workspacePriority(training).includes("team"));
  assert.deepEqual(prioritizeWorkspaceViews(retail,["orders","dashboard","ready-to-wear","customers"]).slice(0,2),["dashboard","ready-to-wear"]);
  assert.deepEqual(prioritizeWorkspaceViews(training,["orders","dashboard","team","customers"]).slice(0,2),["dashboard","team"]);
});

test("new payment receipts use the stored issuance number while older references stay unchanged", () => {
  assert.equal(receiptNumber({ id: "payment-old" }), "RCPT-payment-old");
  assert.equal(receiptNumber({ id: "payment-new", receiptNumber: "RCPT-2026-00001" }), "RCPT-2026-00001");
  assert.equal(receiptNumber({ id: "payment-new", receiptNumber: "RCPT-2026-100000" }), "RCPT-2026-100000");
});


test("booked order profit includes unpaid confirmed sales and excludes enquiries", () => {
  const order = { status: "Confirmed", sellingPrice: 1200, fabricCost: 300, labourCost: 200, otherCost: 100, overheadAmountSnapshot: 100, payments: [] };
  const loss = { ...order, status: "Completed", sellingPrice: 500 };
  const enquiry = { ...order, status: "Enquiry", sellingPrice: 2000 };
  const quote = { ...order, status: "Quoted", sellingPrice: 3000 };
  const missing = { ...order, sellingPrice: 800, fabricCost: 0, labourCost: 0, otherCost: 0, overheadAmountSnapshot: 0 };
  const result = bookedOrderProfitSummary([order, loss, enquiry, quote, missing], null);
  assert.deepEqual(result, { sales: 2500, costedSales: 1700, costs: 1400, bookedCount: 3, costedCount: 2, missingCostCount: 1, profit: 300, averageMargin: 150 });
  assert.deepEqual(bookedOrderProfitSummary([{...order, payments: [{amount:1200}]}, loss, enquiry, quote, missing], null), result, "recording cash must not change the booked margin");
  assert.equal(bookedOrderProfitSummary([missing], null).profit, null);
  assert.equal(bookedOrderProfitSummary([], null).profit, 0);
  assert.equal(isBookedPricedOrder({...order, status:"Consultation"}), false);
  assert.equal(isBookedPricedOrder({...order, sellingPrice:0}), false);
  assert.equal(bookedOrderProfitSummary([loss], null).profit, -200);
});

test("current Ghana month isolates booked profit while Finance keeps all-time results", () => {
  const unpaid = { status: "Confirmed", orderDate: "2026-12-01T00:00:00Z", sellingPrice: 1200, fabricCost: 300, labourCost: 200, otherCost: 100, overheadAmountSnapshot: 100, payments: [] };
  const loss = { ...unpaid, status: "Completed", sellingPrice: 500, orderDate: "2026-12-05" };
  const prior = { ...unpaid, sellingPrice: 2700, orderDate: "2026-11-30T19:59:59-04:00" };
  const missing = { ...unpaid, sellingPrice: 800, fabricCost: 0, labourCost: 0, otherCost: 0, overheadAmountSnapshot: 0 };
  const enquiry = { ...unpaid, status: "Enquiry", sellingPrice: 3000 };
  const orders = [unpaid, loss, prior, missing, enquiry];
  assert.deepEqual(currentGhanaOrderProfitSummary(orders, null, new Date("2026-11-30T20:05:00-04:00")), {
    monthLabel: "December 2026", sales: 2500, costedSales: 1700, costs: 1400, bookedCount: 3, costedCount: 2,
    missingCostCount: 1, profit: 300, averageMargin: 150,
  });
  assert.equal(bookedOrderProfitSummary(orders, null).profit, 2300);
  assert.equal(currentGhanaOrderProfitSummary([loss], null, new Date("2026-12-05T08:00:00Z")).profit, -200);
  assert.equal(currentGhanaOrderProfitSummary([missing], null, new Date("2026-12-05T08:00:00Z")).profit, null);
});
