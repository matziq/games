"""Verify directional destruction debris with desktop and touch input."""
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(__file__).with_name("index.html").resolve().as_uri() + "?test"
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    for touch in (False, True):
        context = browser.new_context(viewport={"width": 915 if touch else 1440,
                                                "height": 412 if touch else 900},
                                      has_touch=touch, is_mobile=touch)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.goto(URL)
        start = page.get_by_role("button", name="Enter the halls")
        start.tap() if touch else start.click()
        page.evaluate("""() => {
          world.tiles.fill(1);world.seen.fill(1);world.traps=[];enemies=[];loot=[];debris=[];
          player.inv=1000;player.angle=0;player.cool=0;
          player.weapon={...weaponTypes.sword,kind:'sword',name:'Sword',damage:50,color:'#dddddd'};
          props=[{x:player.x+50,y:player.y,type:'crate',hp:1,open:false}];
        }""")
        if touch:
            page.locator("#touchAttack").tap()
        else:
            page.keyboard.press("Space")
        data = page.evaluate("""() => ({
          count:debris.length,broken:props[0].broken,blocked:blocksShot(props[0]),
          outward:debris.every(p=>p.vx>0),origin:props[0].x,loot:loot.length
        })""")
        assert data["count"] == 10 and data["broken"] and data["blocked"] and data["outward"], data
        page.wait_for_timeout(200)
        assert page.evaluate("debris.length>0&&debris.every(p=>p.x>props[0].x)")
        page.locator("#pause").tap() if touch else page.locator("#pause").click()
        ages = page.evaluate("debris.map(p=>p.age)")
        page.wait_for_timeout(250)
        assert page.evaluate("debris.map(p=>p.age)") == ages
        resume = page.get_by_role("button", name="Resume journey")
        resume.tap() if touch else resume.click()
        page.wait_for_timeout(1100)
        assert page.evaluate("debris.length===0&&props[0].broken&&blocksShot(props[0])")
        assert not errors, errors
        context.close()
    browser.close()

print("Desktop and touch destruction debris checks passed.")
