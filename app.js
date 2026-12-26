(function () {
    'use strict';

    const SHOP = window.SHOP, PRODUCTS = window.PRODUCTS, I18N = window.I18N;
    const HELP = '?';                       // «помогите подобрать размер»
    const $ = (s, el = document) => el.querySelector(s);
    const $$ = (s, el = document) => [...el.querySelectorAll(s)];
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const icon = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;

    // ---------- память устройства ----------
    const mem = {};
    const load = (k, d) => { try { const v = localStorage.getItem('ms.' + k); return v ? JSON.parse(v) : d; } catch (e) { return k in mem ? mem[k] : d; } };
    const save = (k, v) => { mem[k] = v; try { localStorage.setItem('ms.' + k, JSON.stringify(v)); } catch (e) { /* приватный режим */ } };

    // ---------- вещи ----------
    const ITEMS = PRODUCTS.flatMap(p => p.items.map((it, i) => {
        const nums = (it.price.match(/\d+(\.\d+)?/g) || ['0']).map(Number);
        return { ...it, key: `${p.id}-${i + 1}`, style: p, min: nums[0], max: nums[nums.length - 1] };
    }));
    const byKey = Object.fromEntries(ITEMS.map(i => [i.key, i]));

    // ---------- состояние ----------
    const array = v => Array.isArray(v) ? v : [];
    let lang = load('lang', 'ru');
    if (!I18N[lang]) lang = 'ru';
    let cart, favs;
    const readShared = () => {
        cart = array(load('cart', [])).filter(l => l && byKey[l.key] && l.qty > 0);
        favs = array(load('favs', [])).filter(k => byKey[k]);
    };
    readShared();
    let client = load('client', {}) || {};
    let draft = null;                       // заказ, готовый к отправке
    const filter = { style: 0, q: '', budget: 0, sort: 'style' };

    const t = k => I18N[lang][k] || I18N.ru[k] || k;
    const nm = o => o[lang] || o.ru;
    const count = lines => lines.reduce((s, l) => s + l.qty, 0);
    const sum = lines => {
        const a = lines.reduce((s, l) => s + byKey[l.key].min * l.qty, 0);
        const b = lines.reduce((s, l) => s + byKey[l.key].max * l.qty, 0);
        return a === b ? `$${a}` : `$${a}–$${b}`;
    };
    const sizeText = s => s === HELP ? t('helpSize') : s;

    // ---------- картинки ----------
    function pic(p, sizes, own, eager) {
        const src = own || p.image;
        const alt = esc(nm(p.title));
        const set = !own && p.photo ? `<source type="image/webp" srcset="${p.photo}-480.webp 480w, ${p.photo}-960.webp 960w" sizes="${sizes}">` : '';
        return `<picture>${set}<img src="${src}" alt="${alt}" ${eager ? '' : 'loading="lazy"'} decoding="async" style="object-position:${own ? '50% 50%' : p.focus || '50% 50%'}"></picture>`;
    }

    // ---------- витрина ----------
    function renderPanels() {
        $('#panels').innerHTML = PRODUCTS.map(p => `
            <button class="panel" data-style="${p.id}">
                ${pic(p, '(max-width:760px) 50vw, 34vw', null, true)}
                <span class="panel-text">
                    <span class="panel-name">${esc(nm(p.title))}</span>
                    <span class="panel-meta"><b>${esc(p.price)}</b> ${esc(nm(p.description))}</span>
                </span>
            </button>`).join('');
    }

    function heart(key) {
        const on = favs.includes(key);
        return `<button class="icon heart" data-fav="${key}" aria-pressed="${on}" aria-label="${esc(t(on ? 'unfav' : 'fav'))}">${icon('heart')}</button>`;
    }

    function row(it, withStyle) {
        return `<li class="item">
            ${withStyle ? `<span class="thumb">${pic(it.style, '80px', it.image)}</span>` : ''}
            <a class="item-name" href="#/item/${it.key}">${esc(nm(it.name))}${withStyle ? `<small>${esc(nm(it.style.title))}</small>` : ''}</a>
            <span class="price">${esc(it.price)}</span>
            ${heart(it.key)}
            <button class="btn small" data-go="item/${it.key}" aria-label="${esc(t('add') + ': ' + nm(it.name))}">${esc(t('add'))}</button>
        </li>`;
    }

    function renderList() {
        const q = filter.q.trim().toLowerCase();
        const found = ITEMS.filter(it =>
            (!filter.style || it.style.id === filter.style) &&
            (!filter.budget || it.min <= filter.budget) &&
            (!q || [...Object.values(it.name), ...Object.values(it.style.title)].some(s => s.toLowerCase().includes(q))));

        let html;
        if (!found.length) {
            html = `<div class="empty"><p>${esc(t('nothing'))}</p><button class="btn ghost" data-act="reset">${esc(t('reset'))}</button></div>`;
        } else if (q || filter.sort !== 'style') {
            if (filter.sort === 'cheap') found.sort((a, b) => a.min - b.min || a.max - b.max);
            if (filter.sort === 'exp') found.sort((a, b) => b.max - a.max || b.min - a.min);
            html = `<ul class="rows flat">${found.map(it => row(it, true)).join('')}</ul>`;
        } else {
            html = PRODUCTS.map(p => {
                const its = found.filter(it => it.style === p);
                return its.length ? `<article class="look" id="look-${p.id}">
                    <div class="look-photo">${pic(p, '(max-width:760px) 100vw, 45vw')}</div>
                    <div class="look-body">
                        <h2>${esc(nm(p.title))}</h2>
                        <p class="look-desc">${esc(nm(p.description))}</p>
                        <ul class="rows">${its.map(it => row(it)).join('')}</ul>
                        <button class="btn ghost" data-look="${p.id}">${esc(t('wholeLook'))}</button>
                    </div>
                </article>` : '';
            }).join('');
        }
        $('#list').innerHTML = html;
    }

    function renderBar() {
        $('#chips').innerHTML = [{ id: 0, label: t('all') }, ...PRODUCTS.map(p => ({ id: p.id, label: nm(p.title) }))]
            .map(c => `<button data-chip="${c.id}" aria-pressed="${filter.style === c.id}">${esc(c.label)}</button>`).join('');
        $('#budget').innerHTML = [0, 10, 20, 30].map(n => `<option value="${n}">${esc(n ? t('upTo').replace('{n}', n) : t('anyPrice'))}</option>`).join('');
        $('#budget').value = filter.budget;
        $('#sort').innerHTML = [['style', 'sortStyle'], ['cheap', 'sortCheap'], ['exp', 'sortExp']].map(([v, k]) => `<option value="${v}">${esc(t(k))}</option>`).join('');
        $('#sort').value = filter.sort;
    }

    function renderCounts() {
        const n = count(cart);
        const set = (el, v) => { el.textContent = v; el.hidden = !v; };
        set($('#cartCount'), n);
        set($('#favCount'), favs.length);
        const bar = $('#cartbar');
        bar.hidden = !n;
        bar.innerHTML = `<span>${esc(t('cart'))}, ${n} ${esc(t('pcs'))}</span><b>${sum(cart)}</b>`;
    }

    function renderAll() {
        document.documentElement.lang = lang;
        document.title = t('pageTitle');
        $$('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
        $$('[data-ph]').forEach(el => { el.placeholder = t(el.dataset.ph); });
        $$('[data-label]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.label)); if (el.matches('.icon')) el.title = t(el.dataset.label); });
        $$('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
        $('#modelImage').alt = t('founder');
        renderPanels(); renderBar(); renderList(); renderCounts(); route();
    }

    // ---------- корзина ----------
    const saveCart = () => { save('cart', cart); renderCounts(); };
    function addLine(key, size, qty) {
        const same = cart.find(l => l.key === key && l.size === size);
        if (same) same.qty = Math.min(99, same.qty + qty); else cart.push({ key, size, qty });
    }
    function setSize(i, size) {
        const line = cart[i];
        const same = cart.find((l, j) => j !== i && l.key === line.key && l.size === size);
        if (same) { same.qty = Math.min(99, same.qty + line.qty); cart.splice(i, 1); } else line.size = size;
    }

    // ---------- панель: вещь, корзина, оформление ----------
    const dlg = $('#panel');
    const toastEl = $('#toast');
    const path = () => location.hash.startsWith('#/') ? location.hash.slice(2) : '';
    let shown = '';
    let opener = null;

    function go(to, replace) {
        const url = '#/' + to;
        if (location.hash !== url) history[replace ? 'replaceState' : 'pushState'](null, '', url);
        route();
    }

    const head = (title, back) => `<header class="p-head">
        ${back ? `<button class="icon" data-go="${back}" aria-label="${esc(t('back'))}">${icon('back')}</button>` : ''}
        <h2 id="panelTitle" tabindex="-1">${esc(title)}</h2>
        <button class="icon" data-act="close" aria-label="${esc(t('close'))}">${icon('x')}</button></header>`;
    const emptyView = (title, text) => `${head(title)}<div class="p-body empty"><p>${esc(text)}</p><button class="btn" data-act="toCatalog">${esc(t('toCatalog'))}</button></div>`;
    const totalView = lines => `<div class="total"><span>${esc(t('total'))}</span><b>${sum(lines)}</b></div><p class="note">${esc(t('totalNote'))}</p>`;

    function sizeGuide(kind) {
        const rows = kind === 'shoes'
            ? [[t('shoe'), t('footLen')], ...SHOP.sizes.shoes.map((s, i) => [s, (23 + i * 0.65).toFixed(1)])]
            : [[t('size'), t('chest'), t('waist'), t('hips')],
                ['S', '86–92', '70–76', '92–98'], ['M', '93–100', '77–84', '99–104'], ['L', '101–108', '85–92', '105–110'], ['XL', '109–116', '93–101', '111–116'], ['XXL', '117–124', '102–110', '117–122']];
        const [h, ...body] = rows;
        return `<details class="guide"><summary>${esc(t('sizeGuide'))}</summary>
            <table><thead><tr>${h.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
            <tbody>${body.map(r => `<tr>${r.map((c, i) => i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`).join('')}</tr>`).join('')}</tbody></table>
            <p class="note">${esc(t('guideNote'))}</p></details>`;
    }

    const views = {
        item(key) {
            const it = byKey[key];
            if (!it) return null;
            const sizes = SHOP.sizes[it.size];
            const others = ITEMS.filter(o => o.style === it.style && o !== it);
            return `<div class="item-view">
                <div class="item-photo">${pic(it.style, '(max-width:760px) 100vw, 420px', it.image)}</div>
                <form class="item-form" id="itemForm" data-key="${key}" novalidate>
                    ${head(nm(it.name))}
                    <div class="p-body">
                        <div class="item-top"><b class="big-price">${esc(it.price)}</b>${heart(key)}
                            <button type="button" class="icon" data-act="share" aria-label="${esc(t('share'))}">${icon('share')}</button></div>
                        ${it.image ? '' : `<p class="note">${esc(t('lookPhoto'))}</p>`}
                        ${sizes ? `<fieldset class="sizes" aria-describedby="sizeErr"><legend>${esc(t('size'))}</legend>
                            ${sizes.map(s => `<label><input type="radio" name="size" value="${s}"><span>${s}</span></label>`).join('')}
                            <label><input type="radio" name="size" value="${HELP}"><span>${esc(t('helpSize'))}</span></label></fieldset>
                            <p class="err" id="sizeErr" role="alert"></p>
                            <p class="note">${esc(t('sizeNote'))}</p>${sizeGuide(it.size)}` : ''}
                        <div class="buy"><button class="btn" value="add">${esc(t('add'))}</button><button class="btn ghost" value="now">${esc(t('buyNow'))}</button></div>
                        <h3>${esc(t('completeLook'))}</h3>
                        <ul class="mini">${others.map(o => `<li><a href="#/item/${o.key}">${esc(nm(o.name))}</a><span class="price">${esc(o.price)}</span></li>`).join('')}</ul>
                    </div>
                </form></div>`;
        },
        cart() {
            if (!cart.length) return emptyView(t('cart'), t('cartEmpty'));
            return `${head(t('cart'))}<div class="p-body"><ul class="lines">${cart.map((l, i) => {
                const it = byKey[l.key], sizes = SHOP.sizes[it.size];
                return `<li><span class="thumb">${pic(it.style, '80px', it.image)}</span>
                    <div class="line-main"><a href="#/item/${l.key}">${esc(nm(it.name))}</a><span class="price">${esc(it.price)}</span>
                    ${sizes ? `<label class="pick"><span>${esc(t('size'))}</span><select data-size="${i}">${[...sizes, HELP].map(s => `<option value="${s}" ${s === l.size ? 'selected' : ''}>${esc(sizeText(s))}</option>`).join('')}</select></label>` : ''}</div>
                    <div class="line-side"><div class="qty" role="group" aria-label="${esc(t('qty'))}">
                        <button data-qty="${i}" data-d="-1" aria-label="${esc(t('less'))}" ${l.qty < 2 ? 'disabled' : ''}>−</button><output>${l.qty}</output><button data-qty="${i}" data-d="1" aria-label="${esc(t('more'))}">+</button></div>
                    <button class="link" data-del="${i}">${esc(t('remove'))}</button></div></li>`;
            }).join('')}</ul></div>
            <footer class="p-foot">${totalView(cart)}<button class="btn wide" data-go="checkout">${esc(t('checkout'))}</button></footer>`;
        },
        checkout() {
            if (!cart.length) return views.cart();
            const f = (id, label, attrs, opt) => `<label class="field"><span>${esc(t(label))}${opt ? ` <small>${esc(t('optional'))}</small>` : ''}</span><input name="${id}" value="${esc(client[id] || '')}" aria-describedby="err-${id}" ${attrs}><em class="err" id="err-${id}"></em></label>`;
            const pickup = client.how === 'pickup';
            return `<form id="orderForm" class="stack" novalidate>${head(t('yourOrder'), 'cart')}<div class="p-body">
                ${f('name', 'name', 'autocomplete="name" maxlength="80"')}
                ${f('phone', 'phone', 'type="tel" inputmode="tel" autocomplete="tel" maxlength="24" placeholder="+998"')}
                <fieldset class="sizes how-get"><legend>${esc(t('how'))}</legend>
                    <label><input type="radio" name="how" value="delivery" ${pickup ? '' : 'checked'}><span>${esc(t('delivery'))}</span></label>
                    <label><input type="radio" name="how" value="pickup" ${pickup ? 'checked' : ''}><span>${esc(t('pickup'))}</span></label></fieldset>
                <div id="addressBox" ${pickup ? 'hidden' : ''}>${f('address', 'address', 'autocomplete="street-address" maxlength="200"')}</div>
                <p class="note">${esc(t('deliveryNote'))}</p>
                <label class="field"><span>${esc(t('comment'))} <small>${esc(t('optional'))}</small></span><textarea name="comment" rows="3" maxlength="400">${esc(client.comment || '')}</textarea></label>
                </div><footer class="p-foot">${totalView(cart)}<button class="btn wide">${esc(t('next'))}</button></footer></form>`;
        },
        send() {
            if (!draft) return views.cart();
            const text = orderText(draft), enc = encodeURIComponent(text);
            return `${head(draft.sent ? t('opened') : t('almost'), draft.sent ? '' : 'checkout')}<div class="p-body">
                <p class="lead" aria-live="polite">${esc(t(draft.sent ? 'openedText' : 'almostText'))}</p>
                <a class="btn wide" data-sent href="https://t.me/${SHOP.telegram}?text=${enc}" target="_blank" rel="noopener">${icon('tg')}${esc(t('viaTg'))}</a>
                <a class="btn wide" data-sent href="https://wa.me/${SHOP.whatsapp}?text=${enc}" target="_blank" rel="noopener">${icon('wa')}${esc(t('viaWa'))}</a>
                <p class="note">${esc(t('chatEmpty'))}</p>
                <button class="btn ghost wide" data-act="copy">${esc(t('copy'))}</button>
                <pre class="slip" id="slip">${esc(text)}</pre></div>`;
        },
        fav() {
            return favs.length ? `${head(t('favs'))}<div class="p-body"><ul class="rows flat">${favs.map(k => row(byKey[k], true)).join('')}</ul></div>` : emptyView(t('favs'), t('favEmpty'));
        },
        orders() {
            const list = array(load('orders', []));
            if (!list.length) return emptyView(t('orders'), t('ordersEmpty'));
            return `${head(t('orders'))}<div class="p-body">${list.map((o, i) => {
                const lines = o.lines.filter(l => byKey[l.key]);
                return `<article class="order"><h3>${esc(o.no)}</h3><p class="note">${new Date(o.at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ru-RU')}, ${sum(lines)}</p>
                <ul>${lines.map(l => `<li>${lineText(l)}</li>`).join('')}</ul>
                <div class="buy"><button class="btn small" data-repeat="${i}">${esc(t('repeat'))}</button><button class="btn small ghost" data-resend="${i}">${esc(t('resend'))}</button></div></article>`;
            }).join('')}</div>`;
        }
    };

    function route() {
        const [name, arg] = path().split('/');
        const html = Object.hasOwn(views, name) ? views[name](arg) : null;
        if (!html) {
            shown = '';
            document.body.append(toastEl);
            if (dlg.open) { dlg.close(); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); }
            return;
        }
        const now = path();
        const fresh = now !== shown;
        const scroll = !fresh && $('.p-body', dlg) ? $('.p-body', dlg).scrollTop : 0;
        shown = now;
        dlg.className = name === 'item' ? 'modal' : 'side';
        document.body.append(toastEl);                     // innerHTML не должен стереть подсказку
        dlg.innerHTML = html;
        if (toastEl.classList.contains('on')) dlg.append(toastEl);
        dlg.setAttribute('aria-labelledby', 'panelTitle');
        if (!dlg.open) { opener = document.activeElement; dlg.showModal(); }
        if (fresh) { dlg.scrollTop = 0; $('#panelTitle').focus({ preventScroll: true }); } else $('.p-body', dlg).scrollTop = scroll;
    }

    // перерисовать панель, не теряя фокус клавиатуры
    function refresh(selector) {
        route();
        const el = selector && $(selector, dlg);
        if (el && !el.disabled) el.focus(); else if (dlg.open) $('#panelTitle').focus({ preventScroll: true });
    }

    // ---------- заказ ----------
    function lineText(l) {
        const it = byKey[l.key];
        const size = l.size ? `, ${t('size').toLowerCase()}: ${sizeText(l.size)}` : '';
        return esc(`${nm(it.name)} (${t('msgLook')}: ${nm(it.style.title)})${size}, ${l.qty} ${t('pcs')}, ${it.price}`);
    }
    function orderText(o) {
        const plain = s => { const d = document.createElement('textarea'); d.innerHTML = s; return d.value; };
        const c = o.client;
        return [
            t('msgHead'), `${t('msgOrder')} ${o.no}`, '',
            ...o.lines.filter(l => byKey[l.key]).map((l, i) => `${i + 1}. ${plain(lineText(l))}`), '',
            `${t('total')}: ${sum(o.lines.filter(l => byKey[l.key]))}`,
            `${t('name')}: ${c.name}`, `${t('phone')}: ${c.phone}`,
            c.how === 'pickup' ? `${t('how')}: ${t('pickup')}` : `${t('delivery')}: ${c.address}`,
            ...(c.comment ? [`${t('comment')}: ${c.comment}`] : [])
        ].join('\n');
    }
    function cleanPhone(raw) {
        const d = raw.replace(/\D/g, '');
        if (d.length === 9) return '+998' + d;
        return d.length >= 10 && d.length <= 15 ? '+' + d : '';
    }
    function orderNo() {
        const d = new Date(), p = n => String(n).padStart(2, '0');
        return `MS-${p(d.getDate())}${p(d.getMonth() + 1)}-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    async function copyText(text, ok) {
        try { await navigator.clipboard.writeText(text); toast(ok); } catch (e) {
            const slip = $('#slip');
            if (slip) { const r = document.createRange(); r.selectNodeContents(slip); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
            toast(t('copyFail'));
        }
    }

    let toastTimer;
    function toast(msg) {
        const el = toastEl;
        (dlg.open ? dlg : document.body).append(el);       // поверх открытой панели
        el.textContent = msg; el.classList.add('on');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { el.classList.remove('on'); document.body.append(el); }, 2600);
    }

    function toCatalog(id) {
        const el = (id && $('#look-' + id)) || $('#catalog');
        el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    function resetFilter(style) {
        Object.assign(filter, { style, q: '', budget: 0, sort: 'style' });
        $('#q').value = '';
        renderBar(); renderList();
    }

    // ---------- события ----------
    document.addEventListener('click', e => {
        const hit = s => e.target.closest(s);
        let el;
        if (e.target === dlg) return go('');
        if ((el = hit('a[href^="#/item/"]'))) { e.preventDefault(); return go(el.getAttribute('href').slice(2)); }
        if ((el = hit('[data-go]'))) return go(el.dataset.go);
        if ((el = hit('[data-lang]'))) { lang = el.dataset.lang; save('lang', lang); return renderAll(); }
        if ((el = hit('[data-style]'))) { resetFilter(0); return toCatalog(el.dataset.style); }
        if ((el = hit('[data-chip]'))) { filter.style = +el.dataset.chip; renderBar(); renderList(); return $(`[data-chip="${filter.style}"]`).focus({ preventScroll: true }); }
        if ((el = hit('[data-fav]'))) {
            const k = el.dataset.fav, on = !favs.includes(k);
            favs = on ? [...favs, k] : favs.filter(x => x !== k);
            save('favs', favs); renderCounts();
            $$(`[data-fav="${k}"]`).forEach(b => { b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', t(on ? 'unfav' : 'fav')); });
            if (path() === 'fav') refresh();
            return;
        }
        if ((el = hit('[data-look]'))) {
            ITEMS.filter(i => i.style.id === +el.dataset.look).forEach(i => addLine(i.key, SHOP.sizes[i.size] ? HELP : '', 1));
            saveCart(); go('cart'); return toast(t('lookAdded'));
        }
        if ((el = hit('[data-qty]'))) {
            const l = cart[+el.dataset.qty];
            l.qty = Math.max(1, Math.min(99, l.qty + +el.dataset.d));
            saveCart(); return refresh(`[data-qty="${el.dataset.qty}"][data-d="${el.dataset.d}"]`);
        }
        if ((el = hit('[data-del]'))) { cart.splice(+el.dataset.del, 1); saveCart(); return refresh(); }
        if (hit('[data-sent]')) {                          // ссылка сама откроет чат
            if (!draft.sent) {
                draft.sent = true;
                save('orders', [draft, ...array(load('orders', []))].slice(0, 20));
                cart = []; saveCart();
                client.comment = ''; save('client', client);
            }
            return setTimeout(route, 300);
        }
        if ((el = hit('[data-repeat]'))) {
            load('orders', [])[+el.dataset.repeat].lines.filter(l => byKey[l.key]).forEach(l => addLine(l.key, l.size, l.qty));
            saveCart(); return go('cart');
        }
        if ((el = hit('[data-resend]'))) { draft = load('orders', [])[+el.dataset.resend]; return go('send'); }
        if (!(el = hit('[data-act]'))) return;
        switch (el.dataset.act) {
            case 'close': return go('');
            case 'home': e.preventDefault(); go(''); return scrollTo({ top: 0, behavior: 'smooth' });
            case 'about': e.preventDefault(); return $('#about').scrollIntoView();
            case 'toCatalog': go(''); return toCatalog();
            case 'reset': return resetFilter(0);
            case 'copy': return copyText(orderText(draft), t('copied'));
            case 'share': {
                if (navigator.share) return navigator.share({ title: $('#panelTitle').textContent, url: location.href }).catch(() => {});
                return copyText(location.href, t('linkCopied'));
            }
            case 'theme': {
                const dark = document.documentElement.dataset.theme !== 'dark';
                document.documentElement.dataset.theme = dark ? 'dark' : 'light';
                $('meta[name="theme-color"]').content = dark ? '#12100e' : '#f4eeea';
                return save('theme', dark ? 'dark' : 'light');
            }
        }
    });

    document.addEventListener('submit', e => {
        e.preventDefault();
        const form = e.target;
        if (form.id === 'itemForm') {
            const it = byKey[form.dataset.key];
            const size = SHOP.sizes[it.size] ? new FormData(form).get('size') : '';
            if (size === null) { $('#sizeErr').textContent = t('pickSize'); return $('input[name=size]', form).focus(); }
            addLine(it.key, size, 1); saveCart();
            if (e.submitter && e.submitter.value === 'now') return go('checkout');
            return toast(t('added'));
        }
        if (form.id === 'orderForm') {
            const d = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
            const phone = cleanPhone(d.phone);
            const bad = {
                name: d.name ? '' : t('errName'),
                phone: phone ? '' : t('errPhone'),
                address: d.how === 'pickup' || d.address ? '' : t('errAddress')
            };
            for (const k in bad) { $('#err-' + k).textContent = bad[k]; form.elements[k].setAttribute('aria-invalid', !!bad[k]); }
            const first = Object.keys(bad).find(k => bad[k]);
            if (first) return form.elements[first].focus();
            client = { ...d, phone }; save('client', client);
            draft = { no: orderNo(), at: Date.now(), lines: cart.map(l => ({ ...l })), client: { ...client }, sent: false };
            go('send');
        }
    });

    document.addEventListener('change', e => {
        const el = e.target;
        if (el.id === 'budget') { filter.budget = +el.value; renderList(); }
        if (el.id === 'sort') { filter.sort = el.value; renderList(); }
        if (el.name === 'size') $('#sizeErr').textContent = '';
        if (el.name === 'how') $('#addressBox').hidden = el.value === 'pickup';
        if (el.dataset.size) { setSize(+el.dataset.size, el.value); saveCart(); refresh(`[data-size="${el.dataset.size}"]`); }
    });
    // введённое в форме не теряется при закрытии и смене языка
    document.addEventListener('input', e => {
        if (e.target.id === 'q') { filter.q = e.target.value; return renderList(); }
        const f = e.target.form;
        if (f && f.id === 'orderForm') { client[e.target.name] = e.target.value; save('client', client);
            const err = $('#err-' + e.target.name);
            if (err) { err.textContent = ''; e.target.removeAttribute('aria-invalid'); }
        }
    });

    dlg.addEventListener('cancel', e => { e.preventDefault(); go(''); });
    addEventListener('popstate', route);
    addEventListener('hashchange', route);
    addEventListener('storage', e => { if (e.key === 'ms.cart' || e.key === 'ms.favs') { readShared(); renderCounts(); renderList(); if (path() === 'cart' || path() === 'fav') route(); } });

    // ---------- запуск ----------
    $('#channel').href = SHOP.channel;
    $('#phoneLink').href = 'tel:' + SHOP.phone.replace(/[^\d+]/g, '');
    $('#phoneLink').textContent = SHOP.phone;
    $('#tgLink').href = 'https://t.me/' + SHOP.telegram;
    $('#waLink').href = 'https://wa.me/' + SHOP.whatsapp;
    renderAll();
})();
