"""Synthetic, intercepted HTTP only; never logs in to Sewsiness or calls production."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, mimetypes, os
root = Path(__file__).resolve().parents[1]
prototype = root / "prototype"
roles = {"role":"madam"}
state = {"revoked":False}
requests = []
def respond(route):
    url = route.request.url
    if url.startswith("https://localhost/"):
        name = url.split("https://localhost/")[1].split("?")[0] or "index.html"
        path = prototype / name
        if name == "brand-icon.png": path = root.parent / "public/icon-512.png"
        if name == "atelier-login.jpg": path = root.parent / "public/atelier-login.jpg"
        if path.is_file() and name not in ("","..") and "/" not in name:
            route.fulfill(body=path.read_bytes(), content_type=mimetypes.guess_type(str(path))[0] or "application/octet-stream")
        else: route.abort()
        return
    if not url.startswith("https://www.sewsiness.com/api/native/"):
        route.abort()
        raise AssertionError("Unexpected external request")
    endpoint = url.rsplit("/",1)[1]
    requests.append(endpoint)
    cors={"Access-Control-Allow-Origin":"https://localhost","Access-Control-Allow-Headers":"Content-Type,Authorization","Access-Control-Allow-Methods":"POST,GET,OPTIONS","Cache-Control":"no-store"}
    if route.request.method=="OPTIONS": route.fulfill(status=204,headers=cors); return
    token="sna_"+"a"*43
    assert route.request.method in ("POST","GET")
    if endpoint not in ("health","login","refresh"):
        assert route.request.headers.get("authorization")=="Bearer "+token or endpoint=="logout"
    data={
      "health":{"ok":True,"service":"sewsiness-native","version":1},
      "login":{"accessToken":token,"refreshToken":"snr_"+"b"*43,"accessExpiresAt":"2099-01-01T00:00:00Z","refreshExpiresAt":"2099-01-02T00:00:00Z"},
      "workspace":{"userId":"synthetic-user","shopId":"synthetic-shop","studioName":"Sample Atelier","role":roles["role"],"navigation":[{"key":key,"label":label} for key,label in [("dashboard","Dashboard"),("customers","Customers"),("orders","Orders"),("finance","Finance"),("academy","Academy")]]},
      "dashboard":{"metrics":[{"key":"customers","label":"Customers","value":24},{"key":"orders","label":"Orders","value":13},{"key":"tasks","label":"Tasks","value":5}] if roles["role"]=="madam" else []},
      "customers":{"customers":[{"id":"synthetic-id","name":"Example Customer","status":"active"}],"nextOffset":None},
      "customer-profile":{"customer":{"id":"synthetic-id","name":"Example Customer","city":"Example town"},"measurements":[],"orders":[]},
      "orders":{"orders":[{"garment_design":"Linen shirt","customer_name":"Example Customer","status":"Confirmed","priority":"Normal","order_date":"2026-12-01","delivery_date":"2027-01-03"}],"nextOffset":None},
      "logout":{}
    }
    if endpoint not in data: raise AssertionError("Unapproved endpoint "+endpoint)
    if state["revoked"] and endpoint=="orders":
        route.fulfill(status=401,headers=cors,json={"error":"Unauthorized"})
    else: route.fulfill(status=200,headers=cors,json=data[endpoint])

with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox","--disable-dev-shm-usage"])
  for width,height in [(390,844),(768,1024),(320,740)]:
    context=browser.new_context(viewport={"width":width,"height":height},service_workers="block")
    context.route("**/*",respond)
    context.add_init_script("""let token; globalThis.Capacitor={isNativePlatform:()=>true,getPlatform:()=> 'android',isPluginAvailable:()=>true,Plugins:{SecureSession:{read:async()=>({token}),write:async(o)=>{token=o.token},clear:async()=>{token=null},biometricAvailability:async()=>({available:false})}}}""")
    page=context.new_page()
    roles["role"]="madam"; state["revoked"]=False
    page.goto("https://localhost/")
    page.get_by_label("Email address").fill("fixture@example.invalid")
    page.get_by_label("Password",exact=True).fill("fixture-only")
    page.get_by_role("button",name="Sign in",exact=True).click()
    page.get_by_role("heading",name="Sample Atelier").wait_for()
    assert page.locator("body").evaluate("(node)=>node.scrollWidth <= innerWidth")
    assert page.locator("#workspace a").count()==0
    nav=page.get_by_role("navigation",name="Main navigation")
    if width==390: page.screenshot(path=str(root.parent/"standalone-native-home.png"),full_page=True)
    nav.get_by_role("button",name="Customers").click()
    page.get_by_role("button",name="Example Customer — active").wait_for()
    assert page.get_by_role("button",name="Add customer").is_visible()
    page.get_by_role("button",name="Example Customer — active").click()
    page.get_by_role("button",name="Edit profile").wait_for()
    assert page.get_by_role("button",name="Quick Measurements").is_visible()
    nav.get_by_role("button",name="Orders").click()
    page.get_by_role("heading",name="Linen shirt").wait_for()
    if width==390: page.screenshot(path=str(root.parent/"standalone-native-orders.png"),full_page=True)
    page.get_by_role("button",name="More tools").click()
    page.get_by_text("Finance",exact=True).wait_for()
    assert page.get_by_text("Planned",exact=True).count()>=2
    assert page.locator("#workspace a").count()==0
    if width==390: page.screenshot(path=str(root.parent/"standalone-native-tools.png"),full_page=True)
    state["revoked"]=True
    nav.get_by_role("button",name="Orders").click()
    page.get_by_label("Email address").wait_for()
    assert not page.locator("#workspace").is_visible()
    assert not page.get_by_text("Example Customer",exact=True).is_visible()
    roles["role"]="staff"; state["revoked"]=False
    page.get_by_label("Email address").fill("fixture@example.invalid")
    page.get_by_label("Password",exact=True).fill("fixture-only")
    page.get_by_role("button",name="Sign in",exact=True).click()
    page.get_by_role("heading",name="Sample Atelier").wait_for()
    assert nav.get_by_role("button",name="Customers").count()==0
    assert page.get_by_text("No studio statistics available for your role.").is_visible()
    assert page.url=="https://localhost/"
    context.close()
  browser.close()
assert not set(requests)-{"health","login","workspace","dashboard","customers","customer-profile","orders"}
print("Synthetic native shell: owner/staff, local tabs, role isolation, revoked access, 320/390/768 viewport checks passed.")
