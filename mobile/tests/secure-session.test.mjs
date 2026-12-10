import test from "node:test";
import assert from "node:assert/strict";
import { createSecureSession } from "../prototype/secure-session.js";
import { createDeviceSession } from "../prototype/device-session.js";
const accessToken = "sna_"+"a".repeat(43);
const refreshToken = "snr_"+"b".repeat(43);
test("persists only refresh credential and clears session", async () => {
  let stored;
  const session = createSecureSession({
    read: async()=>({token:stored}),
    write: async({token})=>{stored=token;},
    clear: async()=>{stored=undefined;}
  });
  await session.accept({accessToken,refreshToken});
  assert.equal(stored,refreshToken);
  assert.equal(session.getAccess(),accessToken);
  assert.equal(await session.readRefresh(),refreshToken);
  await session.clear();
  assert.equal(session.getAccess(),null);
  assert.equal(await session.readRefresh(),null);
});
test("failed persistence never exposes access token", async()=>{
  const session=createSecureSession({read:async()=>({}),write:async()=>{throw Error("failure");},clear:async()=>{}});
  await assert.rejects(session.accept({accessToken,refreshToken}));
  assert.equal(session.getAccess(),null);
});
test("missing native plugin and web environment fail closed",async()=>{
  assert.throws(()=>createDeviceSession({isNativePlatform:()=>false}));
  assert.throws(()=>createDeviceSession({isNativePlatform:()=>true,getPlatform:()=>"android",isPluginAvailable:()=>false}));
  await assert.rejects(createSecureSession(null).readRefresh());
});
test("invalid refresh credentials are rejected",async()=>{
  const session=createSecureSession({read:async()=>({token:"bad"}),write:async()=>assert.fail("unexpected write"),clear:async()=>{}});
  await assert.rejects(session.readRefresh());
  await assert.rejects(session.accept({accessToken,refreshToken:"bad"}));
});

test("logout invalidates an in-flight credential write", async()=>{
  let release, started;
  const writing = new Promise(resolve=>{started=resolve;});
  const gate = new Promise(resolve=>{release=resolve;});
  let stored;
  const session=createSecureSession({
    read:async()=>({token:stored}),
    write:async({token})=>{started(); await gate; stored=token;},
    clear:async()=>{stored=undefined;}
  });
  const pending=session.accept({accessToken,refreshToken});
  const rejected=assert.rejects(pending,/Session cancelled/);
  await writing;
  const clearing=session.clear();
  release();
  await rejected;
  assert.equal(session.getAccess(),null);
  await clearing;
  assert.equal(await session.readRefresh(),null);
});
