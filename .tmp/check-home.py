import json
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    context = browser.new_context(reduced_motion='reduce', viewport={'width':1440,'height':1000})
    context.route('**/*youtube*/**', lambda route: route.abort())
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://127.0.0.1:4173', wait_until='domcontentloaded', timeout=60000)
    page.wait_for_function("document.getElementById('home-mobile-navigation') !== null")
    page.evaluate("document.querySelectorAll('img').forEach(img=>img.loading='eager')")
    page.wait_for_function("Array.from(document.images).every(img=>img.complete)")
    for section in page.locator('body > section').all():
        section.scroll_into_view_if_needed()
        page.wait_for_timeout(100)
    page.wait_for_timeout(400)
    print('Broken images:',page.evaluate("Array.from(document.images).filter(i=>!i.naturalWidth).map(i=>i.getAttribute('src'))"))
    print('Stats:', page.locator('.counter-content .odometer').evaluate_all('els=>els.map(e=>e.odometer.value)'))
    page.evaluate('window.scrollTo(0,0)')
    page.wait_for_timeout(200)
    page.screenshot(path='.tmp/home-final-desktop.png',full_page=True)
    page.screenshot(path='.tmp/hero-final.png')
    print('Hero styles:', page.locator('.swiper-slide-active .slider-caption.big h1').evaluate("e=>({color:getComputedStyle(e).color,font:getComputedStyle(e).fontFamily,weight:getComputedStyle(e).fontWeight})"))
    print('Font faces:', page.evaluate("Array.from(document.fonts).map(f=>({family:f.family,status:f.status}))"))
    page.locator('body > header.main-header .dl-search-icon').click()
    assert page.locator('body').evaluate("e=>e.classList.contains('open-search-box')")
    page.locator('.search-close').click()
    assert not page.locator('body').evaluate("e=>e.classList.contains('open-search-box')")
    print('Search open/close: PASS')
    page.locator('#estimateCalculateBtn').click()
    assert page.locator('#estimateMobile').evaluate("e=>e.classList.contains('input-error')")
    page.locator('#houseType').select_option('ROOFED')
    page.locator('#houseArea').fill('1000')
    page.locator('#landPerch').fill('5')
    page.locator('#estimateEmail').fill('ui-test@example.test')
    assert page.locator('#budgetCost').text_content()=='LKR 6,000,000'
    assert page.locator('#premiumCost').text_content()=='LKR 30,000,000'
    assert not page.locator('#estimateMobile').evaluate("e=>e.classList.contains('input-error')")
    assert not page.locator('#estimateResults').is_visible()
    print('Calculator rates, validation and hidden result behavior: PASS (no lead sent)')
    page.locator('.project-section').scroll_into_view_if_needed()
    before = page.locator('.project-carousel').evaluate('e=>e.swiper.realIndex')
    page.locator('.project-section .swiper-next').click()
    page.wait_for_timeout(1100)
    after = page.locator('.project-carousel').evaluate('e=>e.swiper.realIndex')
    assert before != after
    print('Project carousel: PASS')
    page.locator('.project-section .swiper-slide-active .venobox').click()
    page.wait_for_selector('.vbox-overlay',state='visible')
    page.locator('.vbox-close').click()
    print('Project lightbox: PASS')
    page.evaluate('window.scrollTo(0,1100)')
    page.wait_for_timeout(100)
    assert page.locator('.sticky-header').evaluate("e=>e.classList.contains('sticky-fixed-top')")
    page.locator('#scroll-top').click()
    page.wait_for_timeout(800)
    assert page.evaluate('window.scrollY') < 5
    print('Sticky header and back to top: PASS')
    page.set_viewport_size({'width':390,'height':844})
    page.goto('http://127.0.0.1:4173',wait_until='domcontentloaded')
    page.wait_for_function("document.getElementById('home-mobile-navigation') !== null")
    page.evaluate("document.querySelectorAll('img').forEach(img=>img.loading='eager')")
    page.wait_for_function("Array.from(document.images).every(img=>img.complete)")
    for section in page.locator('body > section').all():
        section.scroll_into_view_if_needed()
        page.wait_for_timeout(80)
    page.evaluate('window.scrollTo(0,0)')
    page.screenshot(path='.tmp/home-final-mobile.png',full_page=True)
    page.locator('body > header.main-header .mobile-menu-icon').focus()
    page.keyboard.press('Enter')
    assert page.locator('body > header.main-header .mobile-menu-icon').get_attribute('aria-expanded')=='true'
    assert page.evaluate('document.activeElement.id')=='mobile-menu-close'
    page.keyboard.press('Shift+Tab')
    assert page.evaluate("document.activeElement.textContent.trim()")=='Contact'
    page.keyboard.press('Tab')
    assert page.evaluate('document.activeElement.id')=='mobile-menu-close'
    page.keyboard.press('Escape')
    assert page.locator('body > header.main-header .mobile-menu-icon').get_attribute('aria-expanded')=='false'
    print('Mobile menu keyboard navigation, focus trap and Escape: PASS')
    for width in [320,390,576,767,768,992,993,1024,1440,1920]:
        page.set_viewport_size({'width':width,'height':900})
        page.wait_for_timeout(100)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), f'Overflow at {width}'
    print('Responsive overflow checks at 10 widths (320-1920px): PASS')
    print('Page errors:',errors)
    browser.close()
