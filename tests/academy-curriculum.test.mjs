import { test } from "node:test";
import assert from "node:assert/strict";
import { validateCurriculum, publicationProblem } from "../src/lib/academy/curriculum.ts";

const shopId="12345678-1234-1234-1234-123456789abc";
const draft={scope:"academy",shopId:null,name:" START ",level:"",weeks:null,description:"",units:[]};
const complete={...draft,level:"Foundation",weeks:4,units:[{title:"Tools",outcomes:"Use safely",criteria:"Demonstration"}]};
test("Academy-wide drafts are valid with no studio and an incomplete curriculum",()=>{
  const input=validateCurriculum(draft);
  assert.equal(input.name,"START");
  assert.equal(input.shopId,null);
  assert.match(publicationProblem(input),/level/);
});
test("Academy-wide scope cannot be mixed with a tenant ID, and studio scope requires a valid ID",()=>{
  assert.equal(validateCurriculum({...draft,shopId}),null);
  assert.equal(validateCurriculum({...draft,scope:"studio"}),null);
  assert.equal(validateCurriculum({...draft,scope:"studio",shopId:"bad"}),null);
  assert.equal(validateCurriculum({...draft,scope:"studio",shopId}).shopId,shopId);
  assert.equal(validateCurriculum({...draft,scope:"other"}),null);
});
test("publication requires level, duration and at least one unit",()=>{
  assert.match(publicationProblem(validateCurriculum({...complete,weeks:null})),/duration/);
  assert.match(publicationProblem(validateCurriculum({...complete,units:[]})),/unit/);
  assert.equal(publicationProblem(validateCurriculum(complete)),null);
});
test("malformed and over-limit programme inputs are rejected without coercion",()=>{
  for(const override of [{weeks:0},{weeks:"4"},{weeks:521},{level:"x".repeat(81)},{name:" "},{description:"x".repeat(3001)},{units:[{title:"",outcomes:"",criteria:""}]},{units:Array(101).fill(complete.units[0])}]) {
    assert.equal(validateCurriculum({...complete,...override}),null);
  }
});
