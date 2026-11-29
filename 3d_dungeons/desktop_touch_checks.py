"""Verify optional desktop-layout touch controls in isolated Edge profiles."""
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(__file__).with_name("index.html").resolve().as_uri() + "?test"

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    desktop = browser.new_page(viewport={"width": 1440, "height": 900})
    desktop.goto(URL)
    assert not desktop.locator("#touchControls").is_visible()
    desktop.locator("#touchMode").select_option("on")
    assert desktop.locator("#touchControls").is_visible()
    desktop.reload()
    assert desktop.locator("#touchMode").input_value() == "on"
    desktop.locator("#touchMode").select_option("auto")
    assert not desktop.locator("#touchControls").is_visible()
    desktop.reload()
    assert desktop.locator("#touchMode").input_value() == "auto"
    assert not desktop.locator("#touchControls").is_visible()
    desktop.close()
    for mobile in (False, True):
        context = browser.new_context(viewport={"width": 1440, "height": 900},
                                      has_touch=True, is_mobile=mobile)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.goto(URL)
        if not page.locator("#touchMode").is_visible():
            page.locator("#inventoryToggle").tap()
        page.locator("#touchMode").select_option("on")
        page.get_by_role("button", name="Enter the halls").tap()
        page.evaluate("""() => {
          document.getElementById('pause').addEventListener('click', () => document.documentElement.requestFullscreen(), {once:true});
        }""")
        page.locator("#pause").tap()
        page.wait_for_function("document.fullscreenElement !== null")
        page.get_by_role("button", name="Resume journey").tap()
        page.evaluate("world.traps=[];enemies=[];props=[];player.inv=1000;keys.clear()")
        assert page.locator("aside").is_visible()
        assert page.evaluate("getComputedStyle(document.querySelector('main')).display") == "grid"
        assert not page.locator("#inventoryToggle").is_visible()
        boxes = {name: page.locator("#" + name).bounding_box()
                 for name in ("movePad", "touchAttack", "touchInteract", "touchDodge", "touchHeal", "touchMana")}
        arena = page.locator(".viewport").bounding_box()
        for name, box in boxes.items():
            assert box and box["width"] >= 44 and box["height"] >= 44, (name, box)
            assert box["x"] >= arena["x"] and box["y"] >= arena["y"], (name, box, arena)
            assert box["x"] + box["width"] <= arena["x"] + arena["width"], (name, box, arena)
            assert box["y"] + box["height"] <= arena["y"] + arena["height"], (name, box, arena)
        pad, attack = boxes["movePad"], boxes["touchAttack"]
        cdp = context.new_cdp_session(page)
        direction = page.evaluate("free(player.x+70,player.y,12)?1:-1")
        start = page.evaluate("player.x")
        finger = {"x": pad["x"] + pad["width"]/2 + 30*direction,
                  "y": pad["y"] + pad["height"]/2, "id": 1}
        shot = {"x": attack["x"] + attack["width"]/2, "y": attack["y"] + attack["height"]/2, "id": 2}
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [finger]})
        page.wait_for_timeout(250)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [finger, shot]})
        page.wait_for_timeout(250)
        assert abs(page.evaluate("player.x") - start) > 10
        assert page.evaluate("keys.has(' ')&&player.cool>0")
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        assert page.evaluate("!keys.has(' ')&&!keys.has('a')&&!keys.has('d')")
        page.evaluate("saveRun()")
        page.reload()
        assert page.locator("#touchMode").input_value() == "on"
        assert page.locator("#touchControls").is_visible()
        page.get_by_role("button", name="Resume saved run").tap()
        assert page.evaluate("state") == "playing"
        page.locator("#touchMode").select_option("auto")
        assert page.locator("#touchControls").is_visible()
        page.keyboard.press("Space")
        assert page.evaluate("player.cool>0")
        assert not errors, errors
        context.close()
    browser.close()

print("Desktop fullscreen touch controls, multi-touch and persistence passed.")
