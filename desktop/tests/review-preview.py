"""Capture actual shared mobile renderer, with no external traffic. Node fixture only."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import subprocess, json, mimetypes, os
root=Path(__file__).resolve().parents[2]
out=root/"desktop"/"review"; out.mkdir(exist_ok=True)
def start_rpc():
 return subprocess.Popen(["node",str(root/"desktop/tests/fixture-rpc.cjs")],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def rpc(p,method,value=None):
 p.stdin.write(json.dumps({"method":method,"input":value})+"\n");p.stdin.flush()
 line=json.loads(p.stdout.readline())
 if "error" in line: raise RuntimeError(line["error"])
 return line["result"]
def screen(page,name,kind,full=False):
 assert page.locator("body").evaluate("(node)=>node.scrollWidth <= innerWidth"),name+"/"+kind+" overflow"
 page.screenshot(path=str(out/f"{kind}-{name}.png"),full_page=full,animations="disabled")
def nav(page,name):
 page.get_by_role("navigation",name="Main navigation").get_by_role("button",name=name,exact=True).click()
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox","--disable-dev-shm-usage"])
 for kind,width,height,desktop in [("phone",390,844,False),("tablet",820,1080,False),("laptop",1440,900,True),("connected-laptop",1440,900,True)]:
  connected=kind.startswith("connected-")
  proc=start_rpc()
  if connected:rpc(proc,"setMfaRequired",True)
  context=browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1,service_workers="block")
  def respond(route):
   url=route.request.url
   if url.startswith("https://localhost/"):
    name=url.split("https://localhost/",1)[1].split("?")[0] or "index.html"
    if "/" in name or name in ("..",""):route.abort();return
    path=root/"desktop"/"app"/name
    if path.is_file(): route.fulfill(body=path.read_bytes(),content_type=mimetypes.guess_type(str(path))[0] or "application/octet-stream")
    else:route.abort()
    return
   if desktop or not url.startswith("https://www.sewsiness.com/api/native/"):
    route.abort();raise AssertionError("Unexpected external request: "+url)
   cors={"Access-Control-Allow-Origin":"https://localhost","Access-Control-Allow-Headers":"Content-Type,Authorization","Access-Control-Allow-Methods":"POST,GET,OPTIONS","Cache-Control":"no-store"}
   req=route.request
   if req.method=="OPTIONS":route.fulfill(status=204,headers=cors);return
   result=rpc(proc,"request",{"endpoint":url.rsplit("/",1)[1],"method":req.method,"body":req.post_data_json if req.post_data else {},"token":req.headers.get("authorization","").removeprefix("Bearer ")})
   route.fulfill(status=result["status"],headers=cors,json=result["data"])
  context.route("**/*",respond)
  if desktop:
   context.expose_function("fixtureRpc",lambda method,value=None:rpc(proc,method,value))
   if connected:
    context.add_init_script("""window.SewsinessDesktop={connectedMode:true,request:i=>fixtureRpc("connectedRequest",i),secureSession:{read:()=>fixtureRpc("connectedRead"),write:i=>fixtureRpc("connectedWrite",i),clear:()=>fixtureRpc("connectedClear"),biometricAvailability:async()=>({available:false})}}""")
   else:
    context.add_init_script("""window.SewsinessDesktop={reviewMode:true,request:i=>fixtureRpc("request",i),secureSession:{read:()=>fixtureRpc("read"),write:i=>fixtureRpc("write",i),clear:()=>fixtureRpc("clear"),biometricAvailability:async()=>({available:false})},offline:{list:()=>fixtureRpc("list"),add:i=>fixtureRpc("add",i),sync:i=>fixtureRpc("sync",i),resolve:i=>fixtureRpc("resolve",i),stageConflict:i=>fixtureRpc("stageConflict",i),online:()=>fixtureRpc("online"),setOnline:i=>fixtureRpc("setOnline",i)}}""")
  else:
   context.expose_function("fixtureRpc",lambda method,value=None:rpc(proc,method,value))
   context.add_init_script("""globalThis.Capacitor={isNativePlatform:()=>true,getPlatform:()=> 'android',isPluginAvailable:()=>true,Plugins:{SecureSession:{read:()=>fixtureRpc("read"),write:i=>fixtureRpc("write",i),clear:()=>fixtureRpc("clear"),biometricAvailability:async()=>({available:false})}}}""")
  page=context.new_page()
  page.clock.install()
  page.on("pageerror",lambda e: print("Page error",e))
  page.goto("https://localhost/")
  page.get_by_label("Email address").wait_for()
  if not desktop:
   # Generated desktop index explicitly blocks network. For mobile, serve actual shared source
   # content with its device API origin policy unchanged.
   context.close();proc.terminate();proc.wait()
   proc=start_rpc()
   context=browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1,service_workers="block")
   def mobile_route(route):
    if route.request.url=="https://localhost/":
     route.fulfill(body=(root/"mobile/prototype/index.html").read_bytes(),content_type="text/html")
    else:respond(route)
   context.route("**/*",mobile_route)
   context.expose_function("fixtureRpc",lambda method,value=None:rpc(proc,method,value))
   context.add_init_script("""globalThis.Capacitor={isNativePlatform:()=>true,getPlatform:()=> 'android',isPluginAvailable:()=>true,Plugins:{SecureSession:{read:()=>fixtureRpc("read"),write:i=>fixtureRpc("write",i),clear:()=>fixtureRpc("clear"),biometricAvailability:async()=>({available:false})}}}""")
   page=context.new_page();page.clock.install();page.goto("https://localhost/")
   page.get_by_label("Email address").wait_for()
  screen(page,"sign-in",kind,True)
  page.get_by_label("Email address").fill("review@example.invalid")
  page.get_by_label("Password",exact=True).fill("review-only")
  page.get_by_role("button",name="Sign in",exact=True).click()
  if connected:
   page.get_by_text("Enter your authenticator or unused recovery code. Re-enter your password.").wait_for(timeout=10000)
   assert page.get_by_label("Password",exact=True).input_value()==""
   screen(page,"mfa-challenge",kind,True)
   page.get_by_label("Password",exact=True).fill("review-only")
   page.get_by_label("Authenticator or recovery code").fill("123456")
   page.get_by_role("button",name="Sign in",exact=True).click()
  try:page.get_by_role("heading",name="Sample Atelier").wait_for(timeout=10000)
  except Exception:
   print("Login failed",kind,page.locator("#auth-status").inner_text(), flush=True);raise
  assert page.get_by_role("button",name="Board",exact=True).is_enabled();assert page.get_by_role("button",name="Fittings",exact=True).is_enabled();screen(page,"home",kind)
  if desktop:
   assert page.get_by_role("button",name="Finance (planned)").is_disabled()
   screen(page,"expanded-sidebar",kind)
   page.get_by_role("button",name="Collapse menu").click();page.get_by_role("button",name="Expand menu").wait_for();assert page.get_by_role("button",name="Board",exact=True).is_enabled();screen(page,"collapsed-sidebar",kind)
   page.get_by_role("button",name="Expand menu").click()
  nav(page,"Customers");page.get_by_role("button",name="Alma Example — active").wait_for();screen(page,"customers",kind)
  page.get_by_role("button",name="Add customer",exact=True).click();page.get_by_role("heading",name="Add customer").wait_for();screen(page,"customer-add",kind,True)
  page.get_by_role("button",name="Cancel",exact=True).click();page.get_by_role("button",name="Alma Example — active").wait_for()
  page.get_by_role("button",name="Alma Example — active").click();page.get_by_role("heading",name="Alma Example").wait_for();screen(page,"customer-profile",kind,True)
  page.get_by_role("button",name="Edit profile").click();page.get_by_role("heading",name="Edit customer").wait_for();screen(page,"customer-edit",kind,True)
  page.get_by_role("button",name="Cancel",exact=True).click();page.get_by_role("heading",name="Alma Example").wait_for()
  page.get_by_role("button",name="Quick Measurements").click();page.get_by_role("heading",name="Quick Measurements").wait_for();assert page.get_by_label("Measurement unit").input_value()=="in";screen(page,"measurement-entry",kind,True)
  page.get_by_role("button",name="Cancel").click();page.get_by_role("heading",name="Alma Example").wait_for()
  page.get_by_role("button",name="2026-12-20").click();page.get_by_role("heading",name="Measurement details").wait_for();screen(page,"measurement-detail",kind,True)
  nav(page,"Orders");page.get_by_role("heading",name="Gold-trimmed linen shirt").wait_for();screen(page,"orders",kind,True)
  nav(page,"Board");page.get_by_text("Quality Check",exact=True).wait_for();screen(page,"board",kind,True)
  nav(page,"Fittings");page.get_by_role("heading",name="Burgundy occasion dress").wait_for();screen(page,"fittings-upcoming",kind,True)
  page.get_by_role("button",name="Past",exact=True).click();page.get_by_role("heading",name="Gold-trimmed linen shirt").wait_for();screen(page,"fittings-past",kind,True)
  page.get_by_role("button",name="More tools").click();page.get_by_role("heading",name="Studio tools").wait_for();screen(page,"tools",kind,True)
  if desktop and not connected:
   nav(page,"Offline work");page.get_by_role("heading",name="Offline work").wait_for()
   page.get_by_role("button",name="Simulate offline").click();page.get_by_text("Offline · demo").wait_for()
   page.get_by_label("Draft type").select_option("costing")
   page.get_by_label("Materials (GHS)").fill("120")
   page.get_by_label("Labour (GHS)").fill("65")
   page.get_by_label("Running costs (GHS)").fill("25")
   page.get_by_role("button",name="Save draft").click();page.get_by_text("Waiting to sync",exact=True).wait_for()
   assert not page.get_by_role("button",name="Sync draft").is_enabled()
   screen(page,"offline-queue",kind)
   page.get_by_role("button",name="Simulate reconnection").click();page.get_by_text("Connected · demo").wait_for()
   page.get_by_role("button",name="Simulate revision conflict").click()
   page.get_by_role("button",name="Sync draft").click();page.get_by_text("Needs review",exact=True).wait_for()
   screen(page,"revision-conflict",kind,True)
   page.get_by_role("button",name="Keep local as separate draft").click();page.get_by_text("Waiting to sync",exact=True).wait_for()
   page.get_by_role("button",name="Sync draft").click();page.get_by_text("All drafts up to date").wait_for()
   screen(page,"sync-complete",kind)
  assert page.url=="https://localhost/"
  page.clock.fast_forward(19*60_000+1000)
  page.get_by_role("alertdialog").wait_for()
  screen(page,"idle-warning",kind)
  page.clock.fast_forward(60_000)
  page.get_by_text("Session locked after inactivity. Sign in again to continue.").wait_for()
  assert not page.locator("#workspace").is_visible()
  assert not page.locator("#resume").is_visible()
  screen(page,"idle-lock",kind,True)
  context.close();proc.terminate();proc.wait()
 browser.close()
print("Actual bundled renderer navigated authenticated synthetic workspace at 390/820/1440; offline queue/conflict/resolution passed; no real API calls.")
