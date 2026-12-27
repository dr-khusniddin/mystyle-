(function () {
    'use strict';

    const cfg = window.SHOP_DB || {};
    const $ = (s, el = document) => el.querySelector(s);
    const $$ = (s, el = document) => [...el.querySelectorAll(s)];
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const app = $('#app'), dlg = $('#panel'), toastEl = $('#toast');
    const LANGS = [['ru', 'по-русски'], ['uz', "o'zbekcha"], ['en', 'English']];
    const SIZES = { clothes: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'], shoes: ['35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'], none: [] };
    const BUCKET = 'photos';
    const COLORS = [['Чёрный', 'Qora', 'Black', '#1c1b1a'], ['Белый', 'Oq', 'White', '#f7f5f2'], ['Серый', 'Kulrang', 'Grey', '#8d8c8a'], ['Бежевый', 'Bej', 'Beige', '#d8c3a5'], ['Коричневый', 'Jigarrang', 'Brown', '#6b4630'], ['Красный', 'Qizil', 'Red', '#b3202a'], ['Бордовый', "To'q qizil", 'Burgundy', '#5e1626'], ['Розовый', 'Pushti', 'Pink', '#eab0bd'], ['Оранжевый', "To'q sariq", 'Orange', '#d9742b'], ['Жёлтый', 'Sariq', 'Yellow', '#e8c62f'], ['Зелёный', 'Yashil', 'Green', '#2f6b45'], ['Хаки', 'Xaki', 'Khaki', '#6d6b4a'], ['Голубой', 'Havorang', 'Light blue', '#8fb8d8'], ['Синий', "Ko'k", 'Blue', '#1f3c78'], ['Фиолетовый', 'Binafsha', 'Purple', '#5f3b82'], ['Разноцветный', 'Rang-barang', 'Multicolour', '#b9a58c']];

    if (!cfg.url || !cfg.key) {
        app.innerHTML = '<div class="login"><h2>База ещё не подключена</h2><p>Впишите адрес проекта и публичный ключ Supabase в файл config.js.</p></div>';
        return;
    }
    const db = window.supabase.createClient(cfg.url, cfg.key);

    let styles = [], items = [], settings = {};
    let tab = 'rail', query = '';
    let edit = null;                 // открытая форма: { type, row, photos, removed, dirty }

    // ---------- сообщения ----------
    let timer;
    function toast(msg) {
        (dlg.open ? dlg : document.body).append(toastEl);
        toastEl.textContent = msg; toastEl.classList.add('on');
        clearTimeout(timer);
        timer = setTimeout(() => toastEl.classList.remove('on'), 3500);
    }
    function explain(e) {
        const m = (e && e.message) || String(e);
        if (/Invalid login/i.test(m)) return 'Неверная почта или пароль';
        if (/fetch|network|Load failed/i.test(m)) return 'Нет связи с базой. Проверьте интернет и попробуйте ещё раз';
        if (e && e.code === '23503') return 'В этом стиле есть вещи. Сначала перенесите или удалите их';
        if (/row-level security|0 rows|JWT|permission/i.test(m)) return 'Нет прав на изменение. Войдите ещё раз';
        if (/wasm|out of memory|memory access|allocat/i.test(m)) return 'Телефону не хватило памяти, чтобы убрать фон. Закройте другие вкладки и попробуйте ещё раз';
        if (/exceeded the maximum/i.test(m)) return 'Фото слишком большое';
        return 'Не получилось: ' + m;
    }
    const must = ({ data, error }) => { if (error) throw error; return data; };

    // ---------- вход ----------
    function loginView(msg) {
        $('#logout').hidden = true;
        app.innerHTML = `<form class="login" id="login"><h2>Вход</h2>
            <label class="field"><span>Почта</span><input name="email" type="email" autocomplete="username" required></label>
            <label class="field"><span>Пароль</span><input name="password" type="password" autocomplete="current-password" required></label>
            <p class="err" role="alert">${esc(msg)}</p><button class="btn">Войти</button></form>`;
    }

    async function start() {
        const { data: { session } } = await db.auth.getSession();
        if (!session) return loginView('');
        try {
            if (!must(await db.rpc('is_admin'))) {
                await db.auth.signOut();
                return loginView('У этого пользователя нет доступа к кабинету');
            }
            await reload();
            $('#logout').hidden = false;
            render();
            const m = location.hash.match(/^#edit-([a-z0-9-]+)$/);
            if (m) { history.replaceState(null, '', location.pathname); if (items.some(i => i.id === m[1])) open('item', m[1]); }
        } catch (e) { loginView(explain(e)); }
    }

    async function reload() {
        const [a, b, c] = await Promise.all([
            db.from('styles').select('*').order('sort').order('id'),
            db.from('items').select('*').order('sort').order('id'),
            db.from('settings').select('data').single()
        ]);
        styles = must(a); items = must(b); settings = must(c).data || {};
    }

    // ---------- списки ----------
    const smallUrl = u => u.replace(/-l\.jpg$/, '-s.jpg');
    const thumbOf = i => i.images[0] ? smallUrl(i.images[0]) : (i.colors.find(c => c.cut) || {}).cut;
    const styleImg = s => s.photo ? s.photo + '-480.webp' : smallUrl(s.image || '');
    const img = src => src ? `<img src="${esc(src)}" alt="" loading="lazy">` : '';
    const money = n => '$' + (+n).toFixed(2).replace(/\.00$/, '');
    const priceOf = i => money(i.price_min) + (i.price_max ? '–' + money(i.price_max) : '');
    const arrows = (type, row, list) => {
        const n = list.indexOf(row);
        const b = (d, rot, label, off) => `<button class="icon" data-move="${type}" data-id="${esc(row.id)}" data-d="${d}" aria-label="${label}" ${off ? 'disabled' : ''}><svg viewBox="0 0 24 24" style="rotate:${rot}deg"><path d="m5 15 7-7 7 7"/></svg></button>`;
        return b(-1, 0, 'Выше', n === 0) + b(1, 180, 'Ниже', n === list.length - 1);
    };

    function render() {
        const tabs = [['rail', 'Витрина'], ['items', 'Все вещи'], ['styles', 'Стили'], ['settings', 'Настройки']];
        app.innerHTML = `<div class="tabs" role="group" aria-label="Раздел">${tabs.map(([k, l]) => `<button data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</div><div id="view"></div>`;
        ({ rail: railView, items: itemsView, styles: stylesView, settings: settingsView })[tab]();
    }

    const onRail = i => i.colors.some(c => c.cut);
    function railView() {
        const up = items.filter(i => onRail(i) && i.on_rail && i.in_stock && !i.hidden), off = items.filter(i => onRail(i) && !up.includes(i)), none = items.filter(i => !onRail(i));
        const cell = (i, on) => `<li class="shelf"><button data-edit="item" data-id="${esc(i.id)}" aria-label="Изменить: ${esc(i.name.ru)}"><img src="${esc(i.colors.find(c => c.cut).cut)}" alt="" loading="lazy"></button>
            <b>${esc(i.name.ru)}</b><span class="note">${priceOf(i)}${i.colors.length > 1 ? `, цветов: ${i.colors.length}` : ''}</span>
            ${on ? `<button class="link" data-shelf="${esc(i.id)}" data-on="">Снять с витрины</button>` : `<button class="link" data-shelf="${esc(i.id)}" data-on="1">Вернуть на витрину</button>`}</li>`;
        $('#view').innerHTML = `<div class="add-big"><h2>Добавить одежду на витрину</h2>
            <p>Повесьте вещь на вешалку у ровной стены и снимите её целиком, спереди. Фон уберётся сам.</p>
            <label class="btn pickfile">Выбрать фото или снять<input type="file" id="quickFile" accept="image/*"></label></div>
            <section class="group"><h2>Сейчас на витрине${up.length ? `: ${up.length}` : ''}</h2>${up.length ? `<ul class="shelves">${up.map(i => cell(i, true)).join('')}</ul>` : '<p class="note">Пока пусто. Добавьте первую вещь, и раздел «Витрина» появится на сайте у всех.</p>'}</section>
            ${off.length ? `<section class="group"><h2>Сняты с витрины</h2><ul class="shelves">${off.map(i => cell(i, false)).join('')}</ul></section>` : ''}
            ${none.length ? `<section class="group"><h2>Есть в каталоге, но без фото</h2><p class="note" style="margin-bottom:.7rem">Если вы снимаете одну из этих вещей, нажмите рядом с ней. Название и цена уже заполнены.</p>${none.map(i => `<div class="a-row slim"><span><b>${esc(i.name.ru)}</b><small>${esc((styles.find(s => s.id === i.style_id) || { title: {} }).title.ru)}, ${priceOf(i)}</small></span><label class="btn small ghost pickfile">Добавить фото<input type="file" data-photo-for="${esc(i.id)}" accept="image/*" aria-label="Добавить фото: ${esc(i.name.ru)}"></label></div>`).join('')}</section>` : ''}`;
    }
    async function shelf(id, on) {
        try {
            must(await db.from('items').update(on ? { on_rail: true, in_stock: true, hidden: false } : { on_rail: false }).eq('id', id).select().single());
            toast(on ? 'Вещь снова на витрине' : 'Снято с витрины. В каталоге вещь осталась');
        } catch (e) { toast(explain(e)); }
        await reload(); render();
    }

    function itemsView() {
        $('#view').innerHTML = `<div class="a-bar"><button class="btn" data-new="item">Добавить вещь</button>
            <label class="search"><input id="aq" type="search" placeholder="Найти вещь" aria-label="Найти вещь" value="${esc(query)}"></label></div><div id="alist"></div>`;
        itemList();
    }
    function itemList() {
        const q = query.trim().toLowerCase();
        const html = styles.map(s => {
            const all = items.filter(i => i.style_id === s.id);
            const list = all.filter(i => !q || Object.values(i.name).some(n => String(n).toLowerCase().includes(q)));
            if (!list.length && q) return '';
            return `<section class="group"><h2>${esc(s.title.ru)}</h2>${list.map(i => {
                const notes = [i.hidden && 'скрыта', !i.in_stock && 'нет в наличии', !thumbOf(i) && 'нет фото', !i.colors.some(c => c.cut) && 'нет на витрине', i.price_max && 'цена не точная'].filter(Boolean);
                return `<div class="a-row ${i.hidden || !i.in_stock ? 'off' : ''}"><span class="thumb">${img(thumbOf(i))}</span>
                    <button class="name" data-edit="item" data-id="${esc(i.id)}">${esc(i.name.ru)}<small>${priceOf(i)}${notes.length ? `, <span class="state">${notes.join(', ')}</span>` : ''}</small></button>
                    <span class="acts">${q ? '' : arrows('item', i, all)}<button class="btn small ghost" data-edit="item" data-id="${esc(i.id)}">Изменить</button></span></div>`;
            }).join('') || '<p class="note">Пока нет вещей.</p>'}</section>`;
        }).join('');
        $('#alist').innerHTML = html || `<p>${q ? 'Ничего не нашлось.' : 'Сначала добавьте стиль.'}</p>`;
    }

    function stylesView() {
        $('#view').innerHTML = `<div class="a-bar"><button class="btn" data-new="style">Добавить стиль</button></div>${styles.map(s =>
            `<div class="a-row ${s.hidden ? 'off' : ''}"><span class="thumb">${img(styleImg(s))}</span>
            <button class="name" data-edit="style" data-id="${s.id}">${esc(s.title.ru)}<small>${esc([s.price, s.description.ru].filter(Boolean).join(', '))}${s.hidden ? ', <span class="state">скрыт</span>' : ''}</small></button>
            <span class="acts">${arrows('style', s, styles)}<button class="btn small ghost" data-edit="style" data-id="${s.id}">Изменить</button></span></div>`).join('')}`;
    }

    const field = (name, label, value, attrs = '', hint = '') => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value)}" ${attrs}>${hint ? `<small>${hint}</small>` : ''}</label>`;

    function settingsView() {
        const s = settings;
        $('#view').innerHTML = `<form id="set" novalidate>
            <h2>Оплата</h2>
            ${field('rate', 'Курс: сколько сумов за $1', s.rate, 'inputmode="decimal" autocomplete="off"', 'Пока поле пустое, цены видны только в долларах.')}
            ${field('card', 'Номер карты для перевода', s.card, 'inputmode="numeric" autocomplete="off" maxlength="24"', 'Его увидит каждый, кто оформляет заказ. Если оставить пустым, покупатель прочитает, что номер пришлёт продавец.')}
            ${field('holder', 'Имя на карте', s.holder, 'autocomplete="off" maxlength="60"')}
            <h2>Получение</h2>
            <label class="field"><span>Адрес и время самовывоза</span><textarea name="pickup" rows="2" maxlength="300">${esc(s.pickup)}</textarea></label>
            <label class="field"><span>Условия доставки</span><textarea name="delivery" rows="2" maxlength="300">${esc(s.delivery)}</textarea><small>Например, цена и срок. Если пусто, покупатель прочитает, что стоимость назовёт продавец.</small></label>
            <h2>Куда приходят заказы</h2>
            ${field('telegram', 'Telegram, имя пользователя', s.telegram, 'autocomplete="off" placeholder="gavhar_rahmatullayeva"')}
            ${field('whatsapp', 'WhatsApp, номер', s.whatsapp, 'inputmode="tel" autocomplete="off" placeholder="998941959824"')}
            ${field('phone', 'Телефон на сайте', s.phone, 'inputmode="tel" autocomplete="off" placeholder="+998 94 195 98 24"')}
            <p class="err" role="alert"></p><button class="btn">Сохранить настройки</button></form>
            <form id="pass" class="login" style="margin:3rem 0 0"><h2 style="font-size:1.4rem">Сменить пароль</h2>
            <label class="field"><span>Новый пароль</span><input name="password" type="password" autocomplete="new-password" minlength="10" required><small>Не короче 10 символов.</small></label>
            <p class="err" role="alert"></p><button class="btn ghost">Сменить пароль</button></form>`;
    }

    async function saveSettings(form) {
        const d = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
        const err = $('.err', form); err.textContent = '';
        const fail = (name, msg) => { err.textContent = msg; form.elements[name].focus(); };
        const rate = d.rate ? +d.rate.replace(/\s/g, '').replace(',', '.') : null;
        if (d.rate && !(rate > 0)) return fail('rate', 'Курс должен быть числом, например 12500');
        const card = d.card.replace(/\D/g, '');
        if (d.card && card.length !== 16) return fail('card', 'В номере карты должно быть 16 цифр');
        const tg = d.telegram.replace(/^(https?:\/\/)?t\.me\//, '').replace(/^@/, '');
        if (tg && !/^\w{4,32}$/.test(tg)) return fail('telegram', 'Впишите имя пользователя Telegram, без пробелов');
        const wa = d.whatsapp.replace(/\D/g, '');
        if (d.whatsapp && (wa.length < 11 || wa.length > 15)) return fail('whatsapp', 'Впишите номер WhatsApp с кодом страны, например 998941959824');
        const data = { ...settings, rate, card: card.replace(/(\d{4})(?=\d)/g, '$1 '), holder: d.holder, pickup: d.pickup, delivery: d.delivery, telegram: tg, whatsapp: wa, phone: d.phone };
        await busy(form, async () => {
            settings = must(await db.from('settings').update({ data }).eq('id', 1).select().single()).data;
            settingsView(); toast('Настройки сохранены');
        });
    }

    // ---------- форма вещи и стиля ----------
    function open(type, id) {
        const row = (type === 'item' ? items : styles).find(r => String(r.id) === String(id));
        if (type === 'item' && !styles.length) return toast('Сначала добавьте стиль');
        const urls = !row ? [] : type === 'item' ? row.images : row.image ? [row.image] : [];
        edit = { type, row, photos: urls.map(url => ({ url })), removed: [], dirty: false, sizes: new Set(row && row.sizes), colors: ((row && row.colors) || []).map(c => ({ ...c })) };
        const r = row || {};
        const val = (o, l) => (o && o[l]) || '';
        const names = (key, label, req) => LANGS.map(([l, n]) => field(`${key}_${l}`, `${label} ${n}`, val(r[key], l), 'maxlength="80" autocomplete="off"', l === 'ru' ? '' : req ? 'Если пусто, покажем русское.' : '')).join('');
        const common = `<div><b>Фото</b><div class="photos" id="photos"></div></div>`;
        const rail = `<div><b>Фото для витрины</b><p class="note" style="margin:.3rem 0 .7rem">Есть в другом цвете? Добавьте ещё одно фото.</p><div id="colors"></div></div>`;
        const railCheck = `<label class="check"><input type="checkbox" name="on_rail" ${r.on_rail === false ? '' : 'checked'}>Показывать на витрине</label>`;
        const split = names('name', 'Название', true).split('</label>');
        const body = type === 'item' ? `${rail}
            ${split[0]}</label>
            <label class="field"><span>Стиль</span><select name="style_id">${styles.map(s => `<option value="${s.id}" ${s.id === r.style_id ? 'selected' : ''}>${esc(s.title.ru)}</option>`).join('')}</select></label>
            <div class="two">${field('price_min', 'Цена, $', r.price_min, 'inputmode="decimal" autocomplete="off"')}${field('price_max', 'До, $', r.price_max, 'inputmode="decimal" autocomplete="off"')}</div>
            <p class="note">Для точной цены оставьте «До» пустым. Номер карты покупатель увидит, только когда у всех вещей в заказе точная цена.</p>
            <label class="field"><span>Тип размеров</span><select name="size_kind">${[['clothes', 'Одежда'], ['shoes', 'Обувь'], ['none', 'Без таблицы размеров']].map(([k, l]) => `<option value="${k}" ${k === (r.size_kind || 'clothes') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <fieldset class="sizes" id="sizes"></fieldset>
            <details class="more"><summary>Ещё: описание, переводы, другие фото</summary><div>
            <div class="two">${field('own_size', 'Другой размер', '', 'maxlength="12" autocomplete="off"')}<button type="button" class="btn ghost" data-act="ownSize">Добавить размер</button></div>
            ${split.slice(1).join('</label>')}
            ${common.replace('<b>Фото</b>', '<b>Другие фото: на человеке, детали</b>')}
            ${LANGS.map(([l, n]) => `<label class="field"><span>Описание ${n}</span><textarea name="description_${l}" rows="2" maxlength="1000">${esc(val(r.description, l))}</textarea></label>`).join('')}
            </div></details>
            ${railCheck}
            <label class="check"><input type="checkbox" name="in_stock" ${r.in_stock === false ? '' : 'checked'}>Есть в наличии</label>
            <label class="check"><input type="checkbox" name="visible" ${r.hidden ? '' : 'checked'}>Показывать в магазине</label>`
            : `${common}${names('title', 'Название', true)}${names('description', 'Описание', true)}
            ${field('price', 'Цена на главном экране', r.price, 'maxlength="20" autocomplete="off" placeholder="$9"')}
            <label class="check"><input type="checkbox" name="visible" ${r.hidden ? '' : 'checked'}>Показывать в магазине</label>`;
        const titles = { item: ['Новая вещь', 'Изменить вещь'], style: ['Новый стиль', 'Изменить стиль'] };
        dlg.innerHTML = `<form id="editForm" class="stack" novalidate>
            <header class="p-head"><h2 id="panelTitle" tabindex="-1">${titles[type][row ? 1 : 0]}</h2><button type="button" class="icon" data-act="close" aria-label="Закрыть"><svg><path d="m5 5 14 14M19 5 5 19"/></svg></button></header>
            <div class="p-body">${body}</div>
            <footer class="p-foot"><p class="err" role="alert"></p><div class="buy"><button class="btn">Сохранить</button>${row ? '<button type="button" class="btn danger" data-act="ask">Удалить</button>' : ''}</div></footer></form>`;
        drawPhotos(); if (type === 'item') { drawSizes(); drawColors(); }
        if (!dlg.open) dlg.showModal();
        $('#panelTitle').focus();
    }

    function drawPhotos() {
        const many = edit.type === 'item';
        $('#photos').innerHTML = edit.photos.map((p, i) => `<figure><img src="${esc(p.preview || smallUrl(p.url))}" alt="Фото ${i + 1}">
            <figcaption>${i ? `<button type="button" class="link" data-first="${i}">Сделать главным</button>` : many ? '<b>Главное</b>' : '<span></span>'}<button type="button" class="link" data-drop="${i}">Убрать</button></figcaption></figure>`).join('')
            + (many || !edit.photos.length ? `<label class="drop">Добавить фото<input type="file" id="file" accept="image/*" ${many ? 'multiple' : ''}></label>` : '');
    }
    // ---------- цвета и вырезанные фото ----------
    function drawColors() {
        $('#colors').innerHTML = edit.colors.map((c, i) => `<div class="color"><img src="${esc(c.preview || c.cut)}" alt="Вещь без фона">
            <div><label class="field"><span>Цвет</span><select data-cname="${i}">${COLORS.map((k, n) => `<option value="${n}" ${k[0] === c.name.ru ? 'selected' : ''}>${k[0]}</option>`).join('')}</select></label>
            <label class="hex">Оттенок бирки <input type="color" data-chex="${i}" value="${esc(c.hex)}"></label>
            <div class="color-acts">${c.src ? `<button type="button" class="link" data-brush="${i}">Поправить края</button>` : ''}<button type="button" class="link" data-cdrop="${i}">Убрать</button></div></div></div>`).join('')
            + `<label class="drop wide-drop"><span id="cutText">${edit.colors.length ? 'Добавить ещё цвет' : 'Добавить фото для витрины'}</span><input type="file" id="cutFile" accept="image/*"></label>`;
    }
    async function addColor(file) {
        const mine = edit, box = $('.wide-drop'), say = s => { const el = $('#cutText'); if (el) el.textContent = s; };
        if (!file || mine.cutting) return;
        mine.cutting = true; box.classList.add('busy');
        try {
            say('Убираю фон. В первый раз это дольше');
            await new Promise(ok => setTimeout(ok, 60));       // даём показать надпись
            const src = await Cutout.open(file);
            let mask, byHand = false;
            try { mask = await Cutout.mask(src); } catch (e) { console.warn(e); mask = Cutout.full(src); byHand = true; }
            const { blob, hung } = await Cutout.result(src, mask);
            if (edit !== mine) return;
            const [r, g, b] = Cutout.tone(src, mask), hex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
            const vivid = Math.max(r, g, b) - Math.min(r, g, b) > 30;       // у цветной вещи не предлагаем серый и чёрный
            const near = COLORS.slice(vivid ? 3 : 0, -1).map(k => [k, [1, 3, 5].reduce((s, p, n) => s + (parseInt(k[3].substr(p, 2), 16) - [r, g, b][n]) ** 2, 0)]).sort((x, y) => x[1] - y[1])[0][0];
            edit.colors.push({ id: 'c' + newId().slice(-7), name: { ru: near[0], uz: near[1], en: near[2] }, hex, blob, hung, src, mask, preview: URL.createObjectURL(blob) });
            edit.dirty = true;
            if (byHand) toast('Фон не убрался сам. Нажмите «Поправить края» и сотрите его пальцем');
        } catch (e) { toast(explain(e)); }
        mine.cutting = false;
        if (edit === mine) drawColors();
    }

    // кисть: стереть лишнее или вернуть нужное
    function brush(i) {
        const c = edit.colors[i], { src } = c;
        const m = document.createElement('canvas'); m.width = src.width; m.height = src.height;
        const mx = m.getContext('2d'); mx.drawImage(c.mask, 0, 0);
        const form = $('#editForm'); form.hidden = true;
        dlg.insertAdjacentHTML('beforeend', `<div class="stack" id="brush"><header class="p-head"><h2 tabindex="-1">Поправить края</h2></header>
            <div class="p-body"><canvas width="${src.width}" height="${src.height}"></canvas>
            <div class="tabs" role="group" aria-label="Кисть" style="margin:0"><button type="button" data-mode="0" aria-pressed="true">Стереть</button><button type="button" data-mode="1" aria-pressed="false">Вернуть</button></div>
            <label class="field"><span>Размер кисти</span><input type="range" min="8" max="120" value="40" id="brushSize"></label></div>
            <footer class="p-foot"><p class="err" role="alert"></p><div class="buy"><button type="button" class="btn" data-ok>Готово</button><button type="button" class="btn ghost" data-no>Отмена</button></div></footer></div>`);
        const root = $('#brush'), cv = $('canvas', root), x = cv.getContext('2d'), tmp = document.createElement('canvas');
        tmp.width = cv.width; tmp.height = cv.height; const tx = tmp.getContext('2d');
        let mode = 0, last = null;
        const draw = () => {
            tx.globalCompositeOperation = 'copy'; tx.drawImage(src, 0, 0); tx.globalCompositeOperation = 'destination-in'; tx.drawImage(m, 0, 0);
            x.clearRect(0, 0, cv.width, cv.height); x.globalAlpha = .22; x.drawImage(src, 0, 0); x.globalAlpha = 1; x.drawImage(tmp, 0, 0);
        };
        const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
        const stroke = e => {
            const p = at(e), k = cv.width / cv.getBoundingClientRect().width;
            mx.globalCompositeOperation = mode ? 'source-over' : 'destination-out';
            mx.strokeStyle = '#fff'; mx.lineCap = 'round'; mx.lineWidth = +$('#brushSize').value * k;
            mx.beginPath(); mx.moveTo(...(last || p)); mx.lineTo(p[0] + .01, p[1]); mx.stroke();
            last = p; draw();
        };
        cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); last = null; stroke(e); });
        cv.addEventListener('pointermove', e => { if (last) stroke(e); });
        ['pointerup', 'pointercancel'].forEach(n => cv.addEventListener(n, () => { last = null; }));
        const done = () => { root.remove(); form.hidden = false; };
        root.addEventListener('click', async e => {
            const b = e.target.closest('[data-mode]');
            if (b) { mode = +b.dataset.mode; $$('[data-mode]', root).forEach(k => k.setAttribute('aria-pressed', k === b)); }
            if (e.target.closest('[data-no]')) done();
            if (e.target.closest('[data-ok]')) {
                try {
                    const { blob, hung } = await Cutout.result(src, m);
                    URL.revokeObjectURL(c.preview);
                    Object.assign(c, { mask: m, blob, hung, preview: URL.createObjectURL(blob) });
                    edit.dirty = true; done(); drawColors();
                } catch (err) { $('.err', root).textContent = explain(err); }
            }
        });
        draw(); $('h2', root).focus();
    }

    function drawSizes() {
        const kind = $('[name=size_kind]').value;
        const list = [...new Set([...SIZES[kind], ...edit.sizes])];
        $('#sizes').innerHTML = `<legend>Размеры в наличии</legend>${list.map(s => `<label><input type="checkbox" name="sz" value="${esc(s)}" ${edit.sizes.has(s) ? 'checked' : ''}><span>${esc(s)}</span></label>`).join('') || '<p class="note">Размеров нет. Вещь продаётся без выбора размера.</p>'}`;
    }

    // фото уменьшаем в браузере и сохраняем двумя размерами
    async function shrink(file) {
        const url = URL.createObjectURL(file);
        try {
            const im = new Image(); im.src = url;
            try { await im.decode(); } catch (e) { throw new Error('файл «' + file.name + '» не открывается как фото. Подойдут JPG и PNG'); }
            const make = async (w, q) => {
                const k = Math.min(1, w / im.naturalWidth);
                const c = document.createElement('canvas');
                c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
                const x = c.getContext('2d');
                x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
                x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
                return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('браузер не смог обработать фото')), 'image/jpeg', q));
            };
            return { l: await make(1200, .84), s: await make(480, .8) };
        } finally { URL.revokeObjectURL(url); }
    }
    const newId = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const pathsOf = url => {
        const mark = `/storage/v1/object/public/${BUCKET}/`;
        const i = url.indexOf(mark);
        if (i < 0) return [];                 // фото из папки images сайта не трогаем
        const p = decodeURIComponent(url.slice(i + mark.length));
        return [...new Set([p, smallUrl(p)])];
    };
    async function dropFiles(urls) {
        const paths = urls.flatMap(pathsOf);
        if (paths.length) { const { error } = await db.storage.from(BUCKET).remove(paths); if (error) console.warn(error); }
    }

    async function addFiles(files) {
        for (const f of files) {
            try {
                const blobs = await shrink(f);
                edit.photos.push({ blobs, preview: URL.createObjectURL(blobs.s) });
                edit.dirty = true;
            } catch (e) { toast(explain(e)); }
        }
        drawPhotos();
    }

    async function busy(form, job) {
        const err = $('.err', form), buttons = $$('button', form);
        if (err) err.textContent = '';
        buttons.forEach(b => { b.disabled = true; });
        try { await job(); } catch (e) { if (err) err.textContent = explain(e); else toast(explain(e)); }
        buttons.forEach(b => { b.disabled = false; });
    }

    async function saveEdit(form) {
        const f = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
        const err = $('.err', form);
        const fail = (name, msg) => { err.textContent = msg; form.elements[name].focus(); };
        const tr = key => Object.fromEntries(LANGS.map(([l]) => [l, f[`${key}_${l}`]]).filter(([, v]) => v));
        const num = s => s ? +s.replace(',', '.') : null;
        const isItem = edit.type === 'item', key = isItem ? 'name' : 'title', table = isItem ? 'items' : 'styles';
        if (!f[key + '_ru']) return fail(key + '_ru', 'Впишите название по-русски');
        const list = isItem ? items : styles;
        const row = { [key]: tr(key), description: tr('description'), hidden: !f.visible };
        if (isItem) {
            const a = num(f.price_min), b = num(f.price_max);
            if (!(a > 0)) return fail('price_min', 'Впишите цену числом, например 25');
            if (f.price_max && !(b >= a)) return fail('price_max', 'Цена «До» должна быть больше первой');
            Object.assign(row, {
                style_id: +f.style_id, price_min: a, price_max: b > a ? b : null, size_kind: f.size_kind,
                sizes: $$('[name=sz]:checked', form).map(i => i.value), in_stock: !!f.in_stock, on_rail: !!f.on_rail
            });
        } else {
            row.price = f.price;
            if (!edit.photos.length) { err.textContent = 'Добавьте фото стиля: оно видно на главном экране'; return; }
        }
        await busy(form, async () => {
            const uploaded = [];
            try {
                const urls = [];
                for (const p of edit.photos) {
                    if (p.url) { urls.push(p.url); continue; }
                    const id = newId();
                    for (const s of ['s', 'l']) {
                        must(await db.storage.from(BUCKET).upload(`${id}-${s}.jpg`, p.blobs[s], { contentType: 'image/jpeg', cacheControl: '31536000' }));
                    }
                    const url = db.storage.from(BUCKET).getPublicUrl(`${id}-l.jpg`).data.publicUrl;
                    uploaded.push(url); urls.push(url);
                }
                if (isItem) {
                    row.colors = [];
                    for (const c of edit.colors) {
                        let cut = c.cut;
                        if (c.blob) {
                            const path = `${newId()}-c.${c.blob.type === 'image/webp' ? 'webp' : 'png'}`;
                            must(await db.storage.from(BUCKET).upload(path, c.blob, { contentType: c.blob.type, cacheControl: '31536000' }));
                            cut = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
                            uploaded.push(cut);
                        }
                        row.colors.push({ id: c.id, name: c.name, hex: c.hex, cut, hung: !!c.hung });
                    }
                }
                if (isItem) row.images = urls;
                else if (!edit.row || urls[0] !== edit.row.image) Object.assign(row, { image: urls[0], photo: null, focus: '50% 30%' });
                const moved = isItem && edit.row && edit.row.style_id !== row.style_id;
                if (!edit.row || moved) row.sort = Math.max(0, ...list.filter(r => !isItem || r.style_id === row.style_id).map(r => r.sort)) + 1;
                if (edit.row) must(await db.from(table).update(row).eq('id', edit.row.id).select().single());
                else must(await db.from(table).insert(isItem ? { id: newId(), ...row } : row).select().single());
            } catch (e) { await dropFiles(uploaded); throw e; }
            await dropFiles(edit.removed);
            shut();
            toast(isItem && row.colors.length && row.on_rail && row.in_stock && !row.hidden ? 'Готово, вещь уже на витрине сайта' : 'Сохранено. В магазине изменения уже видны');
            await reload(); render();
        });
    }

    async function removeRow(form) {
        await busy(form, async () => {
            const isItem = edit.type === 'item', r = edit.row;
            must(await db.from(isItem ? 'items' : 'styles').delete().eq('id', r.id).select().single());
            await dropFiles(isItem ? [...r.images, ...r.colors.map(c => c.cut).filter(Boolean)] : [r.image]);
            shut(); toast('Удалено'); await reload(); render();
        });
    }

    async function move(type, id, d) {
        const isItem = type === 'item';
        const me = (isItem ? items : styles).find(r => String(r.id) === id);
        const list = isItem ? items.filter(i => i.style_id === me.style_id) : [...styles];
        const n = list.indexOf(me);
        list.splice(n, 1); list.splice(n + d, 0, me);
        try {
            const changed = list.map((r, i) => [r, i + 1]).filter(([r, s]) => r.sort !== s);
            (await Promise.all(changed.map(([r, s]) => db.from(isItem ? 'items' : 'styles').update({ sort: s }).eq('id', r.id).select().single()))).forEach(must);
        } catch (e) { toast(explain(e)); }
        await reload(); render();
        const again = $(`[data-move][data-id="${CSS.escape(id)}"][data-d="${d}"]`);
        if (again && !again.disabled) again.focus();
    }

    function shut() {
        if (edit) [...edit.photos, ...edit.colors].forEach(p => p.preview && URL.revokeObjectURL(p.preview));
        edit = null; document.body.append(toastEl); dlg.close(); dlg.innerHTML = '';
    }
    // подтверждение прямо в панели, без системных окон
    function ask(text, yes, act) {
        const foot = $('.p-foot', dlg);
        if ($('.ask', foot)) return;
        $('.buy', foot).hidden = true;
        foot.insertAdjacentHTML('beforeend', `<div class="ask"><p style="margin-bottom:.6rem"><b>${text}</b></p><div class="buy"><button type="button" class="btn danger" data-act="${act}">${yes}</button><button type="button" class="btn ghost" data-act="cancel">Отмена</button></div></div>`);
        $('.ask .btn.ghost', foot).focus();
    }
    const tryClose = () => $('#brush') ? $('#brush [data-no]').click() : edit && edit.dirty ? ask('Изменения не сохранены.', 'Закрыть без сохранения', 'shut') : shut();

    // ---------- события ----------
    document.addEventListener('click', async e => {
        const hit = s => e.target.closest(s);
        let el;
        if ((el = hit('[data-tab]'))) { tab = el.dataset.tab; return render(); }
        if (hit('.pickfile, .wide-drop')) Cutout.load().catch(() => {});       // пока выбирают фото, программа уже загружается
        if ((el = hit('[data-shelf]'))) return shelf(el.dataset.shelf, !!el.dataset.on);
        if ((el = hit('[data-new]'))) return open(el.dataset.new);
        if ((el = hit('[data-edit]'))) return open(el.dataset.edit, el.dataset.id);
        if ((el = hit('[data-move]'))) return move(el.dataset.move, el.dataset.id, +el.dataset.d);
        if ((el = hit('[data-first]'))) { edit.photos.unshift(...edit.photos.splice(+el.dataset.first, 1)); edit.dirty = true; return drawPhotos(); }
        if ((el = hit('[data-drop]'))) {
            const [p] = edit.photos.splice(+el.dataset.drop, 1);
            if (p.url) edit.removed.push(p.url); else URL.revokeObjectURL(p.preview);
            edit.dirty = true; return drawPhotos();
        }
        if ((el = hit('[data-brush]'))) return brush(+el.dataset.brush);
        if ((el = hit('[data-cdrop]'))) {
            const [c] = edit.colors.splice(+el.dataset.cdrop, 1);
            if (c.cut) edit.removed.push(c.cut); else URL.revokeObjectURL(c.preview);
            edit.dirty = true; return drawColors();
        }
        if (hit('#logout')) { await db.auth.signOut(); return loginView(''); }
        if (!(el = hit('[data-act]'))) return;
        switch (el.dataset.act) {
            case 'close': return tryClose();
            case 'shut': return shut();
            case 'cancel': $('.ask', dlg).remove(); $('.p-foot > .buy', dlg).hidden = false; return;
            case 'ask': return ask('Удалить навсегда? Вернуть будет нельзя.', 'Удалить', 'remove');
            case 'remove': return removeRow($('#editForm'));
            case 'ownSize': {
                const inp = $('[name=own_size]'), v = inp.value.trim();
                if (v) { edit.sizes.add(v); edit.dirty = true; inp.value = ''; drawSizes(); }
                return inp.focus();
            }
        }
    });
    document.addEventListener('submit', async e => {
        e.preventDefault();
        const form = e.target;
        if (form.id === 'login') {
            return busy(form, async () => { must(await db.auth.signInWithPassword({ email: form.email.value.trim(), password: form.password.value })); await start(); });
        }
        if (form.id === 'set') return saveSettings(form);
        if (form.id === 'editForm') { if (edit.cutting) toast('Подождите, фон ещё убирается'); else if (!$('.ask', form)) saveEdit(form); return; }
        if (form.id === 'pass') return busy(form, async () => { must(await db.auth.updateUser({ password: form.password.value })); form.reset(); toast('Пароль изменён'); });
    });
    document.addEventListener('change', e => {
        const el = e.target;
        if (el.id === 'file') return addFiles([...el.files]);
        if (el.id === 'quickFile' || el.dataset.photoFor) { const f = el.files[0]; el.value = ''; if (f) { open('item', el.dataset.photoFor); if (edit) addColor(f); } return; }
        if (!edit) return;
        if (el.id === 'cutFile') return addColor(el.files[0]);
        edit.dirty = true;
        if (el.dataset.cname) { const k = COLORS[+el.value]; Object.assign(edit.colors[+el.dataset.cname], { name: { ru: k[0], uz: k[1], en: k[2] }, hex: k[3] }); drawColors(); }
        if (el.dataset.chex) edit.colors[+el.dataset.chex].hex = el.value;
        if (el.name === 'sz') edit.sizes[el.checked ? 'add' : 'delete'](el.value);
        if (el.name === 'size_kind') {                 // при смене типа убираем размеры прежнего типа
            Object.values(SIZES).flat().forEach(s => edit.sizes.delete(s));
            drawSizes();
        }
    });
    document.addEventListener('input', e => {
        if (e.target.id === 'aq') { query = e.target.value; return itemList(); }
        if (edit) edit.dirty = true;
    });
    dlg.addEventListener('cancel', e => { e.preventDefault(); tryClose(); });

    start();
})();
