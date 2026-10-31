import json
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    context = browser.new_context(reduced_motion='reduce', device_scale_factor=1)
    context.route('**/*youtube*/**', lambda route: route.abort())
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    for width, height in [(1440,1000), (1024,900), (768,1024), (390,844), (320,740)]:
        page.set_viewport_size({'width':width,'height':height})
        page.goto('http://127.0.0.1:4173', wait_until='domcontentloaded', timeout=60000)
        page.wait_for_function("document.getElementById('home-mobile-navigation') !== null")
        page.wait_for_timeout(600)
        page.screenshot(path=f'.tmp/home-{width}.png', full_page=True)
        info = page.evaluate('''() => ({width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
            fonts: document.fonts.status, bodyFont: getComputedStyle(document.body).fontFamily,
            sections: [...document.querySelectorAll('body > section')].map(s => ({name:s.className,
                top:Math.round(s.getBoundingClientRect().top), height:Math.round(s.getBoundingClientRect().height)})),
            overflow: [...document.querySelectorAll('body *')].filter(e => {
                const r=e.getBoundingClientRect(); const cs=getComputedStyle(e);
                return r.width>0 && r.right>innerWidth+2 && cs.position!=='fixed'
                    && !e.closest('.swiper-wrapper, .mobile-navigation-menu, #popup-search-box');
            }).slice(0,12).map(e => ({tag:e.tagName,cls:e.className,right:Math.round(e.getBoundingClientRect().right)}))
        })''')
        print(json.dumps(info))
        if width==390:
            page.locator('header.main-header .mobile-menu-icon').click()
            assert page.locator('.mobile-navigation-menu').evaluate("e=>e.classList.contains('open-mobile-menu')")
            assert page.locator('header.main-header .mobile-menu-icon').get_attribute('aria-expanded')=='true'
            page.screenshot(path='.tmp/home-mobile-menu.png')
            page.keyboard.press('Escape')
            assert page.locator('header.main-header .mobile-menu-icon').get_attribute('aria-expanded')=='false'
            assert page.locator('.mobile-navigation-menu').evaluate('e=>e.inert')
            print('Mobile navigation and Escape: PASS')
    print('Page errors:', errors)
    browser.close()
