/* Accessibility for the homepage controls after the shared menu is created. */
if (window.jQuery) {
    window.jQuery(function () {
        const toggle = document.querySelector('header.main-header .mobile-menu-icon');
        const menu = document.querySelector('.mobile-navigation-menu');
        const close = document.getElementById('mobile-menu-close');

        if (toggle && menu && close) {
            menu.id = 'home-mobile-navigation';
            menu.setAttribute('aria-label', 'Main navigation');
            menu.setAttribute('role', 'navigation');
            close.setAttribute('aria-label', 'Close navigation');

            function syncMenu() {
                const open = menu.classList.contains('open-mobile-menu');
                toggle.setAttribute('aria-expanded', String(open));
                menu.inert = !open;
                if (open) close.focus();
            }

            syncMenu();
            toggle.addEventListener('click', syncMenu);
            close.addEventListener('click', function () {
                syncMenu();
                toggle.focus();
            });

            document.addEventListener('keydown', function (event) {
                if (!menu.classList.contains('open-mobile-menu')) return;

                if (event.key === 'Escape') {
                    toggle.click();
                    toggle.focus();
                }

                if (event.key === 'Tab') {
                    const links = Array.from(menu.querySelectorAll('button, a[href]'));
                    const first = links[0];
                    const last = links[links.length - 1];
                    if (event.shiftKey && document.activeElement === first) {
                        event.preventDefault();
                        last.focus();
                    } else if (!event.shiftKey && document.activeElement === last) {
                        event.preventDefault();
                        first.focus();
                    }
                }
            });

            window.matchMedia('(min-width: 993px)').addEventListener('change', function (event) {
                if (event.matches && menu.classList.contains('open-mobile-menu')) {
                    toggle.click();
                }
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
