/* Home page scroll hero, phone version.
   Phones do not run the live 3D scene (assets/js/scroll-hero.js): it is too
   heavy for them. Instead they cross-fade between 13 frames pre-rendered
   from that scene (assets/img/hero3d/frames/), driven by scroll, which is
   cheap and smooth on any phone. Frame 0 is the hero's first-paint image.
   Runs only when the inline head script set html.hero-frames. */

(function () {
    var root = document.getElementById("scrollHero");
    if (!root || !document.documentElement.classList.contains("hero-frames")) return;

    var COUNT = 13; // frames f00..f12, evenly spaced from stage 1 to stage 5
    var wrap = root.querySelector(".scroll-hero-frames");
    var chapters = [].slice.call(root.querySelectorAll(".scroll-hero-chapter"));
    var frames = [];
    var anchors = [];
    var ticking = false;

    // Each chapter's scroll position when centred on screen = its stage.
    function measure() {
        var y = window.scrollY;
        anchors = chapters.map(function (c, i) {
            var r = c.getBoundingClientRect();
            return i === 0 ? 0 : y + r.top + r.height / 2 - window.innerHeight / 2;
        });
    }

    function stage() {
        var y = window.scrollY;
        if (y <= anchors[0]) return 1;
        for (var i = 0; i < anchors.length - 1; i++) {
            if (y < anchors[i + 1]) return 1 + i + (y - anchors[i]) / Math.max(1, anchors[i + 1] - anchors[i]);
        }
        return 5;
    }

    // Frame 0 (the first-paint image) sits underneath; frame i is shown fully
    // and frame i+1 fades in on top of it.
    function render() {
        ticking = false;
        var x = (stage() - 1) * (COUNT - 1) / 4;
        var i = Math.min(COUNT - 1, Math.max(0, Math.floor(x)));
        var t = x - i;
        for (var k = 1; k < COUNT; k++) {
            var o = k < i ? 0 : k === i ? 1 : k === i + 1 ? t : 0;
            // Keep earlier frames opaque under a frame that is still loading.
            if (k < i && frames[i] && !frames[i].complete) o = 1;
            frames[k].style.opacity = o;
        }
    }

    function request() {
        if (!ticking) {
            ticking = true;
            requestAnimationFrame(render);
        }
    }

    for (var k = 1; k < COUNT; k++) {
        var img = document.createElement("img");
        img.alt = "";
        img.decoding = "async";
        img.setAttribute("aria-hidden", "true");
        frames[k] = img;
        wrap.appendChild(img);
    }

    // Download the frames after the page has loaded, in build order.
    function loadFrames() {
        for (var k = 1; k < COUNT; k++) {
            frames[k].src = "assets/img/hero3d/frames/f" + (k < 10 ? "0" : "") + k + ".webp";
            frames[k].onload = request;
        }
    }
    if (document.readyState === "complete") setTimeout(loadFrames, 200);
    else window.addEventListener("load", function () { setTimeout(loadFrames, 200); });

    if ("IntersectionObserver" in window) {
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) { e.target.classList.toggle("is-visible", e.isIntersecting); });
        }, { threshold: 0.35 });
        chapters.forEach(function (c) { io.observe(c); });
    }

    measure();
    render();
    root.classList.add("is-ready");
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", function () { measure(); request(); });
    window.addEventListener("load", function () { measure(); request(); });
})();
