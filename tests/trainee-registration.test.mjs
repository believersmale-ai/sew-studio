import test from "node:test";
import assert from "node:assert/strict";
import { traineeTeamState, validateMemberIdentity } from "../src/lib/trainee-registration.ts";

const ready={isLoading:false,isError:false,hasData:true};
const forbidden={isLoading:false,isError:true,hasData:false,forbidden:true};
test("academy 403 never hides trainee roster or Add Trainee for an authorized owner",()=>{
  assert.deepEqual(traineeTeamState("madam",ready,forbidden),{canAdd:true,roster:"ready",progress:"restricted"});
  assert.equal(traineeTeamState("trainer",ready,forbidden).canAdd,true);
  assert.equal(traineeTeamState("staff",ready,forbidden).canAdd,false);
  assert.equal(traineeTeamState("trainee",ready,forbidden).canAdd,false);
});
test("loading or a failed progress request never makes loaded trainee records disappear",()=>{
  assert.equal(traineeTeamState("madam",ready,{isLoading:true,isError:false,hasData:false,forbidden:false}).roster,"ready");
  assert.equal(traineeTeamState("madam",ready,{...forbidden,forbidden:false}).progress,"unavailable");
  assert.equal(traineeTeamState("madam",{isLoading:false,isError:true,hasData:false},forbidden).roster,"unavailable");
  assert.equal(traineeTeamState("madam",{...ready,isError:true},forbidden).roster,"ready");
});
test("invalid identity is rejected before creating the trainee account",()=>{
  assert.equal(validateMemberIdentity(" Ama Mensah "," Ama@example.com "),null);
  for(const [name,email] of [[" ","a@b.com"],["Ama","invalid"],["Ama","a@b@c.com"],["x".repeat(121),"a@b.com"],[null,"a@b.com"],["Ama",{}]]) assert.notEqual(validateMemberIdentity(name,email),null);
});

import {emptyRegistration, validateRegistration, validateTrainingSchedule, canManageRegistration} from "../src/lib/trainee-registration-details.ts";

test("optional registration fields preserve fast account creation",()=>{
  assert.deepEqual(validateRegistration({}).details,emptyRegistration);
});
test("registration trims fields and ignores unexpected keys",()=>{
  const {details,error}=validateRegistration({town:"  Wa ",dateOfBirth:"2004-02-29",educationLevel:"JHS",emergencyName:"Ama",emergencyPhone:"+233 24 123 4567",emergencyRelationship:"Mother",shopId:"other",password:"secret"},"2026-12-16");
  assert.equal(error,undefined);
  assert.equal(details.town,"Wa");
  assert.equal(details.dateOfBirth,"2004-02-29");
  assert.equal(details.shopId,undefined);
  assert.equal(details.password,undefined);
});
test("reject malformed or overlong registration and partial guardian details",()=>{
  for(const invalid of [null, [], {dateOfBirth:"2005-02-29"},{dateOfBirth:"2027-01-01"},{town:"x".repeat(101)},{residentialAddress:123},{emergencyName:"Ama"},{emergencyName:"Ama",emergencyRelationship:"Mother",emergencyPhone:"invalid"}]){
    assert.ok(validateRegistration(invalid,"2026-12-16").error,JSON.stringify(invalid));
  }
});
test("training schedule validates real dates and whole bounded durations",()=>{
  assert.deepEqual(validateTrainingSchedule("2026-02-28","52"),{startDate:"2026-02-28",durationWeeks:52});
  assert.deepEqual(validateTrainingSchedule(null,""),{startDate:null,durationWeeks:null});
  for(const [date,weeks] of [["2026-02-29",52],["2026-01-01",0],["2026-01-01",521],["2026-01-01",1.5],["2026-01-01",true],["2026-01-01","10e1"]])assert.ok(validateTrainingSchedule(date,weeks).error);
});
test("only owners and the assigned mentor can access active same-studio trainee registrations",()=>{
  const viewer={id:"a",role:"madam",shopId:"studio"};
  const target={role:"trainee",shopId:"studio",mentorId:"b",active:true};
  assert.equal(canManageRegistration(viewer,target),true);
  assert.equal(canManageRegistration({...viewer,role:"trainer",id:"b"},target),true);
  assert.equal(canManageRegistration({...viewer,role:"trainer"},target),false);
  assert.equal(canManageRegistration({...viewer,role:"staff"},target),false);
  assert.equal(canManageRegistration(viewer,{...target,shopId:"other"}),false);
  assert.equal(canManageRegistration(viewer,{...target,active:false}),false);
  assert.equal(canManageRegistration(viewer,{...target,role:"trainer"}),false);
});
