// Убирает фон с фото вещи прямо в браузере. Фото никуда не отправляется.
(function () {
    'use strict';
    const N = 320, MAX = 1000;
    const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = c => c.getContext('2d', { willReadFrequently: true });
    let session = null;

    function load() {
        return session = session || (async () => {
            const base = new URL('vendor/', document.baseURI).href;
            if (!window.ort) await new Promise((ok, no) => {
                const s = document.createElement('script');
                s.src = base + 'ort/ort.wasm.min.js'; s.onload = ok; s.onerror = () => no(new Error('fetch: не загрузилась программа для фото'));
                document.head.append(s);
            });
            ort.env.wasm.wasmPaths = base + 'ort/';
            ort.env.wasm.numThreads = 1;
            return ort.InferenceSession.create(base + 'u2netp.onnx', { executionProviders: ['wasm'] });
        })().catch(e => { session = null; throw e; });
    }

    async function open(file) {
        const url = URL.createObjectURL(file);
        try {
            const im = new Image(); im.src = url;
            try { await im.decode(); } catch (e) { throw new Error('файл «' + file.name + '» не открывается как фото. Подойдут JPG и PNG'); }
            const k = Math.min(1, MAX / Math.max(im.naturalWidth, im.naturalHeight));
            const c = canvas(Math.round(im.naturalWidth * k), Math.round(im.naturalHeight * k)), x = ctx(c);
            x.imageSmoothingQuality = 'high';
            x.drawImage(im, 0, 0, c.width, c.height);
            return c;
        } finally { URL.revokeObjectURL(url); }
    }

    // среднее по квадрату радиуса r
    function box(a, w, h, r) {
        const t = new Float32Array(a.length), out = new Float32Array(a.length);
        for (let y = 0; y < h; y++) {
            let s = 0, n = 0;
            for (let x = -r; x < w; x++) {
                if (x + r < w) { s += a[y * w + x + r]; n++; }
                if (x - r - 1 >= 0) { s -= a[y * w + x - r - 1]; n--; }
                if (x >= 0) t[y * w + x] = s / n;
            }
        }
        for (let x = 0; x < w; x++) {
            let s = 0, n = 0;
            for (let y = -r; y < h; y++) {
                if (y + r < h) { s += t[(y + r) * w + x]; n++; }
                if (y - r - 1 >= 0) { s -= t[(y - r - 1) * w + x]; n--; }
                if (y >= 0) out[y * w + x] = s / n;
            }
        }
        return out;
    }
    // уточняет край маски по самому фото (guided filter)
    function refine(I, p, w, h, r, eps) {
        const mul = (a, b) => a.map((v, i) => v * b[i]);
        const mI = box(I, w, h, r), mp = box(p, w, h, r), cIp = box(mul(I, p), w, h, r), cII = box(mul(I, I), w, h, r);
        const a = new Float32Array(I.length), b = new Float32Array(I.length);
        for (let i = 0; i < a.length; i++) {
            a[i] = (cIp[i] - mI[i] * mp[i]) / (cII[i] - mI[i] * mI[i] + eps);
            b[i] = mp[i] - a[i] * mI[i];
        }
        const ma = box(a, w, h, r), mb = box(b, w, h, r);
        return I.map((v, i) => ma[i] * v + mb[i]);
    }
    // убирает мелкий мусор, оставляет крупные части
    function mainParts(m) {
        const id = new Int32Array(N * N), sizes = [0];
        for (let i = 0; i < m.length; i++) {
            if (id[i] || m[i] < .4) continue;
            const n = sizes.length, stack = [i]; let count = 0; id[i] = n;
            while (stack.length) {
                const p = stack.pop(), x = p % N; count++;
                for (const q of [x ? p - 1 : -1, x < N - 1 ? p + 1 : -1, p - N, p + N]) if (q >= 0 && q < m.length && !id[q] && m[q] >= .4) { id[q] = n; stack.push(q); }
            }
            sizes.push(count);
        }
        const top = Math.max(...sizes), keep = new Float32Array(m.length);
        if (!top) return m;
        for (let i = 0; i < m.length; i++) keep[i] = id[i] && sizes[id[i]] > top * .06 ? 1 : 0;
        const soft = box(keep, N, N, 3);
        return m.map((v, i) => soft[i] > 0 ? v : 0);
    }

    // возвращает маску: холст, где непрозрачное = вещь
    async function mask(src) {
        const w = src.width, h = src.height, px = ctx(src).getImageData(0, 0, w, h).data;
        const out = canvas(w, h), od = ctx(out).createImageData(w, h);
        let clear = 0;
        for (let i = 3; i < px.length; i += 4) if (px[i] < 20) clear++;
        if (clear > w * h * .05) {                      // фон уже прозрачный
            for (let i = 0; i < px.length; i += 4) { od.data[i] = od.data[i + 1] = od.data[i + 2] = 255; od.data[i + 3] = px[i + 3]; }
            ctx(out).putImageData(od, 0, 0);
            return out;
        }
        const s = await load();
        const half = canvas(Math.max(N, w >> 1), Math.max(N, h >> 1));
        ctx(half).imageSmoothingQuality = 'high'; ctx(half).drawImage(src, 0, 0, half.width, half.height);
        const small = canvas(N, N), sx = ctx(small);
        sx.imageSmoothingQuality = 'high'; sx.drawImage(half, 0, 0, N, N);
        const d = sx.getImageData(0, 0, N, N).data, inp = new Float32Array(3 * N * N);
        let mx = 1; for (let i = 0; i < d.length; i++) if (i % 4 < 3 && d[i] > mx) mx = d[i];
        const mean = [.485, .456, .406], std = [.229, .224, .225];
        for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) inp[c * N * N + i] = (d[i * 4 + c] / mx - mean[c]) / std[c];
        const res = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', inp, [1, 3, N, N]) });
        let m = Float32Array.from(res[s.outputNames[0]].data);
        let lo = Infinity, hi = -Infinity; for (const v of m) { if (v < lo) lo = v; if (v > hi) hi = v; }
        m = mainParts(m.map(v => (v - lo) / (hi - lo || 1)));

        const md = sx.createImageData(N, N);
        for (let i = 0; i < m.length; i++) { md.data[i * 4 + 3] = 255; md.data[i * 4] = md.data[i * 4 + 1] = md.data[i * 4 + 2] = m[i] * 255; }
        sx.putImageData(md, 0, 0);
        const big = canvas(w, h); ctx(big).imageSmoothingQuality = 'high'; ctx(big).drawImage(small, 0, 0, w, h);
        const bd = ctx(big).getImageData(0, 0, w, h).data, I = new Float32Array(w * h), p = new Float32Array(w * h);
        for (let i = 0; i < I.length; i++) { I[i] = (px[i * 4] * .299 + px[i * 4 + 1] * .587 + px[i * 4 + 2] * .114) / 255; p[i] = bd[i * 4] / 255; }
        const q = refine(I, p, w, h, Math.max(3, Math.round(Math.max(w, h) / 160)), 1e-4);
        for (let i = 0; i < q.length; i++) {
            let v = Math.min(1, Math.max(0, (q[i] - .38) / .4)); v = v * v * (3 - 2 * v);
            od.data[i * 4] = od.data[i * 4 + 1] = od.data[i * 4 + 2] = 255; od.data[i * 4 + 3] = v * 255;
        }
        ctx(out).putImageData(od, 0, 0);
        return out;
    }

    function apply(src, m) {
        const c = canvas(src.width, src.height), x = ctx(c);
        x.drawImage(src, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(m, 0, 0);
        return c;
    }
    // вырезает вещь по краям и готовит файл
    async function result(src, m) {
        const c = apply(src, m), w = c.width, h = c.height, d = ctx(c).getImageData(0, 0, w, h).data;
        let a = w, b = h, e = -1, f = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { if (x < a) a = x; if (x > e) e = x; if (y < b) b = y; if (y > f) f = y; }
        if (e < 0 || (e - a) * (f - b) < w * h * .01) throw new Error('вещь на фото не видна. Снимите её целиком на ровном фоне');
        const cw = e - a + 1, ch = f - b + 1, k = Math.min(1, 900 / ch, 760 / cw), out = canvas(Math.round(cw * k), Math.round(ch * k)), x = ctx(out);
        x.imageSmoothingQuality = 'high'; x.drawImage(c, a, b, cw, ch, 0, 0, out.width, out.height);
        const blob = t => new Promise(ok => out.toBlob(ok, t, .88));
        let r = await blob('image/webp');               // Safari не умеет webp и отдаёт png
        if (!r) r = await blob('image/png');
        if (!r) throw new Error('браузер не смог обработать фото');
        // узкий верх = на фото есть крючок вешалки
        let wide = 0;
        for (let y = b; y < b + ch * .05; y++) { let l = w, q = -1; for (let i = a; i <= e; i++) if (d[(y * w + i) * 4 + 3] > 90) { l = Math.min(l, i); q = i; } wide = Math.max(wide, q - l); }
        return { blob: r, hung: wide < cw * .3 };
    }
    // средний цвет вещи: подсказка для бирки
    function tone(src, m) {
        const c = canvas(24, 24), x = ctx(c); x.drawImage(apply(src, m), 0, 0, 24, 24);
        const d = x.getImageData(0, 0, 24, 24).data; let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 230) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
        return n ? [r / n, g / n, b / n].map(Math.round) : [128, 128, 128];
    }
    // запасной вариант: оставить фото целиком, фон сотрут кистью
    function full(src) { const c = canvas(src.width, src.height), x = ctx(c); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); return c; }
    window.Cutout = { full, open, mask, result, tone, load };
})();
