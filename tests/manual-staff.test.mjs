import test from "node:test";
import assert from "node:assert/strict";
import { parseManualStaff, isRosterId, upsertRosterMember } from "../src/lib/manual-staff.ts";

test("manual entry accepts name and existing email only, ignoring caller-supplied role and shop", () => {
  assert.deepEqual(parseManualStaff({fullName: "  Madam Ama ", email: " AMA@example.com ", role: "madam", shopId: "other"}), {fullName:"Madam Ama",email:"ama@example.com"});
});
test("manual entry rejects invalid inputs", () => {
  for (const value of [null, [], {}, {fullName:" ",email:"a@b.com"}, {fullName:"Ama",email:"x@y@z.com"}, {fullName:"Ama",email:"not an email"}, {fullName:"x".repeat(121),email:"a@b.com"}]) assert.equal(parseManualStaff(value),null);
  assert.equal(isRosterId("1b572a62-e3ef-4f6c-8f3e-b547f0c06482"),true);
  assert.equal(isRosterId("not-an-id"),false);
});
test("created roster entries appear immediately and are replaced rather than duplicated", () => {
  const one={id:"1",fullName:"Ama"}, two={id:"2",fullName:"Akosua"};
  assert.deepEqual(upsertRosterMember(undefined,one),[one]);
  assert.deepEqual(upsertRosterMember([one],two),[one,two]);
  assert.deepEqual(upsertRosterMember([one,two],{id:"1",fullName:"Ama Mensah"}),[two,{id:"1",fullName:"Ama Mensah"}]);
});
