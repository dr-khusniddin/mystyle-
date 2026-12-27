// Движение на сайте: плавная прокрутка (Lenis), смена экранов и рейл с одеждой (GSAP)
(function () {
    'use strict';
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const g = window.gsap;
    const T = calm ? 0 : 1;                     // при «уменьшить движение» всё происходит мгновенно
    let lenis = null;
    if (g) g.config({ nullTargetWarn: false });
    if (window.Lenis && !calm) lenis = new window.Lenis({ lerp: .075, wheelMultiplier: .9, autoRaf: true });

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const clamp = (a, v, b) => Math.max(a, Math.min(b, v));

    function lock(on) { if (lenis) on ? lenis.stop() : lenis.start(); }
    function scrollTo(target) {
        const el = target || 0, offset = target ? -72 : 0;
        if (lenis) lenis.scrollTo(el, { offset, duration: 1.8 });
        else window.scrollTo({ top: target ? target.getBoundingClientRect().top + scrollY + offset : 0 });
    }

    // ---------- смена экранов: старый гаснет, новый собирается по частям ----------
    const io = g && !calm && 'IntersectionObserver' in window ? new IntersectionObserver(list => {
        const now = list.filter(e => e.isIntersecting).map(e => e.target);
        now.forEach(el => io.unobserve(el));
        if (now.length) rise(now, 0);
    }, { rootMargin: '0px 0px -8% 0px' }) : null;
    const from = { autoAlpha: 0, y: 38, rotationX: -14, transformPerspective: 900, transformOrigin: '50% 100%' };
    function rise(els, delay) {
        g.to(els, { autoAlpha: 1, y: 0, rotationX: 0, duration: .95, delay, ease: 'power3.out', stagger: { amount: Math.min(.95, els.length * .07) }, overwrite: true, clearProps: 'opacity,visibility,transform' });
    }
    function settle(root) {
        if (!g) return;
        root.querySelectorAll('[data-in]').forEach(el => { if (io) io.unobserve(el); g.killTweensOf(el); g.set(el, { clearProps: 'opacity,visibility,transform' }); });
    }
    function build(root, delay = 0) {
        if (!g || calm) return;
        settle(root);
        const els = [...root.querySelectorAll('[data-in]')], first = els.filter(el => el.getBoundingClientRect().top < innerHeight);
        g.set(els, from);
        rise(first, delay);
        els.filter(el => !first.includes(el)).forEach(el => io ? io.observe(el) : g.set(el, { clearProps: 'all' }));
    }
    function count(root) {
        root.querySelectorAll('[data-count]').forEach(el => {
            const n = +el.dataset.count, pre = el.dataset.pre || '', o = { v: 0 };
            if (!g || calm) { el.textContent = pre + n; return; }
            g.to(o, { v: n, duration: 1.5, delay: .25, ease: 'power3.out', onUpdate: () => { el.textContent = pre + Math.round(o.v); } });
        });
    }
    let turn = 0;
    function swap(old, next, ready) {
        const my = ++turn;
        const show = () => {
            if (my !== turn) return;
            document.querySelectorAll('.screen').forEach(s => { if (s !== next) { s.hidden = true; settle(s); } });
            if (g) { g.killTweensOf(next); g.set(next, { clearProps: 'opacity' }); }
            next.hidden = false;
            if (lenis) lenis.scrollTo(0, { immediate: true, force: true }); else window.scrollTo(0, 0);
            ready();
            if (g && !calm) g.fromTo(next.querySelectorAll('.title > span'), { yPercent: 115 }, { yPercent: 0, duration: 1.05, ease: 'power3.out', clearProps: 'transform' });
            build(next, .12);
            count(next);
        };
        if (!old || old === next || !g || calm) return show();
        g.to(old, { opacity: 0, duration: .38, ease: 'power1.in', overwrite: true, onComplete: () => { show(); g.set(old, { clearProps: 'opacity' }); } });
    }

    // «таблетка» меню: передний край бежит быстрее заднего, поэтому она тянется
    const pillAt = new WeakMap();
    function pill(nav, btn, jump) {
        const layer = nav.querySelector('.pill');
        if (!btn || !btn.offsetWidth) return;
        const L = btn.offsetLeft, R = nav.scrollWidth - L - btn.offsetWidth;
        const p = pillAt.get(nav) || { l: L, r: R, fresh: true };
        pillAt.set(nav, p);
        const put = () => { layer.style.clipPath = `inset(0 ${p.r}px 0 ${p.l}px round 99px)`; };
        if (!g || calm || jump || p.fresh) { if (g) g.killTweensOf(p); p.l = L; p.r = R; p.fresh = false; return put(); }
        const right = L > p.l;
        g.killTweensOf(p);
        g.to(p, { l: L, duration: right ? .85 : .42, ease: 'power3.out', onUpdate: put });
        g.to(p, { r: R, duration: right ? .42 : .85, ease: 'power3.out', onUpdate: put });
    }

    // кольцо вокруг курсора при нажатии
    if (g && !calm) addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse') return;
        const dot = document.createElement('i'), box = document.querySelector('dialog[open]') || document.body;
        dot.className = 'ring'; dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px';
        box.append(dot);
        g.fromTo(dot, { scale: .35, opacity: .95 }, { scale: 1.25, opacity: 0, duration: .75, ease: 'power2.out', onComplete: () => dot.remove() });
    }, true);

    // ---------- рейл ----------
    let clean = null;
    function rail(root, all, o) {
        if (clean) clean();
        clean = null;
        root.hidden = !all.length || !g;
        if (root.hidden) return;
        root.innerHTML = `<h2 class="sr">${esc(o.t.title)}</h2><div class="rack-stage"><div class="rack-bar"></div></div>
            <div class="rack-tags" role="group" aria-label="${esc(o.t.color)}"></div>
            <div class="rack-info"><p class="rack-name"></p><p class="rack-price"></p><button class="btn" data-r="buy"></button></div>
            <button class="icon rack-back" data-r="back" aria-label="${esc(o.t.back)}"><svg><use href="#i-x"/></svg></button>
            <button class="icon rack-prev" data-r="prev" aria-label="${esc(o.t.prev)}"><svg><use href="#i-back"/></svg></button>
            <button class="icon rack-next" data-r="next" aria-label="${esc(o.t.next)}"><svg><use href="#i-back"/></svg></button>`;
        const $ = s => root.querySelector(s), stage = $('.rack-stage');
        let list = [], els = [], active = 0, open = false, W = 0, H = 0, w = 0, slot = 0, x0 = 0;
        const color = {};                       // выбранный цвет каждой вещи
        const colorOf = it => it.colors.find(c => c.id === color[it.key]) || it.colors[0];

        function build() {
            W = stage.clientWidth;
            H = Math.min((stage.clientHeight - 76) / 1.14, W);
            w = Math.min(H * .84, W * .68);
            const min = W < 760 ? 24 : 48;
            const fit = Math.max(1, Math.floor((W * .94 - w) / min) + 1);
            const keep = list[active] && list[active].key;
            list = all.slice(0, Math.min(fit, 14));
            active = Math.max(0, keep ? list.findIndex(i => i.key === keep) : Math.floor((list.length - 1) / 2));
            slot = list.length > 1 ? clamp(min, (W * .82 - w) / (list.length - 1), 92) : 0;
            x0 = (W - w - slot * (list.length - 1)) / 2;
            stage.querySelectorAll('.hang').forEach(e => { g.killTweensOf([e, e.firstChild]); e.remove(); });
            els = list.map(it => {
                const b = document.createElement('button');
                b.className = 'hang' + (colorOf(it).hung ? ' hung' : '');
                b.style.cssText = `width:${w}px;height:${H}px`;
                b.setAttribute('aria-label', `${it.name}, ${it.price}`);
                b.innerHTML = `<span class="turn"><svg class="hook" viewBox="0 0 24 40"><path d="M12 40V22c0-4 6-4 6-11a6 6 0 0 0-12 0"/></svg><span class="cloth"><img alt="" src="${esc(colorOf(it).cut)}" draggable="false"></span></span>`;
                stage.append(b);
                return b;
            });
            root.classList.toggle('one', list.length < 2);
        }

        // где висит каждая вещь: выбранная повёрнута лицом и раздвигает соседей
        function place(time) {
            els.forEach((el, i) => {
                const on = i === active;
                let c = x0 + i * slot + (i < active ? slot / 2 : i > active ? w - slot / 2 : w / 2);
                if (open) c = on ? W / 2 : c + (i < active ? -50 : 50);
                el.classList.toggle('on', on);
                el.style.zIndex = on ? 50 : i < active ? i : 40 - i;
                el.tabIndex = open && !on ? -1 : 0;
                g.to(el, { x: c - w / 2, scale: on && open ? 1.12 : 1, transformOrigin: '50% 0%', duration: time * T, ease: open ? 'power2.inOut' : 'power2.out', overwrite: 'auto' });
                g.to(el.firstChild, { rotationY: on ? 0 : -72, transformPerspective: 1800, transformOrigin: '50% 0%', duration: time * T, ease: open ? 'power2.inOut' : 'power2.out', overwrite: 'auto' });
            });
            root.classList.toggle('open', open);
            info();
        }
        function info() {
            const it = list[active], c = colorOf(it);
            $('.rack-name').textContent = it.name + (it.colors.length > 1 && open ? `, ${c.name.toLowerCase()}` : '');
            $('.rack-price').textContent = [it.price, it.som].filter(Boolean).join(' / ');
            $('[data-r=buy]').textContent = open ? (it.sized ? o.t.size : o.t.add) : o.t.look;
            const tags = $('.rack-tags');
            tags.innerHTML = open && it.colors.length > 1 ? it.colors.map(k => `<button class="tag" data-color="${esc(k.id)}" aria-pressed="${k.id === c.id}" aria-label="${esc(k.name)}" title="${esc(k.name)}" style="--c:${esc(k.hex)}"></button>`).join('') : '';
            tags.style.left = Math.min(W / 2 + w * .56 + 12, W - 58) + 'px';
        }
        function choose(i, time = .95) { if (i !== active && list[i]) { active = i; place(time); } }
        function setOpen(v, time = 1.2) { if (open !== v) { open = v; place(time); } }

        // новый цвет «опускается» сверху вниз
        async function paint(id) {
            const it = list[active], el = els[active], c = it.colors.find(k => k.id === id);
            if (!c || colorOf(it) === c) return;
            color[it.key] = id;
            info();
            const again = $(`.tag[data-color="${CSS.escape(id)}"]`);
            if (again) again.focus({ preventScroll: true });
            const cloth = el.querySelector('.cloth'), img = new Image();
            img.alt = ''; img.src = c.cut; img.draggable = false;
            try { await img.decode(); } catch (e) { return; }
            if (color[it.key] !== id) return;
            el.classList.toggle('hung', !!c.hung);
            const old = [...cloth.children];
            cloth.append(img);
            g.fromTo(img, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.3 * T, ease: 'power1.inOut' });
            g.to(old, { clipPath: 'inset(100% 0% 0% 0%)', duration: 1.3 * T, ease: 'power1.inOut', onComplete: () => old.forEach(n => n.remove()) });
        }

        function slotAt(e) {
            const p = e.clientX - stage.getBoundingClientRect().left - x0;
            if (p < active * slot) return Math.max(0, Math.floor(p / slot));
            if (p > active * slot + w) return Math.min(list.length - 1, Math.floor((p - w) / slot) + 1);
            return active;
        }
        const step = d => { active = (active + d + list.length) % list.length; place(1.1); };
        stage.addEventListener('pointermove', e => {
            if (open || (e.pointerType !== 'mouse' && !e.isPrimary)) return;
            const y = e.clientY - stage.getBoundingClientRect().top;
            if (y < H + 60) choose(slotAt(e));
        });
        let downAt = 0;
        stage.addEventListener('pointerdown', () => { downAt = active; });
        root.addEventListener('click', e => {
            const tag = e.target.closest('.tag'), b = e.target.closest('[data-r]');
            if (tag) return paint(tag.dataset.color);
            if (b) {
                const it = list[active];
                if (b.dataset.r === 'back') { setOpen(false); els[active].focus({ preventScroll: true }); }
                else if (b.dataset.r === 'buy') open ? o.buy(it.key, colorOf(it).id) : setOpen(true);
                else step(b.dataset.r === 'next' ? 1 : -1);
                return;
            }
            if (!stage.contains(e.target)) return;
            if (e.detail === 0) {                       // клавиатура
                const i = els.indexOf(e.target.closest('.hang'));
                if (i >= 0) { active = i; open ? place(1) : setOpen(true); }
                return;
            }
            if (open) { if (!e.target.closest('.hang.on')) setOpen(false); return; }
            const i = slotAt(e);
            if (i !== active) choose(i); else if (i === downAt && e.target.closest('.hang')) setOpen(true);
        });
        stage.addEventListener('focusin', e => { const i = els.indexOf(e.target.closest('.hang')); if (i >= 0 && !open && e.target.matches(':focus-visible')) choose(i); });
        const key = e => {
            if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
            if (!open) return;
            if (e.key === 'Escape') { setOpen(false); els[active].focus({ preventScroll: true }); }
            if (e.key === 'ArrowRight') step(1);
            if (e.key === 'ArrowLeft') step(-1);
        };
        document.addEventListener('keydown', key);
        let last = innerWidth, wait;
        const size = () => { if (innerWidth === last) return; last = innerWidth; clearTimeout(wait); wait = setTimeout(() => { build(); place(0); }, 150); };
        addEventListener('resize', size);
        clean = () => { document.removeEventListener('keydown', key); removeEventListener('resize', size); els.forEach(e => g.killTweensOf([e, e.firstChild])); };

        build(); place(0);
        if (T && !root.dataset.shown) g.from(els, { opacity: 0, duration: 1.2, stagger: .06, ease: 'power1.out', clearProps: 'opacity' });
        root.dataset.shown = '1';
    }

    window.Motion = { lock, scrollTo, rail, swap, build, pill };
})();
