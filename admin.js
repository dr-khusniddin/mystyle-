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

    if (!cfg.url || !cfg.key) {
        app.innerHTML = '<div class="login"><h2>База ещё не подключена</h2><p>Впишите адрес проекта и публичный ключ Supabase в файл config.js.</p></div>';
        return;
    }
    const db = window.supabase.createClient(cfg.url, cfg.key);

    let styles = [], items = [], settings = {};
    let tab = 'items', query = '';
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
        const tabs = [['items', 'Вещи'], ['styles', 'Стили'], ['settings', 'Настройки']];
        app.innerHTML = `<div class="tabs" role="group" aria-label="Раздел">${tabs.map(([k, l]) => `<button data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</div><div id="view"></div>`;
        ({ items: itemsView, styles: stylesView, settings: settingsView })[tab]();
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
                const notes = [i.hidden && 'скрыта', !i.in_stock && 'нет в наличии', !i.images.length && 'нет фото', i.price_max && 'цена не точная'].filter(Boolean);
                return `<div class="a-row ${i.hidden || !i.in_stock ? 'off' : ''}"><span class="thumb">${img(i.images[0] && smallUrl(i.images[0]))}</span>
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
        edit = { type, row, photos: urls.map(url => ({ url })), removed: [], dirty: false, sizes: new Set(row && row.sizes) };
        const r = row || {};
        const val = (o, l) => (o && o[l]) || '';
        const names = (key, label, req) => LANGS.map(([l, n]) => field(`${key}_${l}`, `${label} ${n}`, val(r[key], l), 'maxlength="80" autocomplete="off"', l === 'ru' ? '' : req ? 'Если пусто, покажем русское.' : '')).join('');
        const common = `<div><b>Фото</b><div class="photos" id="photos"></div></div>`;
        const body = type === 'item' ? `${common}
            <label class="field"><span>Стиль</span><select name="style_id">${styles.map(s => `<option value="${s.id}" ${s.id === r.style_id ? 'selected' : ''}>${esc(s.title.ru)}</option>`).join('')}</select></label>
            ${names('name', 'Название', true)}
            <div class="two">${field('price_min', 'Цена, $', r.price_min, 'inputmode="decimal" autocomplete="off"')}${field('price_max', 'До, $', r.price_max, 'inputmode="decimal" autocomplete="off"')}</div>
            <p class="note">Для точной цены оставьте «До» пустым. Номер карты покупатель увидит, только когда у всех вещей в заказе точная цена.</p>
            <label class="field"><span>Тип размеров</span><select name="size_kind">${[['clothes', 'Одежда'], ['shoes', 'Обувь'], ['none', 'Без таблицы размеров']].map(([k, l]) => `<option value="${k}" ${k === (r.size_kind || 'clothes') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <fieldset class="sizes" id="sizes"></fieldset>
            <div class="two">${field('own_size', 'Другой размер', '', 'maxlength="12" autocomplete="off"')}<button type="button" class="btn ghost" data-act="ownSize">Добавить размер</button></div>
            ${LANGS.map(([l, n]) => `<label class="field"><span>Описание ${n}</span><textarea name="description_${l}" rows="2" maxlength="1000">${esc(val(r.description, l))}</textarea></label>`).join('')}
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
        drawPhotos(); if (type === 'item') drawSizes();
        if (!dlg.open) dlg.showModal();
        $('#panelTitle').focus();
    }

    function drawPhotos() {
        const many = edit.type === 'item';
        $('#photos').innerHTML = edit.photos.map((p, i) => `<figure><img src="${esc(p.preview || smallUrl(p.url))}" alt="Фото ${i + 1}">
            <figcaption>${i ? `<button type="button" class="link" data-first="${i}">Сделать главным</button>` : many ? '<b>Главное</b>' : '<span></span>'}<button type="button" class="link" data-drop="${i}">Убрать</button></figcaption></figure>`).join('')
            + (many || !edit.photos.length ? `<label class="drop">Добавить фото<input type="file" id="file" accept="image/*" ${many ? 'multiple' : ''}></label>` : '');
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
        return [p, smallUrl(p)];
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
                sizes: $$('[name=sz]:checked', form).map(i => i.value), in_stock: !!f.in_stock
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
                if (isItem) row.images = urls;
                else if (!edit.row || urls[0] !== edit.row.image) Object.assign(row, { image: urls[0], photo: null, focus: '50% 30%' });
                const moved = isItem && edit.row && edit.row.style_id !== row.style_id;
                if (!edit.row || moved) row.sort = Math.max(0, ...list.filter(r => !isItem || r.style_id === row.style_id).map(r => r.sort)) + 1;
                if (edit.row) must(await db.from(table).update(row).eq('id', edit.row.id).select().single());
                else must(await db.from(table).insert(isItem ? { id: newId(), ...row } : row).select().single());
            } catch (e) { await dropFiles(uploaded); throw e; }
            await dropFiles(edit.removed);
            shut();
            toast('Сохранено. В магазине изменения уже видны');
            await reload(); render();
        });
    }

    async function removeRow(form) {
        await busy(form, async () => {
            const isItem = edit.type === 'item', r = edit.row;
            must(await db.from(isItem ? 'items' : 'styles').delete().eq('id', r.id).select().single());
            await dropFiles(isItem ? r.images : [r.image]);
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
        if (edit) edit.photos.forEach(p => p.preview && URL.revokeObjectURL(p.preview));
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
    const tryClose = () => edit && edit.dirty ? ask('Изменения не сохранены.', 'Закрыть без сохранения', 'shut') : shut();

    // ---------- события ----------
    document.addEventListener('click', async e => {
        const hit = s => e.target.closest(s);
        let el;
        if ((el = hit('[data-tab]'))) { tab = el.dataset.tab; return render(); }
        if ((el = hit('[data-new]'))) return open(el.dataset.new);
        if ((el = hit('[data-edit]'))) return open(el.dataset.edit, el.dataset.id);
        if ((el = hit('[data-move]'))) return move(el.dataset.move, el.dataset.id, +el.dataset.d);
        if ((el = hit('[data-first]'))) { edit.photos.unshift(...edit.photos.splice(+el.dataset.first, 1)); edit.dirty = true; return drawPhotos(); }
        if ((el = hit('[data-drop]'))) {
            const [p] = edit.photos.splice(+el.dataset.drop, 1);
            if (p.url) edit.removed.push(p.url); else URL.revokeObjectURL(p.preview);
            edit.dirty = true; return drawPhotos();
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
        if (form.id === 'editForm') { if (!$('.ask', form)) saveEdit(form); return; }
        if (form.id === 'pass') return busy(form, async () => { must(await db.auth.updateUser({ password: form.password.value })); form.reset(); toast('Пароль изменён'); });
    });
    document.addEventListener('change', e => {
        const el = e.target;
        if (el.id === 'file') return addFiles([...el.files]);
        if (!edit) return;
        edit.dirty = true;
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
