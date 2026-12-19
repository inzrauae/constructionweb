/* Texture painter for the home page 3D hero (assets/js/scroll-hero.js).
   NOT loaded by the site. The hero loads pre-baked WebP files from
   assets/img/hero3d/; this is the code that produced them, kept so the
   textures can be changed and re-baked.

   To re-bake: paste this file into scroll-hero.js inside start() (it needs
   THREE, `small`, `maxAniso` and mulberry32 from there), call
   `const T = await buildTextures(); window.__heroTex = T;`, open the page at
   a desktop size (512px set) and a phone size (256px set), and save each
   `window.__heroTex[name].image` canvas as assets/img/hero3d/<name>-512.webp
   or <name>-256.webp (leaf, bark, tile, interior and frond have a single
   file without a size suffix). */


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
