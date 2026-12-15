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
