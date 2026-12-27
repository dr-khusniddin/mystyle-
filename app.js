(function () {
    'use strict';

    const SHOP = window.SHOP, DB = window.SHOP_DB || {}, I18N = window.I18N;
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
    let PRODUCTS = [], ITEMS = [], byKey = {};
    let pay = {};                           // курс, карта, адрес самовывоза, доставка
    let live = false;                       // данные только что получены из базы

    const money = n => '$' + (+n).toFixed(2).replace(/\.00$/, '');

    // товары из products.js
    function fromFile() {
        return {
            settings: {},
            styles: window.PRODUCTS.map(p => ({ ...p, items: undefined })),
            items: window.PRODUCTS.flatMap(p => p.items.map((it, i) => {
                const nums = (it.price.match(/\d+(\.\d+)?/g) || ['0']).map(Number);
                return {
                    id: `${p.id}-${i + 1}`, style_id: p.id, name: it.name, description: {}, price: it.price,
                    price_min: nums[0], price_max: nums[1] || null, size_kind: it.size, sizes: SHOP.sizes[it.size] || [],
                    images: it.image ? [it.image] : [], colors: it.colors || [], in_stock: true
                };
            }))
        };
    }

    function setData(d) {
        PRODUCTS = d.styles;
        const styles = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
        ITEMS = d.items.filter(i => styles[i.style_id]).map(i => ({
            ...i, key: i.id, style: styles[i.style_id], min: +i.price_min, max: +(i.price_max || i.price_min),
            price: i.price || money(i.price_min) + (i.price_max ? '-' + money(i.price_max) : ''),
            size: i.size_kind, sizes: i.sizes || [], images: i.images || [], colors: i.colors || [],
            thumb: (i.images || [])[0] || (i.colors || []).map(c => c.cut).find(Boolean)
        }));
        byKey = Object.fromEntries(ITEMS.map(i => [i.key, i]));
        pay = d.settings || {};
        for (const k of ['telegram', 'whatsapp', 'phone', 'channel']) if (pay[k]) SHOP[k] = pay[k];
        if (filter.style && !styles[filter.style]) filter.style = 0;
        const gone = readShared();
        renderAll();
        if (gone) { save('cart', cart); toast(t('goneFromCart')); }
    }

    async function fromDb() {
        const get = async q => {
            const res = await fetch(`${DB.url}/rest/v1/${q}`, { headers: { apikey: DB.key }, signal: AbortSignal.timeout(8000) });
            if (!res.ok) throw new Error(res.status);
            return res.json();
        };
        const [styles, items, settings] = await Promise.all([
            get('styles?select=*&hidden=is.false&order=sort,id'), get('items?select=*&hidden=is.false&order=sort,id'), get('settings?select=data')
        ]);
        return { styles, items, settings: settings[0] ? settings[0].data : {} };
    }

    // ---------- состояние ----------
    const array = v => Array.isArray(v) ? v : [];
    let lang = load('lang', 'ru');
    if (!I18N[lang]) lang = 'ru';
    let cart = [], favs = [];
    const readShared = () => {
        const saved = array(load('cart', []));
        cart = saved.filter(l => l && byKey[l.key] && byKey[l.key].in_stock && l.qty > 0);
        cart.forEach(l => { const s = byKey[l.key].sizes; if (!s.length) l.size = ''; else if (!s.includes(l.size)) l.size = HELP; fixColor(l); });
        favs = array(load('favs', [])).filter(k => byKey[k]);
        return cart.length < saved.length;
    };
    let client = load('client', {}) || {};
    let draft = null;                       // заказ, готовый к отправке
    const filter = { style: 0, q: '', budget: 0, sort: 'style' };

    const t = k => I18N[lang][k] || I18N.ru[k] || k;
    const nm = o => o[lang] || o.ru;
    const count = lines => lines.reduce((s, l) => s + l.qty, 0);
    const sum = lines => {
        const a = lines.reduce((s, l) => s + byKey[l.key].min * l.qty, 0);
        const b = lines.reduce((s, l) => s + byKey[l.key].max * l.qty, 0);
        return a === b ? money(a) : `${money(a)}–${money(b)}`;
    };
    // суммы в сумах по курсу из кабинета, каждая вещь округляется до тысячи
    const uzs = n => Math.round(n * pay.rate / 1000) * 1000;
    const som = (a, b) => {
        if (!(pay.rate > 0)) return '';
        const f = n => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
        return `${a === b ? f(a) : f(a) + '–' + f(b)} ${t('som')}`;
    };
    const itemSom = it => som(uzs(it.min), uzs(it.max));
    const sumSom = lines => som(lines.reduce((s, l) => s + uzs(byKey[l.key].min) * l.qty, 0), lines.reduce((s, l) => s + uzs(byKey[l.key].max) * l.qty, 0));
    const exact = lines => lines.every(l => byKey[l.key].min === byKey[l.key].max);
    const priceHtml = it => `<span class="price">${esc(it.price)}${itemSom(it) ? `<small>${itemSom(it)}</small>` : ''}</span>`;
    // цвет вещи в корзине: если такого больше нет, берём первый
    function fixColor(l) {
        const cs = byKey[l.key].colors;
        if (!cs.some(c => c.id === l.color)) l.color = cs.length ? cs[0].id : '';
    }
    const colorName = l => { const c = byKey[l.key].colors.find(c => c.id === l.color); return c ? nm(c.name) : ''; };
    const sizeText = s => s === HELP ? t('helpSize') : s;

    // ---------- картинки ----------
    // фото из кабинета хранятся парой: …-l.jpg (большое) и …-s.jpg (маленькое)
    function pic(p, sizes, own, eager) {
        const src = own || p.image;
        const alt = esc(own ? '' : nm(p.title));
        const attr = `alt="${alt}" ${eager ? '' : 'loading="lazy"'} decoding="async" style="object-position:${own ? '50% 50%' : esc(p.focus || '50% 50%')}"`;
        if (!src) return '';
        if (/-c\.(png|webp)$/.test(src)) return `<img class="cut" src="${esc(src)}" alt="${alt}" loading="lazy" decoding="async">`;
        if (/-l\.jpg$/.test(src)) return `<img src="${esc(src)}" srcset="${esc(src.replace(/-l\.jpg$/, '-s.jpg'))} 480w, ${esc(src)} 1200w" sizes="${sizes}" ${attr}>`;
        const set = !own && p.photo ? `<source type="image/webp" srcset="${esc(p.photo)}-480.webp 480w, ${esc(p.photo)}-960.webp 960w" sizes="${sizes}">` : '';
        return `<picture>${set}<img src="${esc(src)}" ${attr}></picture>`;
    }

    // ---------- рейл: вещи, у которых есть фото без фона, по очереди из каждого стиля ----------
    const railItems = () => ITEMS.filter(i => i.in_stock && i.on_rail !== false && i.colors.some(c => c.cut));
    function renderRail() {
        const all = railItems();
        const box = $('#rackSeller');
        box.hidden = !seller;
        box.className = all.length ? 'rack-seller' : 'rack-seller empty-rack';
        if (seller) box.innerHTML = `${all.length ? '' : `<div class="rack-bar"></div><h2>${esc(t('railEmpty'))}</h2><p>${esc(t('railEmptyText'))}</p>`}<a class="btn${all.length ? ' small ghost' : ''}" href="admin.html">${esc(t('railAdd'))}</a>`;
        const byStyle = PRODUCTS.map(p => all.filter(i => i.style === p));
        const list = [];
        for (let n = 0; byStyle.some(s => s[n]); n++) byStyle.forEach(s => s[n] && list.push(s[n]));
        Motion.rail($('#rack'), list.map(i => ({
            key: i.key, name: nm(i.name), price: i.price, som: itemSom(i), sized: i.sizes.length > 0,
            colors: i.colors.filter(c => c.cut).map(c => ({ id: c.id, name: nm(c.name), hex: c.hex, cut: c.cut, hung: c.hung }))
        })), {
            buy: (key, color) => go(`item/${key}/${color}`),
            t: { title: t('railTitle'), look: t('railLook'), size: t('railSize'), add: t('add'), color: t('color'), back: t('back'), prev: t('prev'), next: t('nextItem') }
        });
    }

    // ---------- экраны ----------
    const SCREENS = ['rail', 'styles', 'catalog', 'how', 'about'];
    const TONES = ['#62c1f2', '#2fb8a2', '#ff7a57', '#f1f6f8', '#f3c56b', '#b9a0f2'];
    const tone = p => TONES[Math.max(0, PRODUCTS.indexOf(p)) % TONES.length];
    let screen = '', hasRail = false, auto = true;
    // продавец, который вошёл в кабинет на этом устройстве, видит на витрине кнопку «Добавить одежду»
    const seller = (() => { try { return !!DB.url && !!localStorage.getItem(`sb-${new URL(DB.url).hostname.split('.')[0]}-auth-token`); } catch (e) { return false; } })();
    const screenEl = n => $(`.screen[data-screen="${n}"]`);
    function markNav(jump) {
        $$('#nav [data-nav]').forEach(b => { b.hidden = b.dataset.nav === 'rail' && !hasRail; if (b.dataset.nav === screen) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
        $$('#nav .pill span').forEach(s => { s.hidden = s.dataset.for === 'rail' && !hasRail; });
        const b = $(`#nav [data-nav="${screen}"]`);
        Motion.pill($('#nav'), b, jump);
    }
    function setScreen(name) {
        if (name === 'rail' && !hasRail) name = 'styles';
        if (name === screen) return;
        const old = screen && screenEl(screen);
        screen = name;
        markNav(!old);
        Motion.swap(old, screenEl(name), () => { if (name === 'rail') renderRail(); });
    }
    const stat = (n, label, pre = '') => `<div class="stat" data-in><b data-count="${n}" data-pre="${pre}">${pre}${n}</b><span>${esc(label)}</span></div>`;
    function renderStats() {
        const min = Math.min(...ITEMS.map(i => i.min));
        $$('.stats').forEach(el => { el.innerHTML = (el.dataset.stats === 'styles' ? stat(PRODUCTS.length, t('statStyles')) : '') + stat(ITEMS.length, t('statItems')) + stat(min, t('statFrom'), '$'); });
    }

    // ---------- витрина ----------
    function renderPanels() {
        $('#panels').innerHTML = PRODUCTS.map(p => `
            <button class="panel" data-style="${p.id}" data-in style="--c:${tone(p)}">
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

    const addBtn = it => it.in_stock
        ? `<button class="btn small" data-go="item/${it.key}" aria-label="${esc(t('add') + ': ' + nm(it.name))}">${esc(t('add'))}</button>`
        : `<span class="sold">${esc(t('soldOut'))}</span>`;

    function row(it, withStyle) {
        return `<li class="item" data-in style="--c:${tone(it.style)}">
            ${withStyle || it.thumb ? `<span class="thumb">${pic(it.style, '80px', it.thumb)}</span>` : ''}
            <a class="item-name" href="#/item/${it.key}">${esc(nm(it.name))}${withStyle ? `<small>${esc(nm(it.style.title))}</small>` : ''}</a>
            ${priceHtml(it)}${heart(it.key)}${addBtn(it)}</li>`;
    }
    function card(it) {
        return `<li class="card" data-in><a class="card-photo" href="#/item/${it.key}" tabindex="-1" aria-hidden="true">${pic(it.style, '(max-width:760px) 50vw, 25vw', it.thumb)}</a>
            <a class="item-name" href="#/item/${it.key}">${esc(nm(it.name))}</a>
            <div class="card-line">${priceHtml(it)}${heart(it.key)}</div>${addBtn(it)}</li>`;
    }
    // если у всех вещей есть свои фото, показываем карточками
    function rows(its) {
        if (its.every(i => i.thumb)) return `<ul class="cards">${its.map(card).join('')}</ul>`;
        return `<ul class="rows ${its.some(i => i.thumb) ? 'flat' : ''}">${its.map(i => row(i)).join('')}</ul>`;
    }

    function renderList(typing) {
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
                return its.length ? `<article class="look" id="look-${p.id}" data-in style="--c:${tone(p)}">
                    <div class="look-photo">${pic(p, '(max-width:760px) 100vw, 45vw')}</div>
                    <div class="look-body">
                        <h2>${esc(nm(p.title))}</h2>
                        <p class="look-desc">${esc(nm(p.description))}</p>
                        ${rows(its)}
                        ${its.some(i => i.in_stock) ? `<button class="btn ghost" data-look="${p.id}">${esc(t('wholeLook'))}</button>` : ''}
                    </div>
                </article>` : '';
            }).join('');
        }
        $('#list').innerHTML = html;
        $('#list').classList.toggle('solo', !!filter.style);
        if (screen === 'catalog' && !typing) Motion.build($('#list'));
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
        $('#channel').href = SHOP.channel;
        $('#phoneLink').href = 'tel:' + SHOP.phone.replace(/[^\d+]/g, '');
        $('#phoneLink').textContent = SHOP.phone;
        $('#tgLink').href = 'https://t.me/' + SHOP.telegram;
        $('#waLink').href = 'https://wa.me/' + SHOP.whatsapp;
        if (!PRODUCTS.length) return;       // товары ещё загружаются
        hasRail = seller || railItems().length > 0;
        if (screen === 'rail') renderRail();
        renderStats(); renderPanels(); renderBar(); renderList(); renderCounts(); route(); markNav(true);
    }

    // ---------- корзина ----------
    const saveCart = () => { save('cart', cart); renderCounts(); };
    function addLine(key, size, qty, color = '') {
        const line = { key, size, qty, color };
        fixColor(line);
        const same = cart.find(l => l.key === key && l.size === size && l.color === line.color);
        if (same) same.qty = Math.min(99, same.qty + qty); else cart.push(line);
    }
    function setSize(i, size) {
        const line = cart[i];
        const same = cart.find((l, j) => j !== i && l.key === line.key && l.size === size && l.color === line.color);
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
    const totalView = lines => `<div class="total"><span>${esc(t('total'))}</span><b>${sum(lines)}${sumSom(lines) ? `<small>${sumSom(lines)}</small>` : ''}</b></div><p class="note">${esc(t(exact(lines) ? 'totalExact' : 'totalNote'))}</p>`;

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

    const howNote = how => how === 'pickup'
        ? (pay.pickup ? `${t('pickupAt')}: ${pay.pickup}` : t('pickupNote'))
        : (pay.delivery || t('deliveryNote'));
    // оплата переводом: карту показываем, только если данные свежие и сумма точная
    function payBox(o) {
        const card = live && pay.card && o.exact;
        return `<section class="pay"><h3>${esc(t('payTitle'))}</h3>
            ${card ? `<p>${esc(t('payTo'))}</p><p class="card-no"><b>${esc(pay.card)}</b><button class="btn small ghost" data-act="copyCard">${esc(t('copyCard'))}</button></p>
            ${pay.holder ? `<p>${esc(pay.holder)}</p>` : ''}<p><b>${esc(o.sumSom || o.sum)}</b>${o.client.how === 'pickup' ? '' : ' ' + esc(t('plusDelivery'))}</p>` : `<p>${esc(t('payLater'))}</p>`}
            <p>${esc(t('payCheck'))}</p></section>`;
    }

    const views = {
        item(key, colorId) {
            const it = byKey[key];
            if (!it) return null;
            const sizes = it.sizes.length ? it.sizes : null;
            const about = it.description && nm(it.description);
            const color = it.colors.find(c => c.id === colorId) || it.colors[0];
            const shots = [...(color && color.cut ? [color.cut] : []), ...it.images];
            if (!shots.length) shots.push(null);
            const others = ITEMS.filter(o => o.style === it.style && o !== it);
            return `<div class="item-view">
                <div class="item-photo${shots.length > 1 ? ' many' : ''}" ${shots.length > 1 ? `tabindex="0" role="group" aria-label="${esc(nm(it.name))}"` : ''}>${shots.map(u => pic(it.style, '(max-width:760px) 100vw, 420px', u)).join('')}</div>
                <form class="item-form" id="itemForm" data-key="${key}" novalidate>
                    ${head(nm(it.name))}
                    <div class="p-body">
                        <div class="item-top"><b class="big-price">${esc(it.price)}${itemSom(it) ? `<small>${itemSom(it)}</small>` : ''}</b>${heart(key)}
                            <button type="button" class="icon" data-act="share" aria-label="${esc(t('share'))}">${icon('share')}</button></div>
                        ${about ? `<p class="about-item">${esc(about)}</p>` : ''}
                        ${it.thumb ? '' : `<p class="note">${esc(t('lookPhoto'))}</p>`}
                        ${it.colors.length ? `<fieldset class="sizes colors"><legend>${esc(t('color'))}</legend>${it.colors.map(c => `<label><input type="radio" name="color" value="${esc(c.id)}" ${c === color ? 'checked' : ''}><span><i style="background:${esc(c.hex)}"></i>${esc(nm(c.name))}</span></label>`).join('')}</fieldset>` : ''}
                        ${sizes && it.in_stock ? `<fieldset class="sizes" aria-describedby="sizeErr"><legend>${esc(t('size'))}</legend>
                            ${sizes.map(s => `<label><input type="radio" name="size" value="${esc(s)}"><span>${esc(s)}</span></label>`).join('')}
                            <label><input type="radio" name="size" value="${HELP}"><span>${esc(t('helpSize'))}</span></label></fieldset>
                            <p class="err" id="sizeErr" role="alert"></p>
                            <p class="note">${esc(t('sizeNote'))}</p>${it.size === 'none' ? '' : sizeGuide(it.size)}` : ''}
                        ${it.in_stock ? `<div class="buy"><button class="btn" value="add">${esc(t('add'))}</button><button class="btn ghost" value="now">${esc(t('buyNow'))}</button></div>` : `<p class="sold">${esc(t('soldOut'))}</p>`}
                        ${seller ? `<a class="btn ghost" href="admin.html#edit-${it.key}">${esc(t('sellerEdit'))}</a>` : ''}
                        ${others.length ? `<h3>${esc(t('completeLook'))}</h3>
                        <ul class="mini">${others.map(o => `<li><a href="#/item/${o.key}">${esc(nm(o.name))}</a><span class="price">${esc(o.price)}</span></li>`).join('')}</ul>` : ''}
                    </div>
                </form></div>`;
        },
        cart() {
            if (!cart.length) return emptyView(t('cart'), t('cartEmpty'));
            return `${head(t('cart'))}<div class="p-body"><ul class="lines">${cart.map((l, i) => {
                const it = byKey[l.key], sizes = it.sizes.length ? it.sizes : null;
                return `<li><span class="thumb">${pic(it.style, '80px', it.thumb)}</span>
                    <div class="line-main"><a href="#/item/${l.key}">${esc(nm(it.name))}</a>${colorName(l) ? `<span class="note">${esc(colorName(l))}</span>` : ''}${priceHtml(it)}
                    ${sizes ? `<label class="pick"><span>${esc(t('size'))}</span><select data-size="${i}">${[...sizes, HELP].map(s => `<option value="${esc(s)}" ${s === l.size ? 'selected' : ''}>${esc(sizeText(s))}</option>`).join('')}</select></label>` : ''}</div>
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
                <p class="note" id="howNote">${esc(howNote(client.how))}</p>
                <label class="field"><span>${esc(t('comment'))} <small>${esc(t('optional'))}</small></span><textarea name="comment" rows="3" maxlength="400">${esc(client.comment || '')}</textarea></label>
                </div><footer class="p-foot">${totalView(cart)}<button class="btn wide">${esc(t('next'))}</button></footer></form>`;
        },
        send() {
            if (!draft) return views.cart();
            const text = textOf(draft), enc = encodeURIComponent(text);
            return `${head(draft.sent ? t('opened') : t('almost'), draft.sent ? '' : 'checkout')}<div class="p-body">
                <p class="lead" aria-live="polite">${esc(t(draft.sent ? 'openedText' : 'almostText'))}</p>
                <a class="btn wide" data-sent href="https://t.me/${SHOP.telegram}?text=${enc}" target="_blank" rel="noopener">${icon('tg')}${esc(t('viaTg'))}</a>
                <a class="btn wide" data-sent href="https://wa.me/${SHOP.whatsapp}?text=${enc}" target="_blank" rel="noopener">${icon('wa')}${esc(t('viaWa'))}</a>
                ${payBox(draft)}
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
                return `<article class="order"><h3>${esc(o.no)}</h3><p class="note">${new Date(o.at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ru-RU')}, ${esc(o.sum || sum(lines))}</p>
                <ul>${(o.list || lines.map(plainLine)).map(s => `<li>${esc(s)}</li>`).join('')}</ul>
                <div class="buy"><button class="btn small" data-repeat="${i}">${esc(t('repeat'))}</button><button class="btn small ghost" data-resend="${i}">${esc(t('resend'))}</button></div></article>`;
            }).join('')}</div>`;
        }
    };

    function route() {
        const [name, ...args] = path().split('/');
        if (!PRODUCTS.length) return;
        if (SCREENS.includes(name)) { auto = false; setScreen(name); }
        else if (!screen || (auto && !name && hasRail)) setScreen('rail');       // стартовый экран, пока человек сам не выбрал другой
        const html = Object.hasOwn(views, name) ? views[name](...args) : null;
        if (!html) {
            shown = '';
            document.body.append(toastEl);
            if (dlg.open) { dlg.close(); Motion.lock(false); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); }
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
        if (!dlg.open) { opener = document.activeElement; dlg.showModal(); Motion.lock(true); }
        if (fresh) { dlg.scrollTop = 0; $('#panelTitle').focus({ preventScroll: true }); } else $('.p-body', dlg).scrollTop = scroll;
    }

    // перерисовать панель, не теряя фокус клавиатуры
    function refresh(selector) {
        route();
        const el = selector && $(selector, dlg);
        if (el && !el.disabled) el.focus(); else if (dlg.open) $('#panelTitle').focus({ preventScroll: true });
    }

    // ---------- заказ ----------
    function plainLine(l) {
        const it = byKey[l.key];
        const size = (colorName(l) ? `, ${t('color').toLowerCase()}: ${colorName(l)}` : '') + (l.size ? `, ${t('size').toLowerCase()}: ${sizeText(l.size)}` : '');
        return `${nm(it.name)} (${t('msgLook')}: ${nm(it.style.title)})${size}, ${l.qty} ${t('pcs')}, ${it.price}`;
    }
    function orderText(o) {
        const c = o.client, lines = o.lines.filter(l => byKey[l.key]);
        return [
            t('msgHead'), `${t('msgOrder')} ${o.no}`, '',
            ...lines.map((l, i) => `${i + 1}. ${plainLine(l)}`), '',
            `${t('total')}: ${[sum(lines), sumSom(lines)].filter(Boolean).join(', ')}`,
            `${t('name')}: ${c.name}`, `${t('phone')}: ${c.phone}`,
            c.how === 'pickup' ? `${t('how')}: ${t('pickup')}` : `${t('delivery')}: ${c.address}`,
            ...(c.comment ? [`${t('comment')}: ${c.comment}`] : []),
            t('msgPay')
        ].join('\n');
    }
    const textOf = o => o.text || orderText(o);      // текст и цены фиксируются в момент заказа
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

    function resetFilter(style) {
        Object.assign(filter, { style, q: '', budget: 0, sort: 'style' });
        $('#q').value = '';
        renderBar(); renderList();
    }

    // ---------- события ----------
    document.addEventListener('click', e => {
        const hit = s => e.target.closest(s);
        let el;
        if (e.target === dlg) return go(screen);
        if ((el = hit('a[href^="#/item/"]'))) { e.preventDefault(); return go(el.getAttribute('href').slice(2)); }
        if ((el = hit('[data-go]'))) return go(el.dataset.go);
        if ((el = hit('[data-lang]'))) { lang = el.dataset.lang; save('lang', lang); return renderAll(); }
        if ((el = hit('[data-style]'))) { resetFilter(+el.dataset.style); return go('catalog'); }
        if ((el = hit('[data-nav]'))) return go(el.dataset.nav);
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
            ITEMS.filter(i => i.style.id === +el.dataset.look && i.in_stock).forEach(i => addLine(i.key, i.sizes.length ? HELP : '', 1));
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
            load('orders', [])[+el.dataset.repeat].lines.filter(l => byKey[l.key] && byKey[l.key].in_stock).forEach(l => addLine(l.key, l.size, l.qty, l.color));
            cart.forEach(l => { const s = byKey[l.key].sizes; if (s.length && !s.includes(l.size)) l.size = HELP; });
            saveCart(); return go('cart');
        }
        if ((el = hit('[data-resend]'))) { draft = load('orders', [])[+el.dataset.resend]; return go('send'); }
        if (!(el = hit('[data-act]'))) return;
        switch (el.dataset.act) {
            case 'close': return go(screen);
            case 'home': e.preventDefault(); if (screen === (hasRail ? 'rail' : 'styles')) return Motion.scrollTo(0); return go(hasRail ? 'rail' : 'styles');
            case 'toCatalog': return go('catalog');
            case 'reset': return resetFilter(0);
            case 'copy': return copyText(textOf(draft), t('copied'));
            case 'copyCard': return copyText(pay.card.replace(/\s/g, ''), t('cardCopied'));
            case 'share': {
                if (navigator.share) return navigator.share({ title: $('#panelTitle').textContent, url: location.href }).catch(() => {});
                return copyText(location.href, t('linkCopied'));
            }
            case 'theme': {
                const dark = document.documentElement.dataset.theme === 'light';
                document.documentElement.dataset.theme = dark ? 'dark' : 'light';
                $('meta[name="theme-color"]').content = dark ? '#04151d' : '#dcecf0';
                return save('look', dark ? 'dark' : 'light');
            }
        }
    });

    document.addEventListener('submit', e => {
        e.preventDefault();
        const form = e.target;
        if (form.id === 'itemForm') {
            const it = byKey[form.dataset.key];
            const size = it.sizes.length ? new FormData(form).get('size') : '';
            if (size === null) { $('#sizeErr').textContent = t('pickSize'); return $('input[name=size]', form).focus(); }
            addLine(it.key, size, 1, new FormData(form).get('color') || ''); saveCart();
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
            Object.assign(draft, { sum: sum(cart), sumSom: sumSom(cart), exact: exact(cart), list: cart.map(plainLine), text: orderText(draft) });
            go('send');
        }
    });

    document.addEventListener('change', e => {
        const el = e.target;
        if (el.id === 'budget') { filter.budget = +el.value; renderList(); }
        if (el.id === 'sort') { filter.sort = el.value; renderList(); }
        if (el.name === 'size') $('#sizeErr').textContent = '';
        if (el.name === 'color') {
            const c = byKey[el.form.dataset.key].colors.find(c => c.id === el.value), box = $('.item-photo');
            if (c && c.cut && $('.cut', box)) { $('.cut', box).src = c.cut; box.scrollLeft = 0; }
        }
        if (el.name === 'how') { $('#addressBox').hidden = el.value === 'pickup'; $('#howNote').textContent = howNote(el.value); }
        if (el.dataset.size) { setSize(+el.dataset.size, el.value); saveCart(); refresh(`[data-size="${el.dataset.size}"]`); }
    });
    // введённое в форме не теряется при закрытии и смене языка
    document.addEventListener('input', e => {
        if (e.target.id === 'q') { filter.q = e.target.value; return renderList(true); }
        const f = e.target.form;
        if (f && f.id === 'orderForm') { client[e.target.name] = e.target.value; save('client', client);
            const err = $('#err-' + e.target.name);
            if (err) { err.textContent = ''; e.target.removeAttribute('aria-invalid'); }
        }
    });

    dlg.addEventListener('cancel', e => { e.preventDefault(); go(screen); });
    addEventListener('popstate', route);
    addEventListener('hashchange', route);
    addEventListener('resize', () => markNav(true));
    if (document.fonts) document.fonts.ready.then(() => markNav(true));
    addEventListener('storage', e => { if (e.key === 'ms.cart' || e.key === 'ms.favs') { readShared(); renderCounts(); renderList(); if (path() === 'cart' || path() === 'fav') route(); } });

    // ---------- запуск ----------
    (async () => {
        if (!DB.url || !DB.key) return setData(fromFile());
        const cached = load('data', null);
        if (cached) setData(cached); else renderAll();
        try {
            const fresh = await fromDb();
            if (!fresh.styles.length) throw new Error('empty');
            live = true;
            const same = JSON.stringify(fresh) === JSON.stringify(cached);
            if (!same) { save('data', fresh); setData(fresh); }
        } catch (e) {
            console.warn('База недоступна, показаны сохранённые товары', e);
            if (!cached) setData(fromFile());
        }
    })();
})();
