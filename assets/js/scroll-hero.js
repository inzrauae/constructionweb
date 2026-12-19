/* Home page scroll hero.
   A two-storey house builds itself in five stages as the visitor scrolls:
   01 foundation, 02 structure, 03 brickwork, 04 finishing, 05 completed home.
   The scene is pinned behind the chapter text in index.html (.scroll-hero)
   and styled by assets/css/scroll-hero.css. The sun moves from midday to a
   tropical sunset over the build, and the house lights come on at the end.
   Without WebGL2, import maps, or with reduced motion, the inline head
   script never adds html.hero-3d and this module exits, leaving the static
   render. */

import * as THREE from "three";
import { Sky } from "three/addons/objects/Sky.js";

const root = document.getElementById("scrollHero");
const html = document.documentElement;

if (root && html.classList.contains("hero-3d")) {
    start().catch((err) => {
        html.classList.remove("hero-3d");
        console.error("scroll hero:", err);
    });
}

// Hand the main thread back between heavy steps so taps and scrolls stay
// responsive while the scene is being built.
function yieldToMain() {
    if (window.scheduler && typeof window.scheduler.yield === "function") return window.scheduler.yield();
    return new Promise((resolve) => setTimeout(resolve, 0));
}

async function start() {
    const stage = root.querySelector(".scroll-hero-stage");
    const canvas = root.querySelector(".scroll-hero-canvas");
    const chapters = [...root.querySelectorAll(".scroll-hero-chapter")];
    const stepButtons = [...root.querySelectorAll(".scroll-hero-steps button")];

    /* ---------- helpers ---------- */
    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (t) => t * t * (3 - 2 * t);
    const easeOut = (t) => 1 - Math.pow(1 - t, 3);
    const easeBack = (t) => {
        const c = 1.4;
        return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
    };
    const rand = mulberry32(20261219);
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;

    /* ---------- renderer, scene, camera ---------- */
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.55;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Production: skip per-program error queries, which stall on the GPU.
    renderer.debug.checkShaderErrors = false;
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2("#c3ccd6", 0.0042);

    const camera = new THREE.PerspectiveCamera(35, 1, 0.3, 2000);

    // Physically based sky with drifting clouds; it also lights the scene.
    const sky = new Sky();
    sky.scale.setScalar(1500);
    const U = sky.material.uniforms;
    U.cloudCoverage.value = 0.32;
    U.cloudDensity.value = 0.45;
    U.cloudScale.value = 0.00022;
    scene.add(sky);

    const envScene = new THREE.Scene();
    const envSky = new Sky();
    envSky.material = sky.material;
    envSky.scale.setScalar(1500);
    envScene.add(envSky);
    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT = null;
    let envElevation = 999;
    let envStamp = 0;

    const hemi = new THREE.HemisphereLight("#e8eefa", "#7a6040", 0.45);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight("#fff3e0", 4.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 160 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 3;
    scene.add(sun, sun.target);

    /* ---------- materials ---------- */
    const T = await buildTextures();
    const std = (opts) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...opts });
    const withBump = (tex, scale) => ({ map: tex, bumpMap: tex, bumpScale: scale });

    const M = {
        concrete: std({ color: "#dcd6cc", ...withBump(T.concrete, 0.6) }),
        slab: std({ color: "#cbc5ba", ...withBump(T.concrete, 0.6) }),
        rebar: std({ color: "#7a3c22", metalness: 0.5, roughness: 0.55 }),
        soil: std({ ...withBump(T.soil, 1.5), roughness: 1 }),
        mound: std({ map: T.soil, roughness: 1, flatShading: true }),
        brick: std({ ...withBump(T.brick, 1.2) }),
        plaster: std({ color: "#f6f1e7", ...withBump(T.plaster, 0.3), roughness: 0.92 }),
        timber: std({ ...withBump(T.timber, 0.4), roughness: 0.55 }),
        props: std({ color: "#b89466", roughness: 0.85 }),
        stone: std({ ...withBump(T.stone, 2.2), roughness: 0.85 }),
        paving: std({ ...withBump(T.paving, 0.8), roughness: 0.9 }),
        sand: std({ color: "#e0c38c", ...withBump(T.soil, 0.8), roughness: 1 }),
        cement: std({ color: "#d9d6cc", roughness: 0.95 }),
        glass: std({
            color: "#7f97aa", metalness: 1, roughness: 0.04, envMapIntensity: 1.2,
            emissive: new THREE.Color("#ffb766"), emissiveMap: T.interior, emissiveIntensity: 0,
        }),
        frame: std({ color: "#1d1f22", metalness: 0.6, roughness: 0.4 }),
        steel: std({ color: "#b9bcc0", metalness: 0.9, roughness: 0.3 }),
        lamp: std({ color: "#2a2a2a", emissive: new THREE.Color("#ffd08a"), emissiveIntensity: 0 }),
        trunk: std({ map: T.bark, roughness: 1 }),
        frond: std({ map: T.frond, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }),
        leaf: std({ ...withBump(T.leaf, 1.5), roughness: 0.85 }),
        grassField: std({ ...withBump(T.grass, 0.6), roughness: 1 }),
        asphalt: std({ ...withBump(T.asphalt, 0.5), roughness: 0.95 }),
        roofTile: std({ ...withBump(T.tile, 1.2), roughness: 0.8 }),
        neighbour: std({ ...withBump(T.plaster, 0.3), roughness: 0.92 }),
    };
    const lawnMat = std({ ...withBump(T.grass, 0.6), roughness: 1, transparent: true, opacity: 0, depthWrite: false });
    const sharedFrond = frondGeometry(4.2);
    const shrubGeo = blobGeometry(1, 2);

    /* ---------- build-step registry ---------- */
    const steps = [];
    const house = new THREE.Group();
    scene.add(house);

    function reg(obj, a, b, type = "grow", out = null) {
        obj.userData.base = { y: obj.position.y, s: obj.scale.clone() };
        steps.push({ obj, a, b, type, out });
        obj.visible = false;
        return obj;
    }

    // Box with its origin at the middle of its base and UVs in metres, so the
    // tiled textures keep a real-world scale on every face.
    function box(w, h, d, mat, x = 0, y = 0, z = 0) {
        const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
        const uv = g.attributes.uv;
        const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
        for (let f = 0; f < 6; f++) {
            for (let v = 0; v < 4; v++) {
                const i = f * 4 + v;
                uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
            }
        }
        const m = new THREE.Mesh(g, mat);
        m.position.set(x, y, z);
        return m;
    }
    const add = (obj, parent = house) => (parent.add(obj), obj);

    /* ---------- the plot ---------- */
    const GF = 0.47;
    const FF = 3.67;
    const RF = 6.67;
    const colX = [-6, -2, 2, 6];
    const colZ = [-4, 0, 4];
    const points = [];
    colX.forEach((x) => colZ.forEach((z) => points.push([x, z])));
    const canopyCols = [[0.8, 5.9], [3.8, 5.9]];

    const plotSoil = new THREE.Mesh(planeXZ(26, 24), M.soil);
    plotSoil.position.set(0, 0.005, 1);
    house.add(plotSoil);
    const lawn = new THREE.Mesh(planeXZ(24, 22), lawnMat);
    lawn.position.set(0, 0.02, 1);
    house.add(lawn);

    /* ---------- 01 Foundation ---------- */
    const mounds = [[-9.5, -6.5], [9, -6], [-10, 3.5], [9.6, 4.5], [-4.5, -8.2], [5.5, 9]];
    mounds.forEach(([x, z], i) => {
        const g = jitter(new THREE.DodecahedronGeometry(1.5, 1), 0.25, 31 + i);
        const m = add(new THREE.Mesh(g, M.mound));
        m.scale.set(1.5 + rand() * 0.8, 0.45 + rand() * 0.15, 1.2 + rand() * 0.6);
        m.position.set(x, -0.1, z);
        m.rotation.y = rand() * 3;
        reg(m, 0.02 + i * 0.03, 0.3 + i * 0.03, "pop", [3.0, 3.4]);
    });

    [...points, ...canopyCols].forEach(([x, z], i) => {
        reg(add(box(1.2, 0.25, 1.2, M.concrete, x, 0, z)), 0.05 + i * 0.012, 0.3 + i * 0.012);
    });

    const rebar = new THREE.Group();
    const barGeo = new THREE.CylinderGeometry(0.016, 0.016, 1.6, 5).translate(0, 0.8, 0);
    const tieGeo = new THREE.TorusGeometry(0.17, 0.008, 3, 4).rotateX(Math.PI / 2).rotateY(Math.PI / 4);
    [...points, ...canopyCols].forEach(([x, z]) => {
        [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12], [0, -0.12], [0, 0.12]].forEach(([dx, dz]) => {
            const b = new THREE.Mesh(barGeo, M.rebar);
            b.position.set(x + dx, 0, z + dz);
            rebar.add(b);
        });
        for (let y = 0.15; y < 1.6; y += 0.25) {
            const t = new THREE.Mesh(tieGeo, M.rebar);
            t.position.set(x, y, z);
            rebar.add(t);
        }
    });
    rebar.position.y = 0.25;
    reg(add(rebar), 0.25, 0.5, "grow", [1.0, 1.25]);

    colZ.forEach((z, i) => reg(add(box(12.3, 0.35, 0.3, M.concrete, 0, 0, z)), 0.4 + i * 0.04, 0.65 + i * 0.04));
    colX.forEach((x, i) => reg(add(box(0.3, 0.35, 8.3, M.concrete, x, 0, 0)), 0.45 + i * 0.04, 0.7 + i * 0.04));
    reg(add(box(12.4, 0.12, 8.4, M.slab, 0, 0.35, 0)), 0.7, 1.0, "drop");

    /* ---------- 02 Structure ---------- */
    points.forEach(([x, z], i) => reg(add(box(0.4, FF - 0.2 - GF, 0.4, M.concrete, x, GF, z)), 1.0 + i * 0.02, 1.2 + i * 0.02));
    canopyCols.forEach(([x, z], i) => reg(add(box(0.35, FF - 0.2, 0.35, M.concrete, x, 0, z)), 1.1 + i * 0.03, 1.3 + i * 0.03));

    // Timber props under each slab while it cures, struck later.
    const props = (y0, h, a, out) => {
        const g = new THREE.Group();
        for (let x = -5; x <= 5; x += 1.25) {
            for (let z = -3.2; z <= 3.2; z += 1.6) {
                g.add(box(0.07, h, 0.07, M.props, x + (rand() - 0.5) * 0.2, 0, z + (rand() - 0.5) * 0.2));
            }
        }
        for (let x = -5; x <= 5; x += 2.5) g.add(box(0.1, 0.1, 7, M.props, x, h - 0.1, 0));
        g.position.y = y0;
        reg(add(g), a, a + 0.15, "grow", out);
    };
    props(GF, FF - 0.2 - GF, 1.22, [2.2, 2.45]);
    props(FF, RF - FF, 1.68, [2.6, 2.85]);

    reg(add(box(12.4, 0.2, 8.4, M.slab, 0, FF - 0.2, 0)), 1.3, 1.5, "drop");
    reg(add(box(3.8, 0.2, 2.2, M.slab, 2.3, FF - 0.2, 5.1)), 1.35, 1.55, "drop");
    points.forEach(([x, z], i) => reg(add(box(0.4, RF - FF, 0.4, M.concrete, x, FF, z)), 1.5 + i * 0.018, 1.7 + i * 0.018));
    reg(add(box(12.4, 0.25, 8.4, M.slab, 0, RF, 0)), 1.75, 1.95, "drop");

    const stair = new THREE.Group();
    for (let s = 0; s < 16; s++) stair.add(box(1.1, 0.2, 0.28, M.concrete, 0, s * 0.2, -s * 0.28));
    stair.position.set(4.6, GF, 3.2);
    reg(add(stair), 1.2, 1.45);

    // Timber scaffold on the front-left, struck before the finishing completes.
    const scaffold = new THREE.Group();
    const pole = (x, z, h) => scaffold.add(box(0.07, h, 0.07, M.props, x, 0, z));
    const ledger = (x0, x1, y, z) => scaffold.add(box(x1 - x0, 0.06, 0.06, M.props, (x0 + x1) / 2, y, z));
    const transom = (z0, z1, y, x) => scaffold.add(box(0.06, 0.06, z1 - z0, M.props, x, y, (z0 + z1) / 2));
    [-6.5, -5, -3.5, -2.1].forEach((x) => { pole(x, 4.55, 8); pole(x, 5.45, 8); });
    [1.8, 3.6, 5.4, 7.2].forEach((y) => {
        ledger(-6.6, -2, y, 4.55);
        ledger(-6.6, -2, y, 5.45);
        [-6.5, -5, -3.5, -2.1].forEach((x) => transom(4.5, 5.5, y, x));
    });
    [3.6, 5.4].forEach((y) => scaffold.add(box(4.6, 0.04, 0.9, M.props, -4.3, y + 0.04, 5)));
    [-3.5, -1.5, 0.5, 2.5].forEach((z) => { pole(-6.55, z, 8); pole(-7.45, z, 8); });
    [1.8, 3.6, 5.4, 7.2].forEach((y) => { transom(-3.6, 2.6, y, -6.55); transom(-3.6, 2.6, y, -7.45); });
    reg(add(scaffold), 1.6, 2.0, "grow", [3.4, 3.8]);

    // Site materials: sand, brick pallets, cement bags, a ladder.
    const sandPile = new THREE.Mesh(jitter(new THREE.ConeGeometry(1.9, 1.3, 14, 3), 0.08, 5), M.sand);
    sandPile.position.set(8.6, 0, 7.4);
    reg(add(sandPile), 1.4, 1.6, "pop", [3.7, 4.0]);
    const bricks = new THREE.Group();
    [[0, 0], [1.3, 0], [0, 1.1], [1.3, 1.1]].forEach(([dx, dz], i) => {
        bricks.add(box(1.1, 0.12, 1.0, M.props, dx, 0, dz));
        bricks.add(box(1.0, 0.8 - (i % 2) * 0.3, 0.9, M.brick, dx, 0.12, dz));
    });
    bricks.position.set(-10, 0, 6.5);
    reg(add(bricks), 1.85, 2.05, "pop", [3.1, 3.35]);
    const bags = new THREE.Group();
    for (let i = 0; i < 9; i++) {
        bags.add(box(0.75, 0.16, 0.45, M.cement, (i % 3) * 0.8, Math.floor(i / 3) * 0.17, (i % 2) * 0.05));
    }
    bags.position.set(7.6, 0, -6.4);
    reg(add(bags), 1.9, 2.1, "pop", [3.5, 3.7]);
    const ladder = new THREE.Group();
    ladder.add(box(0.06, 5.2, 0.06, M.steel, -0.25, 0, 0), box(0.06, 5.2, 0.06, M.steel, 0.25, 0, 0));
    for (let y = 0.3; y < 5.2; y += 0.3) ladder.add(box(0.5, 0.035, 0.035, M.steel, 0, y, 0));
    ladder.position.set(6.9, 0, 2.2);
    ladder.rotation.set(0, Math.PI / 2, -0.2);
    reg(add(ladder), 3.15, 3.35, "pop", [4.1, 4.3]);

    /* ---------- 03 Brickwork, then 04 plaster skins and glazing ---------- */
    const glazing = [];
    // Openings are [from, to, sill, head], measured along the wall.
    const wallPlan = [
        { axis: "x", at: 4, from: -6, to: 6, y0: GF, y1: FF - 0.2, open: [[-5.4, -2.4, 0.08, 2.7], [0.6, 1.1, 0.9, 2.5], [1.4, 2.6, 0, 2.6], [3.0, 5.6, 0.08, 2.7]] },
        { axis: "x", at: 4, from: -6, to: 6, y0: FF, y1: RF, open: [[-5.4, -2.6, 0.08, 2.6], [0.6, 2.2, 0.9, 2.6], [2.7, 5.6, 0.08, 2.7]] },
        { axis: "x", at: -4, from: -6, to: 6, y0: GF, y1: FF - 0.2, open: [[-4.5, -2.5, 0.9, 2.4], [1.5, 4.5, 0.08, 2.6]] },
        { axis: "x", at: -4, from: -6, to: 6, y0: FF, y1: RF, open: [[-4.5, -2.5, 0.9, 2.4], [1.5, 4.5, 0.9, 2.4]] },
        { axis: "z", at: 6, from: -4, to: 4, y0: GF, y1: FF - 0.2, open: [[-2.8, 2.8, 0.08, 2.7]] },
        { axis: "z", at: 6, from: -4, to: 4, y0: FF, y1: RF, open: [[-1.2, 1.8, 0.9, 2.6]] },
        { axis: "z", at: -6, from: -4, to: 4, y0: GF, y1: FF - 0.2, open: [[-1.6, 1.6, 0.9, 2.4]] },
        { axis: "z", at: -6, from: -4, to: 4, y0: FF, y1: RF, open: [[-2.2, 2.2, 0.08, 2.6]] },
    ];
    wallPlan.forEach((w, wi) => {
        const H = w.y1 - w.y0;
        const pieces = [];
        let cursor = w.from;
        [...w.open].sort((p, q) => p[0] - q[0]).forEach(([a, b, sill, head]) => {
            if (a > cursor) pieces.push([cursor, a, 0, H]);
            if (sill > 0) pieces.push([a, b, 0, sill]);
            if (head < H) pieces.push([a, b, head, H]);
            glazing.push({ w, a, b, sill, head, door: sill === 0 });
            cursor = b;
        });
        if (cursor < w.to) pieces.push([cursor, w.to, 0, H]);

        const t0 = 2.0 + (w.y0 > 1 ? 0.4 : 0) + (wi % 2 === 0 ? 0 : 0.05) + (wi >> 1) * 0.02;
        pieces.forEach(([a, b, lo, hi], pi) => {
            const len = b - a;
            const mid = (a + b) / 2;
            const mk = (mat, t) => add(w.axis === "x"
                ? box(len, hi - lo, t, mat, mid, w.y0 + lo, w.at)
                : box(t, hi - lo, len, mat, w.at, w.y0 + lo, mid));
            const s = t0 + pi * 0.012;
            reg(mk(M.brick, 0.24), s, s + 0.35);
            const p0 = 3.0 + (w.y0 > 1 ? 0.15 : 0) + pi * 0.01;
            reg(mk(M.plaster, 0.3), p0, p0 + 0.35);
        });
    });

    glazing.forEach(({ w, a, b, sill, head, door }, i) => {
        const len = b - a;
        const mid = (a + b) / 2;
        const h = head - sill;
        const g = new THREE.Group();
        const put = (m, off, y, depthOff = 0) => {
            const out = depthOff * Math.sign(w.at);
            if (w.axis === "x") m.position.set(mid + off, y, w.at + out);
            else { m.rotation.y = Math.PI / 2; m.position.set(w.at + out, y, mid + off); }
            g.add(m);
        };
        if (door) {
            put(box(len - 0.1, h - 0.05, 0.1, M.timber), 0, w.y0 + sill, 0.05);
            put(box(0.04, 1.1, 0.06, M.steel), len / 2 - 0.25, w.y0 + 0.7, 0.13);
        } else {
            put(box(len, h, 0.1, M.frame), 0, w.y0 + sill, 0.04);
            put(box(len - 0.1, h - 0.1, 0.11, M.glass), 0, w.y0 + sill + 0.05, 0.04);
            const n = Math.max(1, Math.round(len / 1.1));
            for (let k = 1; k < n; k++) put(box(0.05, h - 0.1, 0.13, M.frame), -len / 2 + (len * k) / n, w.y0 + sill + 0.05, 0.04);
        }
        const s = 3.3 + (i % 7) * 0.04;
        reg(add(g), s, s + 0.3, "pop");
    });

    // Stone-clad pier at the front, brick core first.
    reg(add(box(1.8, 7.6, 0.9, M.brick, -0.7, 0, 4.35)), 2.45, 2.85);
    reg(add(box(1.9, 7.65, 1.0, M.stone, -0.7, 0, 4.35)), 3.4, 3.75);

    // Roof and canopy fascias with timber soffits and downlights.
    reg(add(box(13.6, 0.4, 10, M.plaster, 0, RF, 0.2)), 3.6, 3.85, "drop");
    reg(add(box(13.4, 0.03, 9.8, M.timber, 0, RF - 0.03, 0.2)), 3.7, 3.9);
    reg(add(box(4.3, 0.28, 2.5, M.plaster, 2.3, FF - 0.24, 5.15)), 3.6, 3.85, "drop");
    reg(add(box(4.1, 0.03, 2.3, M.timber, 2.3, FF - 0.27, 5.15)), 3.7, 3.9);
    reg(add(box(12.55, 0.3, 8.55, M.plaster, 0, FF - 0.25, 0)), 3.5, 3.8);
    canopyCols.forEach(([x, z], i) => reg(add(box(0.42, FF - 0.24, 0.42, M.plaster, x, 0, z)), 3.55 + i * 0.05, 3.85 + i * 0.05));
    const downlights = new THREE.Group();
    const dlGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.02, 10);
    const dl = (x, y, z) => {
        const m = new THREE.Mesh(dlGeo, M.lamp);
        m.position.set(x, y, z);
        downlights.add(m);
    };
    for (let x = -5.8; x <= 5.8; x += 1.45) dl(x, RF - 0.045, 4.75);
    [[1.2, 5.6], [3.4, 5.6], [2.3, 4.6]].forEach(([x, z]) => dl(x, FF - 0.285, z));
    reg(add(downlights), 3.85, 3.95, "pop");

    // Vertical timber screen on the upper right.
    for (let k = 0, x = 2.75; x < 5.6; x += 0.2, k++) {
        reg(add(box(0.08, RF - FF, 0.14, M.timber, x, FF, 4.32)), 3.55 + k * 0.01, 3.8 + k * 0.01);
    }

    // Boundary wall with coping on the back and sides of the plot.
    [[-11.6, 11.6, -9.6, "x"], [-9.6, 11.2, -11.6, "z"], [-9.6, 11.2, 11.6, "z"]].forEach(([a, b, at, axis], i) => {
        const len = b - a;
        const g = new THREE.Group();
        if (axis === "x") {
            g.add(box(len, 1.5, 0.22, M.plaster, (a + b) / 2, 0, at), box(len + 0.1, 0.08, 0.32, M.concrete, (a + b) / 2, 1.5, at));
        } else {
            g.add(box(0.22, 1.5, len, M.plaster, at, 0, (a + b) / 2), box(0.32, 0.08, len + 0.1, M.concrete, at, 1.5, (a + b) / 2));
        }
        reg(add(g), 3.7 + i * 0.05, 4.0 + i * 0.05);
    });

    /* ---------- 05 Completed home ---------- */
    [[0.16, 5.0, 6.4], [0.32, 4.6, 6.0], [0.47, 4.2, 5.6]].forEach(([h, z0, z1], i) => {
        reg(add(box(3.4, h, z1 - z0, M.paving, 2.0, 0, (z0 + z1) / 2)), 3.9 + i * 0.05, 4.15 + i * 0.05);
    });
    reg(add(box(2.2, 0.04, 5.6, M.paving, 2.3, 0, 9.0)), 4.0, 4.35);

    const garden = [];
    [[-9.6, 8.4, 8.5], [-8.8, -7.6, 10.5], [9.4, -7.8, 11], [9.8, 7.2, 8], [-3.2, -8.6, 9]].forEach(([x, z, h]) => {
        const p = palmMesh(h, 0.5 + rand() * 0.8);
        p.position.set(x, 0, z);
        p.rotation.y = rand() * Math.PI * 2;
        garden.push(add(p));
    });
    const shrub = (x, z, s, color) => {
        const m = new THREE.Mesh(shrubGeo, M.leaf.clone());
        m.material.color.set(color);
        m.scale.set(s, s * 0.8, s);
        m.position.set(x, s * 0.45, z);
        m.rotation.y = rand() * 6;
        garden.push(add(m));
    };
    const greens = ["#4f7d35", "#3f6e2e", "#5d8a3a", "#47773a"];
    for (let x = -5.6; x <= 5.6; x += 0.9) {
        if (x > 0.4 && x < 4.2) continue;
        shrub(x, 4.8 + rand() * 0.3, 0.42 + rand() * 0.18, rand() > 0.7 ? "#7d2a3d" : greens[Math.floor(rand() * 4)]);
    }
    for (let z = -3.5; z <= 3.5; z += 1.0) {
        shrub(6.7, z, 0.45 + rand() * 0.2, rand() > 0.7 ? "#7d2a3d" : greens[Math.floor(rand() * 4)]);
        shrub(-6.7, z, 0.4 + rand() * 0.2, greens[Math.floor(rand() * 4)]);
    }
    const frangipani = new THREE.Group();
    frangipani.add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 2.2, 6).translate(0, 1.1, 0), M.trunk));
    [[0, 2.6, 0, 1.0], [0.8, 2.3, 0.3, 0.75], [-0.7, 2.4, -0.2, 0.8], [0.1, 2.3, 0.8, 0.7]].forEach(([x, y, z, r]) => {
        const c = new THREE.Mesh(shrubGeo, M.leaf.clone());
        c.material.color.set("#5a8a3c");
        c.scale.set(r, r * 0.7, r);
        c.position.set(x, y, z);
        frangipani.add(c);
    });
    frangipani.position.set(-3.6, 0, 7.4);
    garden.push(add(frangipani));
    garden.forEach((g, i) => reg(g, 4.05 + (i % 12) * 0.035, 4.45 + (i % 12) * 0.035, "pop"));

    [[1.0, 7.4], [1.0, 9.6], [3.6, 7.4], [3.6, 9.6], [-1.2, 5.2], [5.0, 5.2]].forEach(([x, z], i) => {
        const l = new THREE.Group();
        l.add(box(0.14, 0.55, 0.14, M.frame), box(0.12, 0.1, 0.12, M.lamp, 0, 0.45, 0));
        l.position.set(x, 0, z);
        reg(add(l), 4.3 + i * 0.04, 4.5 + i * 0.04, "pop");
    });

    // Blueprint outline and site grid, filled in by the build.
    const blueprint = new THREE.Group();
    const lineMat = new THREE.LineBasicMaterial({ color: "#2f7fd8", transparent: true, opacity: 0.75, depthWrite: false });
    const outline = (w, h, d, x, y, z) => {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), lineMat);
        e.position.set(x, y + h / 2, z);
        blueprint.add(e);
    };
    outline(12.2, FF - GF, 8.2, 0, GF, 0);
    outline(12.2, RF - FF, 8.2, 0, FF, 0);
    outline(13.6, 0.4, 10, 0, RF, 0.2);
    outline(1.9, 7.65, 1.0, -0.7, 0, 4.35);
    outline(4.3, 0.28, 2.5, 2.3, FF - 0.24, 5.15);
    house.add(blueprint);
    const grid = new THREE.GridHelper(24, 24, "#ffffff", "#ffffff");
    grid.material.transparent = true;
    grid.material.opacity = 0.22;
    grid.material.depthWrite = false;
    grid.position.y = 0.03;
    house.add(grid);

    house.traverse((o) => {
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    plotSoil.castShadow = false;
    lawn.castShadow = false;

    /* ---------- surroundings ---------- */
    await yieldToMain();
    const neighbourhood = buildNeighbourhood();
    const cars = buildTraffic();

    /* ---------- scroll -> stage ---------- */
    let targetS = 1;
    let currentS = 0;
    const anchors = [0, 0, 0, 0, 0];

    function measure() {
        const y = window.scrollY;
        chapters.forEach((c, i) => {
            const r = c.getBoundingClientRect();
            anchors[i] = i === 0 ? 0 : y + r.top + r.height / 2 - window.innerHeight / 2;
        });
    }

    function stageFromScroll() {
        const y = window.scrollY;
        if (y <= anchors[0]) return 1;
        for (let i = 0; i < anchors.length - 1; i++) {
            if (y < anchors[i + 1]) return 1 + i + (y - anchors[i]) / Math.max(1, anchors[i + 1] - anchors[i]);
        }
        return 5;
    }

    stepButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
            measure();
            window.scrollTo({ top: anchors[Number(btn.dataset.go) - 1], behavior: "smooth" });
        });
    });

    const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => e.target.classList.toggle("is-visible", e.isIntersecting));
    }, { threshold: 0.35 });
    chapters.forEach((c) => io.observe(c));

    const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    window.addEventListener("pointermove", (e) => {
        pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
        pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    }, { passive: true });

    function resize() {
        const w = stage.clientWidth;
        const h = stage.clientHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // Desktop: the house sits right of the copy. Mobile: above it.
        if (camera.aspect > 1.05) camera.setViewOffset(w, h, -w * 0.17, 0, w, h);
        else camera.setViewOffset(w, h, 0, h * 0.2, w, h);
        camera.updateProjectionMatrix();
        measure();
    }
    window.addEventListener("resize", resize);
    window.addEventListener("load", measure);
    resize();

    /* ---------- per-frame ---------- */
    const sunDir = new THREE.Vector3();
    const fogDay = new THREE.Color("#c3ccd6");
    const fogDusk = new THREE.Color("#c7a99c");
    const sunDay = new THREE.Color("#fff3e0");
    const sunDusk = new THREE.Color("#ff9a52");
    const hemiDay = new THREE.Color("#e8eefa");
    const hemiDusk = new THREE.Color("#a7a6d6");

    function applyStage(S, t) {
        for (const st of steps) {
            const { obj, a, b, type, out } = st;
            let e = clamp01((S - a) / (b - a));
            if (out) e *= 1 - smooth(clamp01((S - out[0]) / (out[1] - out[0])));
            const base = obj.userData.base;
            obj.visible = e > 0.001;
            if (!obj.visible) continue;
            if (type === "grow") {
                obj.scale.set(base.s.x, base.s.y * Math.max(0.001, easeOut(e)), base.s.z);
            } else if (type === "drop") {
                obj.position.y = base.y + (1 - easeOut(e)) * 4;
            } else {
                const k = Math.max(0.001, easeBack(e));
                obj.scale.set(base.s.x * k, base.s.y * k, base.s.z * k);
            }
        }

        const lawnT = smooth(clamp01((S - 3.6) / 0.6));
        lawnMat.opacity = lawnT;
        lawn.visible = lawnT > 0.002;
        lawnMat.depthWrite = lawnT > 0.98;

        // Sun: high while building, low and golden at handover.
        const dusk = smooth(clamp01((S - 3.9) / 1.1));
        const elevation = lerp(40, 1.8, smooth(clamp01((S - 2.6) / 2.4)));
        const azimuth = lerp(320, 272, dusk);
        sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(azimuth));
        U.sunPosition.value.copy(sunDir);
        U.turbidity.value = lerp(3, 9, dusk);
        U.rayleigh.value = lerp(1.2, 3.2, dusk);
        U.mieCoefficient.value = lerp(0.004, 0.012, dusk);
        U.mieDirectionalG.value = lerp(0.8, 0.92, dusk);
        U.cloudCoverage.value = lerp(0.32, 0.42, dusk);
        U.time.value = t;

        sun.position.copy(sunDir).multiplyScalar(80);
        sun.intensity = lerp(4.6, 1.1, dusk);
        sun.color.lerpColors(sunDay, sunDusk, dusk);
        hemi.intensity = lerp(0.45, 0.35, dusk);
        hemi.color.lerpColors(hemiDay, hemiDusk, dusk);
        scene.fog.color.lerpColors(fogDay, fogDusk, dusk);
        renderer.toneMappingExposure = lerp(0.68, 0.74, dusk);

        const lightsOn = smooth(clamp01((S - 4.2) / 0.7));
        M.glass.emissiveIntensity = lightsOn * 1.6;
        M.lamp.emissiveIntensity = lightsOn * 6;
        neighbourhood.setDusk(lightsOn);

        lineMat.opacity = 0.75 * (1 - smooth(clamp01((S - 3.0) / 1.0)));
        blueprint.visible = lineMat.opacity > 0.01;
        grid.material.opacity = 0.22 * (1 - smooth(clamp01((S - 1.6) / 1.0)));
        grid.visible = grid.material.opacity > 0.01;

        // Re-light from the sky when the sun has moved enough.
        const now = performance.now();
        if (Math.abs(elevation - envElevation) > 1.5 && now - envStamp > 250) {
            U.showSunDisc.value = 0;
            const rt = pmrem.fromScene(envScene, 0, 1, 2000);
            U.showSunDisc.value = 1;
            if (envRT) envRT.dispose();
            envRT = rt;
            scene.environment = rt.texture;
            envElevation = elevation;
            envStamp = now;
        }
    }

    // Camera keyframes per stage: a drone view over the footings, coming down
    // to eye level across the road for the finished house.
    const keys = [
        { th: -0.95, r: 34, h: 23, ty: 1.0 },
        { th: -0.85, r: 31, h: 19, ty: 1.2 },
        { th: -0.55, r: 30, h: 13, ty: 2.2 },
        { th: -0.22, r: 29, h: 8.5, ty: 3.0 },
        { th: 0.12, r: 27, h: 4.8, ty: 3.4 },
        { th: 0.3, r: 25, h: 2.3, ty: 3.9 },
    ];
    const target = new THREE.Vector3();
    function placeCamera(S, t) {
        S = Math.min(5, Math.max(0, S));
        const i = Math.min(4, Math.floor(S));
        const f = S - i;
        const A = keys[i];
        const B = keys[i + 1];
        const narrow = camera.aspect < 1.05;
        const th = lerp(A.th, B.th, f) + pointer.sx * 0.05 + Math.sin(t * 0.15) * 0.02;
        const r = lerp(A.r, B.r, f) * (narrow ? 1.5 : 1);
        const h = lerp(A.h, B.h, f) + pointer.sy * 0.6 + (narrow ? 3 : 0);
        target.set(0, lerp(A.ty, B.ty, f), 1.2);
        camera.position.set(Math.sin(th) * r, Math.max(1.6, h), Math.cos(th) * r);
        camera.lookAt(target);
    }

    let running = false;
    let last = performance.now();
    let readyFlagged = false;

    function frame(now) {
        if (!running) return;
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        const t = now / 1000;

        targetS = stageFromScroll();
        currentS += (targetS - currentS) * (1 - Math.exp(-dt * 2.6));
        if (Math.abs(targetS - currentS) < 0.0005) currentS = targetS;
        pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt * 3));
        pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt * 3));

        applyStage(currentS, t);
        placeCamera(currentS, t);
        cars(t);

        const active = Math.min(5, Math.max(1, Math.round(targetS)));
        stepButtons.forEach((b, i) => {
            const on = i + 1 === active;
            b.classList.toggle("is-active", on);
            if (on) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
        });

        renderer.render(scene, camera);
        if (!readyFlagged) {
            readyFlagged = true;
            html.classList.add("hero-3d");
            root.classList.add("is-ready");
        }
        requestAnimationFrame(frame);
    }

    function setRunning(on) {
        if (on === running) return;
        running = on;
        if (on) {
            last = performance.now();
            requestAnimationFrame(frame);
        }
    }
    // The loop waits for `built`, so no frame compiles shaders synchronously.
    let built = false;
    let onScreen = true;
    const sync = () => { if (built) setRunning(onScreen && !document.hidden); };
    new IntersectionObserver(([e]) => {
        onScreen = e.isIntersecting;
        sync();
    }).observe(root);
    document.addEventListener("visibilitychange", sync);

    // Upload textures one per task, then compile shaders off the critical
    // path where the browser supports it, so the first frame is not one long task.
    for (const tex of Object.values(T)) {
        await yieldToMain();
        renderer.initTexture(tex);
    }
    await yieldToMain();
    placeCamera(1, 0);
    try {
        await renderer.compileAsync(scene, camera);
    } catch (e) {
        // Older drivers: shaders compile on the first frame instead.
    }
    // Bake the first sky lighting in its own task, then start the loop.
    await yieldToMain();
    // Start exactly where the poster image (the first paint) left off, so the
    // fade from poster to live scene is seamless.
    measure();
    targetS = stageFromScroll();
    currentS = targetS;
    applyStage(currentS, 0);
    await yieldToMain();
    built = true;
    sync();

    /* ================================================================
       Builders
       ================================================================ */

    function planeXZ(w, d) {
        const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d);
        return g;
    }

    // Displace vertices by a smooth function of position, so the duplicated
    // corners of non-indexed geometry move together and the surface stays closed.
    function jitter(g, amt, seed) {
        const p = g.attributes.position;
        const v = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i);
            const n = Math.sin(v.x * 2.1 + seed) * Math.cos(v.y * 2.7 - seed) + Math.sin(v.z * 1.9 + v.x * 0.7 + seed * 2);
            v.multiplyScalar(1 + n * amt * 0.5);
            p.setXYZ(i, v.x, v.y, v.z);
        }
        g.computeVertexNormals();
        return g;
    }

    function blobGeometry(r, detail) {
        const g = jitter(new THREE.IcosahedronGeometry(r, detail), 0.35, 3.3);
        // Radial normals: foliage reads as soft and rounded, not faceted.
        const p = g.attributes.position;
        const nrm = g.attributes.normal;
        const v = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).normalize();
            nrm.setXYZ(i, v.x, v.y, v.z);
        }
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 3);
        return g;
    }

    // Coconut palm: curved, ringed trunk and drooping pinnate fronds.
    function trunkGeometry(h, bend) {
        const g = new THREE.CylinderGeometry(0.15, 0.24, h, 9, 14).translate(0, h / 2, 0);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const k = p.getY(i) / h;
            p.setX(i, p.getX(i) + bend * k * k);
        }
        g.computeVertexNormals();
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * Math.max(1, h) * 1.2);
        return g;
    }

    function frondGeometry(len) {
        const g = new THREE.PlaneGeometry(len, 1.1, 12, 2).rotateX(-Math.PI / 2).translate(len / 2, 0, 0);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const k = p.getX(i) / len;
            const z = p.getZ(i);
            p.setY(i, 0.5 * k - 1.9 * k * k - Math.abs(z) * 0.3);
            p.setZ(i, z * (1 - 0.65 * k));
        }
        g.computeVertexNormals();
        return g;
    }

    function palmMesh(h, bend) {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(trunkGeometry(h, bend), M.trunk));
        const top = new THREE.Vector3(bend, h, 0);
        const n = 13;
        for (let k = 0; k < n; k++) {
            const f = new THREE.Mesh(sharedFrond, M.frond);
            f.position.copy(top);
            f.rotation.set(0, (k / n) * Math.PI * 2 + rand() * 0.3, (rand() - 0.3) * 0.7, "YXZ");
            f.scale.setScalar(0.8 + rand() * 0.35);
            g.add(f);
        }
        const nuts = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), std({ color: "#6b6a2a" }));
        nuts.position.copy(top).add(new THREE.Vector3(0, -0.35, 0));
        g.add(nuts);
        return g;
    }

    function buildNeighbourhood() {
        const ground = new THREE.Mesh(planeXZ(900, 900), M.grassField);
        ground.position.y = -0.03;
        ground.receiveShadow = true;
        scene.add(ground);

        const roads = [[0, 17, 420, 7], [-21, -60, 6, 260], [25, -60, 6, 260], [0, -27, 420, 6], [0, 70, 420, 7], [-70, 0, 6, 420], [80, 0, 6, 420]];
        roads.forEach(([x, z, w, d]) => {
            const r = new THREE.Mesh(planeXZ(w, d), M.asphalt);
            r.position.set(x, -0.01, z);
            r.receiveShadow = true;
            scene.add(r);
        });
        const edgeMat = new THREE.MeshBasicMaterial({ color: "#d9d6cc" });
        [13.7, 20.3].forEach((z) => {
            const e = new THREE.Mesh(planeXZ(420, 0.14), edgeMat);
            e.position.set(0, 0, z);
            scene.add(e);
        });
        const roadAt = (x, z, pad) => roads.some(([rx, rz, w, d]) => Math.abs(x - rx) < w / 2 + pad && Math.abs(z - rz) < d / 2 + pad);
        // Keep the camera's sight lines to the house clear.
        // The camera orbits the front of the house between these angles, and on
        // phones it sits further back, so keep that whole wedge clear.
        const inView = (x, z) => {
            const a = Math.atan2(x, z);
            const d = Math.hypot(x, z);
            return (z > 9 && Math.abs(x) < 46) || (d > 12 && d < 85 && a > -1.25 && a < 0.65);
        };
        const nearPlot = (x, z, pad) => Math.abs(x) < 13 + pad && z > -11 - pad && z < 13 + pad;

        // Houses: plastered walls under hipped clay-tile roofs, some flat-roofed.
        const lots = [];
        const lim = small ? 120 : 190;
        for (let x = -lim; x <= lim; x += 17) {
            for (let z = -lim; z <= lim; z += 16) {
                const jx = x + (rand() - 0.5) * 4;
                const jz = z + (rand() - 0.5) * 4;
                const w = 8 + rand() * 4;
                const d = 7 + rand() * 3;
                if (nearPlot(jx, jz, 6) || inView(jx, jz) || roadAt(jx, jz, Math.max(w, d) / 2 + 1.5)) continue;
                if (Math.hypot(jx, jz) > lim) continue;
                lots.push({ x: jx, z: jz, w, d, floors: rand() < 0.45 ? 2 : 1, flat: rand() < 0.22, rot: rand() < 0.5 });
            }
        }
        const bodyGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
        const roofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0);
        const ruv = roofGeo.attributes.uv;
        for (let i = 0; i < ruv.count; i++) ruv.setXY(i, ruv.getX(i) * 6, ruv.getY(i) * 3);
        const bodies = new THREE.InstancedMesh(bodyGeo, M.neighbour, lots.length);
        const roofs = new THREE.InstancedMesh(roofGeo, M.roofTile, lots.length);
        const slabs = new THREE.InstancedMesh(bodyGeo, M.concrete, lots.length);
        const winDark = std({ color: "#55636f", roughness: 0.15, metalness: 0.9 });
        const winLitMat = new THREE.MeshBasicMaterial({ color: "#1d242b", toneMapped: false });
        const winGeo = new THREE.PlaneGeometry(1.2, 1.3);
        const maxW = 3000;
        const winD = new THREE.InstancedMesh(winGeo, winDark, maxW);
        const winL = new THREE.InstancedMesh(winGeo, winLitMat, maxW);
        const wallTints = ["#f4efe3", "#efe6cf", "#f3e3c8", "#e9ece6", "#f6ead9", "#e3e8ee", "#f1dcc6"].map((c) => new THREE.Color(c));
        const m4 = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const pos = new THREE.Vector3();
        const scl = new THREE.Vector3();
        const up = new THREE.Vector3(0, 1, 0);
        const tint = new THREE.Color();
        let nr = 0;
        let ns = 0;
        let nd = 0;
        let nl = 0;
        lots.forEach((L, i) => {
            const H = L.floors * 3.1;
            const W = L.rot ? L.d : L.w;
            const D = L.rot ? L.w : L.d;
            bodies.setMatrixAt(i, m4.compose(pos.set(L.x, 0, L.z), q.identity(), scl.set(W, H, D)));
            bodies.setColorAt(i, wallTints[Math.floor(rand() * wallTints.length)]);
            if (L.flat) {
                slabs.setMatrixAt(ns++, m4.compose(pos.set(L.x, H, L.z), q.identity(), scl.set(W + 0.8, 0.3, D + 0.8)));
            } else {
                roofs.setMatrixAt(nr++, m4.compose(pos.set(L.x, H, L.z), q.identity(), scl.set(W + 1.4, 1.6 + rand() * 0.6, D + 1.4)));
            }
            const faces = [[0, D / 2 + 0.02, W], [Math.PI, -D / 2 - 0.02, W], [Math.PI / 2, W / 2 + 0.02, D], [-Math.PI / 2, -W / 2 - 0.02, D]];
            faces.forEach(([ang, off, span], fi) => {
                q.setFromAxisAngle(up, ang);
                const cols = Math.max(1, Math.floor(span / 2.6));
                for (let f = 0; f < L.floors; f++) {
                    for (let c = 0; c < cols; c++) {
                        const u = -((cols - 1) * 2.6) / 2 + c * 2.6;
                        if (fi < 2) pos.set(L.x + u, f * 3.1 + 1.6, L.z + off);
                        else pos.set(L.x + off, f * 3.1 + 1.6, L.z + u);
                        m4.compose(pos, q, scl.set(1, 1, 1));
                        if (rand() < 0.45 && nl < maxW) {
                            winL.setMatrixAt(nl, m4);
                            winL.setColorAt(nl++, tint.setHSL(0.09 + rand() * 0.04, 0.9, 0.55 + rand() * 0.2));
                        } else if (nd < maxW) {
                            winD.setMatrixAt(nd++, m4);
                        }
                    }
                }
            });
        });
        roofs.count = nr;
        slabs.count = ns;
        winD.count = nd;
        winL.count = nl;
        // Neighbours only receive shadows: casting would redraw the whole town in the shadow pass.
        [bodies, roofs, slabs].forEach((m) => { m.receiveShadow = true; });
        scene.add(bodies, roofs, slabs, winD, winL);

        // Coconut palms and broadleaf trees: the bulk of a Sri Lankan view.
        const palms = [];
        const trees = [];
        const tryPlace = (list, n, pad, allowView) => {
            for (let i = 0; i < n; i++) {
                const x = (rand() - 0.5) * lim * 2;
                const z = (rand() - 0.5) * lim * 2;
                if (nearPlot(x, z, 1) || roadAt(x, z, 0.5)) continue;
                if (inView(x, z) && !allowView(x, z)) continue;
                if (lots.some((L) => Math.abs(x - L.x) < L.w / 2 + pad && Math.abs(z - L.z) < L.d / 2 + pad)) continue;
                list.push([x, z]);
            }
        };
        tryPlace(palms, small ? 180 : 320, 1.2, (x, z) => Math.hypot(x, z) > 85);
        tryPlace(trees, small ? 160 : 280, 2.5, (x, z) => Math.hypot(x, z) > 85);

        const palmBend = 0.6;
        const trunkI = new THREE.InstancedMesh(trunkGeometry(1, palmBend), M.trunk, palms.length);
        const frondI = new THREE.InstancedMesh(sharedFrond, M.frond, palms.length * 11);
        let nf = 0;
        const fq = new THREE.Quaternion();
        const e = new THREE.Euler();
        const top = new THREE.Vector3();
        palms.forEach(([x, z], i) => {
            const h = 9 + rand() * 9;
            q.setFromAxisAngle(up, rand() * Math.PI * 2);
            trunkI.setMatrixAt(i, m4.compose(pos.set(x, 0, z), q, scl.set(1, h, 1)));
            top.set(palmBend, h, 0).applyQuaternion(q);
            top.x += x;
            top.z += z;
            for (let k = 0; k < 11; k++) {
                e.set(0, (k / 11) * Math.PI * 2 + rand() * 0.4, (rand() - 0.3) * 0.7, "YXZ");
                fq.setFromEuler(e);
                const s = 0.75 + rand() * 0.35;
                frondI.setMatrixAt(nf++, m4.compose(top, fq, scl.set(s, s, s)));
            }
        });
        frondI.count = nf;
        scene.add(trunkI, frondI);

        const canopy = new THREE.InstancedMesh(shrubGeo, M.leaf, trees.length * 3);
        const stem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.32, 1, 6).translate(0, 0.5, 0), M.trunk, trees.length);
        const leafTints = ["#3e6b2c", "#4b7a32", "#365f28", "#56843a", "#2f5626"].map((c) => new THREE.Color(c));
        let nc = 0;
        trees.forEach(([x, z], i) => {
            const s = 2.6 + rand() * 2.8;
            stem.setMatrixAt(i, m4.compose(pos.set(x, 0, z), q.identity(), scl.set(1, s * 1.2, 1)));
            for (let k = 0; k < 3; k++) {
                const r = s * (0.7 + rand() * 0.35);
                pos.set(x + (rand() - 0.5) * s, s * 1.3 + rand() * s * 0.6, z + (rand() - 0.5) * s);
                canopy.setMatrixAt(nc, m4.compose(pos, q.setFromAxisAngle(up, rand() * 6), scl.set(r, r * 0.8, r)));
                canopy.setColorAt(nc++, leafTints[Math.floor(rand() * leafTints.length)]);
            }
        });
        canopy.receiveShadow = true;
        scene.add(canopy, stem);

        const warm = new THREE.Color("#ffd9a0");
        const offColor = new THREE.Color("#1d242b");
        return {
            setDusk(k) { winLitMat.color.lerpColors(offColor, warm, k); },
        };
    }

    function buildTraffic() {
        // Traffic on the road behind the house, out of the final camera's way.
        const lanes = [{ z: -28.4, dir: 1 }, { z: -25.6, dir: -1 }];
        const list = [];
        lanes.forEach((lane) => {
            for (let i = 0; i < 3; i++) list.push({ lane, offset: i * 140 + rand() * 60, speed: 9 + rand() * 4 });
        });
        const paint = ["#f2f2f0", "#b9bcc1", "#8e1f1f", "#1f2f4f", "#2a2a2c", "#f2f2f0"].map((c) => new THREE.Color(c));
        const bodyGeo = new THREE.BoxGeometry(4.2, 0.75, 1.8).translate(0, 0.55, 0);
        const cabGeo = new THREE.BoxGeometry(2.3, 0.6, 1.6).translate(-0.2, 1.22, 0);
        const body = new THREE.InstancedMesh(bodyGeo, std({ metalness: 0.6, roughness: 0.3 }), list.length);
        const cab = new THREE.InstancedMesh(cabGeo, std({ color: "#1b2026", metalness: 0.8, roughness: 0.15 }), list.length);
        list.forEach((c, i) => body.setColorAt(i, paint[i % paint.length]));
        body.castShadow = true;
        cab.castShadow = true;
        scene.add(body, cab);
        const m4 = new THREE.Matrix4();
        const qFwd = new THREE.Quaternion();
        const qBack = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
        const pos = new THREE.Vector3();
        const one = new THREE.Vector3(1, 1, 1);
        return (t) => {
            list.forEach((c, i) => {
                const s = (((c.offset + t * c.speed * c.lane.dir) % 420) + 420) % 420 - 210;
                m4.compose(pos.set(s, 0, c.lane.z), c.lane.dir > 0 ? qFwd : qBack, one);
                body.setMatrixAt(i, m4);
                cab.setMatrixAt(i, m4);
            });
            body.instanceMatrix.needsUpdate = true;
            cab.instanceMatrix.needsUpdate = true;
        };
    }

    /* ---------- texture painting ---------- */
    async function buildTextures() {
        const noise = makeNoise(99);
        const fbm = (x, y, oct, period) => {
            let a = 0.5;
            let s = 0;
            let f = 1;
            for (let o = 0; o < oct; o++) {
                s += a * noise(x * f, y * f, period * f);
                f *= 2;
                a *= 0.5;
            }
            return s;
        };
        const paint = async (size, fn) => {
            const c = document.createElement("canvas");
            c.width = c.height = size;
            const g = c.getContext("2d");
            const img = g.createImageData(size, size);
            const d = img.data;
            const out = [0, 0, 0, 255];
            for (let y = 0; y < size; y++) {
                if (y % 48 === 0) await yieldToMain();
                for (let x = 0; x < size; x++) {
                    fn(x / size, y / size, out);
                    const i = (y * size + x) * 4;
                    d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = out[3];
                }
            }
            g.putImageData(img, 0, 0);
            return c;
        };
        const tex = (c, metres) => {
            const t = new THREE.CanvasTexture(c);
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(1 / metres, 1 / metres);
            t.colorSpace = THREE.SRGBColorSpace;
            t.anisotropy = maxAniso;
            return t;
        };
        const R = mulberry32(5);
        const S = small ? 256 : 512;

        const concrete = await paint(S, (u, v, o) => {
            const n = fbm(u * 6, v * 6, 5, 6);
            const l = 150 + n * 70 + R() * 8 - (R() < 0.004 ? 50 : 0);
            o[0] = l; o[1] = l * 0.99; o[2] = l * 0.96;
        });
        const plaster = await paint(S, (u, v, o) => {
            const n = fbm(u * 8, v * 8, 4, 8);
            const l = 222 + n * 26 + R() * 6;
            o[0] = l; o[1] = l; o[2] = l;
        });
        // Red laterite earth, typical of Sri Lankan sites.
        const soil = await paint(S, (u, v, o) => {
            const n = fbm(u * 5, v * 5, 6, 5);
            const p = R();
            const l = 0.6 + n * 0.7 + (p < 0.02 ? -0.25 : p > 0.985 ? 0.25 : 0);
            o[0] = 170 * l; o[1] = 82 * l; o[2] = 44 * l;
        });
        const grass = await paint(S, (u, v, o) => {
            const big = fbm(u * 3, v * 3, 4, 3);
            const blade = fbm(u * 96, v * 24, 2, 24);
            const l = 0.82 + big * 0.22 + blade * 0.28 + (R() - 0.5) * 0.16;
            o[0] = (82 + big * 30) * l; o[1] = (124 + big * 10) * l; o[2] = 50 * l;
        });
        const asphalt = await paint(S, (u, v, o) => {
            const n = fbm(u * 10, v * 10, 4, 10);
            const l = 58 + n * 30 + (R() < 0.05 ? 35 : 0);
            o[0] = l; o[1] = l; o[2] = l * 1.04;
        });
        const leaf = await paint(256, (u, v, o) => {
            const n = fbm(u * 12, v * 12, 4, 12);
            const l = 140 + n * 140 - (R() < 0.15 ? 70 : 0);
            o[0] = l; o[1] = l; o[2] = l;
        });
        const bark = await paint(128, (u, v, o) => {
            const ring = Math.pow(Math.abs(Math.sin(v * Math.PI * 6)), 6);
            const n = fbm(u * 4, v * 16, 3, 4);
            const l = 0.75 + n * 0.35 - ring * 0.35 + R() * 0.05;
            o[0] = 128 * l; o[1] = 116 * l; o[2] = 100 * l;
        });

        // Brick: 12 courses and 4 bricks a metre, each brick its own shade.
        const brickC = document.createElement("canvas");
        brickC.width = brickC.height = S;
        {
            const g = brickC.getContext("2d");
            g.fillStyle = "#b9ab97";
            g.fillRect(0, 0, S, S);
            const rows = 12;
            const bh = S / rows;
            const bw = S / 4;
            const m = Math.max(1, S / 180);
            for (let y = 0; y < rows; y++) {
                const offX = y % 2 ? 0 : bw / 2;
                for (let x = -1; x < 5; x++) {
                    const l = 0.75 + R() * 0.3;
                    g.fillStyle = `rgb(${(178 * l) | 0},${(84 * l) | 0},${(56 * l) | 0})`;
                    g.fillRect(x * bw + offX + m, y * bh + m, bw - 2 * m, bh - 2 * m);
                }
            }
            grainOver(g, S, 0.18, R);
        }

        // Stone cladding: irregular coursed blocks.
        const stoneC = document.createElement("canvas");
        stoneC.width = stoneC.height = S;
        {
            const g = stoneC.getContext("2d");
            g.fillStyle = "#4e4a44";
            g.fillRect(0, 0, S, S);
            let y = 0;
            while (y < S) {
                const h = S * (0.1 + R() * 0.08);
                let x = -R() * S * 0.15;
                while (x < S) {
                    const w = S * (0.14 + R() * 0.16);
                    const l = 0.7 + R() * 0.35;
                    const warmth = R() * 20;
                    g.fillStyle = `rgb(${(190 * l + warmth) | 0},${(180 * l + warmth * 0.6) | 0},${(160 * l) | 0})`;
                    g.fillRect(x + 3, y + 3, w - 6, h - 6);
                    x += w;
                }
                y += h;
            }
            grainOver(g, S, 0.3, R);
        }

        const pavingC = document.createElement("canvas");
        pavingC.width = pavingC.height = S;
        {
            const g = pavingC.getContext("2d");
            g.fillStyle = "#7d776d";
            g.fillRect(0, 0, S, S);
            const cell = S / 2;
            for (let i = 0; i < 2; i++) {
                for (let j = 0; j < 2; j++) {
                    const l = 0.85 + R() * 0.15;
                    g.fillStyle = `rgb(${(200 * l) | 0},${(193 * l) | 0},${(180 * l) | 0})`;
                    g.fillRect(i * cell + 3, j * cell + 3, cell - 6, cell - 6);
                }
            }
            grainOver(g, S, 0.15, R);
        }

        const timberC = await paint(S, (u, v, o) => {
            const warp = fbm(u * 2, v * 6, 3, 2) * 3;
            const grainLine = Math.sin((u * 40 + warp) * Math.PI);
            const l = 0.72 + grainLine * 0.1 + fbm(u * 30, v * 3, 2, 3) * 0.2;
            o[0] = 150 * l; o[1] = 92 * l; o[2] = 52 * l;
        });

        const tileC = await paint(256, (u, v, o) => {
            const ridge = 0.75 + 0.25 * Math.sin(u * Math.PI * 2 * 8);
            const course = (v * 10) % 1 < 0.08 ? 0.6 : 1;
            const l = ridge * course * (0.85 + R() * 0.15);
            o[0] = 168 * l; o[1] = 78 * l; o[2] = 50 * l;
        });

        // Warm room glow seen through the glass: curtains, a lamp, furniture.
        const interiorC = document.createElement("canvas");
        interiorC.width = interiorC.height = 256;
        {
            const g = interiorC.getContext("2d");
            const grd = g.createRadialGradient(128, 70, 10, 128, 110, 190);
            grd.addColorStop(0, "#fff1d6");
            grd.addColorStop(0.5, "#d9a466");
            grd.addColorStop(1, "#5a3a20");
            g.fillStyle = grd;
            g.fillRect(0, 0, 256, 256);
            for (let x = 0; x < 256; x += 64) {
                const cg = g.createLinearGradient(x, 0, x + 30, 0);
                cg.addColorStop(0, "rgba(0,0,0,0)");
                cg.addColorStop(0.5, "rgba(0,0,0,0.16)");
                cg.addColorStop(1, "rgba(0,0,0,0)");
                g.fillStyle = cg;
                g.fillRect(x, 0, 30, 256);
            }
            g.fillStyle = "#2a1a0e";
            g.fillRect(30, 200, 90, 56);
            g.fillRect(160, 190, 70, 66);
        }

        // Coconut frond with alpha: a rachis and tapering leaflets.
        const frondC = document.createElement("canvas");
        frondC.width = 512;
        frondC.height = 128;
        {
            const g = frondC.getContext("2d");
            g.lineCap = "round";
            for (let x = 14; x < 500; x += 5) {
                const k = x / 512;
                const len = 60 * Math.sin(Math.min(1, k * 1.15) * Math.PI) * (0.85 + R() * 0.3);
                const sweep = 22 + k * 30;
                const shade = 0.7 + R() * 0.35;
                g.strokeStyle = `rgb(${(78 * shade) | 0},${(122 * shade) | 0},${(44 * shade) | 0})`;
                g.lineWidth = 2.6;
                [-1, 1].forEach((sgn) => {
                    g.beginPath();
                    g.moveTo(x, 64);
                    g.quadraticCurveTo(x + sweep * 0.5, 64 + sgn * len * 0.5, x + sweep, 64 + sgn * len);
                    g.stroke();
                });
            }
            g.strokeStyle = "#a39352";
            g.lineWidth = 4;
            g.beginPath();
            g.moveTo(0, 64);
            g.lineTo(505, 64);
            g.stroke();
        }

        const frond = new THREE.CanvasTexture(frondC);
        frond.colorSpace = THREE.SRGBColorSpace;
        frond.anisotropy = maxAniso;
        const interior = tex(interiorC, 2.6);

        return {
            concrete: tex(concrete, 2),
            plaster: tex(plaster, 2),
            soil: tex(soil, 4),
            grass: tex(grass, 6),
            asphalt: tex(asphalt, 4),
            leaf: tex(leaf, 1),
            bark: tex(bark, 1),
            brick: tex(brickC, 1),
            stone: tex(stoneC, 1.2),
            paving: tex(pavingC, 1.2),
            timber: tex(timberC, 1),
            tile: tex(tileC, 1),
            interior,
            frond,
        };
    }

    function grainOver(g, size, amt, R) {
        const img = g.getImageData(0, 0, size, size);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
            const k = 1 + (R() - 0.5) * amt;
            d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
        }
        g.putImageData(img, 0, 0);
    }
}

// Tileable value noise: lattice values wrap at `period` (at most 256).
function makeNoise(seed) {
    const R = mulberry32(seed);
    const N = 256;
    const table = new Float32Array(N * N);
    for (let i = 0; i < table.length; i++) table[i] = R();
    const fade = (t) => t * t * (3 - 2 * t);
    return (x, y, period) => {
        const p = Math.min(N, Math.max(1, Math.round(period)));
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        const xf = fade(x - xi);
        const yf = fade(y - yi);
        const x0 = ((xi % p) + p) % p;
        const y0 = ((yi % p) + p) % p;
        const x1 = (x0 + 1) % p;
        const y1 = (y0 + 1) % p;
        const top = table[y0 * N + x0] + (table[y0 * N + x1] - table[y0 * N + x0]) * xf;
        const bottom = table[y1 * N + x0] + (table[y1 * N + x1] - table[y1 * N + x0]) * xf;
        return top + (bottom - top) * yf - 0.5;
    };
}

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
