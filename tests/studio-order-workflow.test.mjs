import test from "node:test";
import assert from "node:assert/strict";
import { BOARD_STAGE_LABELS, productionBoardStage, isActiveStudioOrder, isWaitingStudioOrder, isCollectedStudioOrder, daysSinceProductionStarted } from "../src/lib/production-stages.ts";
import { fittingScheduleStatus, isUpcomingFitting } from "../src/lib/fitting-status.ts";

test("Studio overview and board agree on production lanes and count active separately from waiting", () => {
  const examples = [
    ["Enquiry",        "Pattern Drafting",         "waiting"],
    ["Quoted",         undefined,                  "waiting"],
    ["Consultation",   undefined,                  "waiting"],
    ["Confirmed",      undefined,                  "waiting"],
    ["Deposit Paid",   undefined,                  "waiting"],
    ["In Production", undefined,                  "garment"],
    ["Fitting",        "Ready for Final Fitting",   "garment"],
    ["Alterations",    "Alterations in Progress",   "garment"],
    ["In Production", "Quality Check",             "quality"],
    ["Ready",         undefined,                   "done"],
    ["Completed",     "Quality Check",             "collected"],
    ["Collected/Delivered", undefined,             "collected"],
    ["Cancelled",     undefined,                   null],
  ];
  assert.deepEqual(Object.values(BOARD_STAGE_LABELS), ["Waiting", "Garment Production", "Quality Control", "Done", "Collected"]);
  const all = examples.map(([status, productionStage, lane]) => {
    const order = { status, productionStage };
    assert.equal(productionBoardStage(order), lane);
    assert.equal(isWaitingStudioOrder(order), lane === "waiting");
    assert.equal(isActiveStudioOrder(order), ["garment", "quality", "done"].includes(lane));
    assert.equal(isCollectedStudioOrder(order), lane === "collected");
    return order;
  });
  assert.equal(all.filter(isWaitingStudioOrder).length, 5);
  assert.equal(all.filter(isActiveStudioOrder).length, 5);
  assert.equal(all.filter(isCollectedStudioOrder).length, 2);
});

test("production age excludes enquiry, finished work and unknown historical starts", () => {
  const now = Date.parse("2026-12-20T15:00:00Z");
  const created = "2026-12-07T13:00:00Z";
  const start = "2026-12-19T13:00:00Z";
  assert.equal(daysSinceProductionStarted({status:"Enquiry", createdAt:created, productionStartedAt:start}, now), null);
  assert.equal(daysSinceProductionStarted({status:"In Production", createdAt:created}, now), null);
  assert.equal(daysSinceProductionStarted({status:"In Production", createdAt:created, productionStartedAt:start}, now), 1);
  assert.equal(daysSinceProductionStarted({status:"Ready", productionStartedAt:"2026-12-20T13:00:00Z"}, now), 0);
  assert.equal(daysSinceProductionStarted({status:"Completed", productionStartedAt:start}, now), null);
  assert.equal(daysSinceProductionStarted({status:"In Production", productionStartedAt:"2026-12-22T13:00:00Z"}, now), null);
});

test("scheduled dates use one overdue rule without changing completed or cancelled fittings", () => {
  const now = Date.parse("2026-12-20T15:00:00Z");
  for (const [date, status, expected] of [
    ["2026-12-19", "Scheduled", "Overdue"],
    ["2026-12-20", "Scheduled", "Scheduled"],
    ["2026-12-20T00:00:00.000Z", "Scheduled", "Scheduled"],
    ["2026-12-20T14:59:00Z", "Scheduled", "Overdue"],
    ["2026-12-20T17:15:00+02:00", "Scheduled", "Scheduled"],
    ["2026-12-19", "Completed", "Completed"],
    ["2026-12-19", "Cancelled", "Cancelled"],
    ["2026-12-19", "Alterations Needed", "Alterations Needed"],
    ["unknown", "Scheduled", "Date unavailable"],
  ]) {
    const fitting = { date, status };
    assert.equal(fittingScheduleStatus(fitting, now), expected);
    assert.equal(isUpcomingFitting(fitting, now), expected === "Scheduled");
  }
});
