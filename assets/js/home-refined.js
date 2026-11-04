/* Accessibility for the homepage controls after the shared menu is created. */
if (window.jQuery) {
    window.jQuery(function () {
        const toggles = Array.from(document.querySelectorAll('header.main-header .mobile-menu-icon'));
        const menu = document.querySelector('.mobile-navigation-menu');
        const close = document.getElementById('mobile-menu-close');

        if (toggles.length && menu && close) {
            const desktop = window.matchMedia('(min-width: 993px)');
            const backdrop = document.createElement('button');
            let menuIsOpen = false;
            let activeToggle = toggles[0];
            let lockedScrollX = 0;
            let lockedScrollY = 0;
            let previousBodyTop = '';

            menu.id = 'home-mobile-navigation';
            menu.setAttribute('aria-label', 'Main navigation');
            menu.setAttribute('role', 'navigation');
            close.type = 'button';
            close.setAttribute('aria-label', 'Close navigation');

            backdrop.type = 'button';
            backdrop.className = 'home-menu-backdrop';
            backdrop.tabIndex = -1;
            backdrop.hidden = true;
            backdrop.setAttribute('aria-label', 'Close navigation');
            menu.before(backdrop);

            function visibleControls() {
                return Array.from(menu.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(function (element) {
                    return element.tabIndex >= 0 && element.getClientRects().length > 0
                        && window.getComputedStyle(element).visibility !== 'hidden'
                        && !element.closest('[inert]');
                });
            }

            function setMenu(open, restoreFocus) {
                open = open && !desktop.matches;
                const wasOpen = menuIsOpen;
                menuIsOpen = open;

                if (open && !wasOpen) {
                    lockedScrollX = window.scrollX;
                    lockedScrollY = window.scrollY;
                    previousBodyTop = document.body.style.top;
                    document.body.style.top = '-' + lockedScrollY + 'px';
                }

                document.body.classList.toggle('home-menu-open', open);
                if (!open && wasOpen) {
                    document.body.style.top = previousBodyTop;
                    window.scrollTo({ left: lockedScrollX, top: lockedScrollY, behavior: 'instant' });
                    if (restoreFocus && activeToggle.getClientRects().length) {
                        activeToggle.focus({ preventScroll: true });
                    } else if (menu.contains(document.activeElement)) {
                        document.activeElement.blur();
                    }
                }

                menu.classList.toggle('open-mobile-menu', open);
                toggles.forEach(function (toggle) {
                    toggle.classList.toggle('menu-open', open);
                    toggle.setAttribute('aria-expanded', String(open));
                    toggle.setAttribute('aria-controls', menu.id);
                });
                menu.setAttribute('aria-hidden', String(!open));
                menu.inert = !open;
                backdrop.hidden = !open;

                if (open && !wasOpen) close.focus({ preventScroll: true });
            }

            setMenu(false, false);
            toggles.forEach(function (toggle) {
                toggle.addEventListener('click', function () {
                    activeToggle = toggle;
                    // The shared menu handler toggles its class before this listener.
                    setMenu(menu.classList.contains('open-mobile-menu'), false);
                });
            });
            close.addEventListener('click', function () {
                setMenu(false, true);
            });
            backdrop.addEventListener('click', function () {
                setMenu(false, true);
            });
            menu.addEventListener('click', function (event) {
                if (event.target.closest('a[href]')) setMenu(false, false);
            });

            document.addEventListener('keydown', function (event) {
                if (!menuIsOpen) return;

                if (event.key === 'Escape') {
                    event.preventDefault();
                    setMenu(false, true);
                }

                if (event.key === 'Tab') {
                    const controls = visibleControls();
                    const first = controls[0];
                    const last = controls[controls.length - 1];
                    if (!first) return;

                    if (!menu.contains(document.activeElement)) {
                        event.preventDefault();
                        (event.shiftKey ? last : first).focus();
                    } else if (event.shiftKey && document.activeElement === first) {
                        event.preventDefault();
                        last.focus();
                    } else if (!event.shiftKey && document.activeElement === last) {
                        event.preventDefault();
                        first.focus();
                    }
                }
            });

            desktop.addEventListener('change', function (event) {
                if (event.matches) setMenu(false, false);
            });
        }

        document.querySelectorAll('a:has(> i:only-child)').forEach(function (link) {
            const icon = link.querySelector('i');
            const platform = ['facebook', 'linkedin', 'twitter', 'instagram'].find(function (name) {
                return icon.className.includes('la-' + name);
            });
            if (platform && !link.hasAttribute('aria-label')) {
                link.setAttribute('aria-label', platform.charAt(0).toUpperCase() + platform.slice(1));
                icon.setAttribute('aria-hidden', 'true');
            }
        });

        const scrollTop = document.getElementById('scroll-top');
        if (scrollTop) scrollTop.setAttribute('aria-label', 'Back to top');
    });
}
