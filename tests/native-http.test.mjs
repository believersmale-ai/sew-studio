import test from "node:test";
import assert from "node:assert/strict";
import { readNativeJson, nativeOriginAllowed, nativeHeaders } from "../src/lib/native/http.ts";

const request = (body, headers = {"content-type":"application/json"}) =>
  new Request("https://example.invalid/api/native/login", {method:"POST",body,headers});

test("accepts JSON objects and rejects malformed or non-object JSON", async () => {
  assert.deepEqual(await readNativeJson(request('{"email":"test@example.invalid"}')), {ok:true,body:{email:"test@example.invalid"}});
  for (const body of ["null","[]","123","{"]) assert.deepEqual(await readNativeJson(request(body)),{ok:false,status:400});
});

test("rejects unsupported media types and oversized bodies", async () => {
  assert.deepEqual(await readNativeJson(request("{}",{"content-type":"text/plain"})),{ok:false,status:415});
  assert.deepEqual(await readNativeJson(request("{}",{"content-type":"application/json","content-length":"8193"})),{ok:false,status:413});
  assert.deepEqual(await readNativeJson(request(JSON.stringify({value:"x".repeat(8192)}))),{ok:false,status:413});
});

test("rejects invalid UTF-8", async () => {
  assert.deepEqual(await readNativeJson(request(new Uint8Array([0xff,0xfe]))),{ok:false,status:400});
});

test("enforces native origin allowlist and no-store responses", () => {
  for (const origin of ["capacitor://localhost","https://localhost","https://untrusted.example"]) {
    const req=request("{}",{"content-type":"application/json",origin});
    const allowed=origin!=="https://untrusted.example";
    assert.equal(nativeOriginAllowed(req),allowed);
    assert.equal(nativeHeaders(req).get("access-control-allow-origin"),allowed?origin:null);
    assert.equal(nativeHeaders(req).get("cache-control"),"no-store");
  }
});
