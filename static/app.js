let D = null;
let role = 'pvz';
let page = 'econ';
let last = null;
const SIM = {
  scen: 'city', n: null, days: null, qty: null, stockA: 1, pvzB: 1, cap: 1, ret: 'stay'
};
const SD = { d: 30 };
const EV = new Set();
let toast = '';
const NAV = { pvz: [['econ', '₽', 'Экономика ПВЗ'], ['flow', '⟳', 'Сквозной процесс'], ['cap', '▤', 'Ёмкость и нагрузка'], ['sim', '⇄', 'Приёмка → выдача'], ['ord', '▣', 'Заказы и начисления'], ['rules', '⚑', 'Стимулы и штрафы']],
  seller: [['econ', '₽', 'Прибыль по заказу'], ['flow', '⟳', 'Сквозной процесс'], ['store', '◷', 'Хранение и неликвид'], ['sim', '⇄', 'Расчёт заказа'], ['sku', '▤', 'Товары и заказы']] };
const fmt = n => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Number(n || 0));
const money = n => fmt(n) + ' ₽';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const cl = n => n < 0 ? 'neg' : 'pos';
const A1 = a => {
  const m = a.match(/([A-Z]+)(\d+)/);
  return [+m[2] - 1, m[1].charCodeAt(0) - 65];
};
const S = (sh, a) => {
  const [r, c] = A1(a);
  return ((D.sheets[sh] || [])[r] || [])[c] ?? null;
};
const N = (sh, a) => Number(S(sh, a)) || 0;
const P = a => N('Параметры', a);
const SE = a => N('Продавец_экономика', a);
const PE = a => N('ПВЗ_экономика', a);
const OZ = a => N('Один заказ', a);
const cell = v => typeof v === 'number' ? fmt(v) : esc(v);
const pill = (t, k = '') => `<span class="pill ${k}">${esc(t)}</span>`;
const card = (t, b, c = '') => `<section class="card ${c}"><h3>${t}</h3>${b}</section>`;
const kpi = (l, v, n, k = '') => `<section class="card"><div class="kpirow"><span class="metriclabel">${l}</span>${k ? pill(k === 'ok' ? 'В норме' : k === 'warn' ? 'Внимание' : 'Проверить', k) : ''}</div><div class="metric">${v}</div><div class="metriclabel">${n}</div></section>`;
const head = (t, s) => `<div class="pagehead"><div><h1>${t}</h1><div class="sub">${s}</div></div></div>`;
const note = (t, k = '') => t ? `<div class="notice ${k}">${esc(t)}</div>` : '';

function tb(h, rows) {
  return `<div class="tablewrap"><table><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(r => `<tr${r.hl ? ' class="hl"' : ''}>${r.map(x => `<td>${x ?? '—'}</td>`).join('')}</tr>`).join('') : '<tr><td colspan="9" class="empty">Нет данных</td></tr>'}</tbody></table></div>`;
}

function rng(sh, r1, r2, cols) {
  const o = [];
  for (let r = r1; r <= r2; r++) {
    const row = [...cols].map(c => S(sh, c + r));
    if (row.some(v => v != null))
      o.push(row.map(cell));
  }
  return o;
}

function raw(sh, r1 = 3) {
  const rows = (D.sheets[sh] || []).slice(r1 - 1).filter(r => r.some(v => v != null));
  const w = Math.max(...rows.map(r => r.length), 1);
  return tb(Array.from({ length: w }, (_, i) => String.fromCharCode(65 + i)), rows.map(r => Array.from({ length: w }, (_, i) => cell(r[i]))));
}
const title = sh => S(sh, 'A1') || sh;

function sellerProfit(q, stor, ret, rm = 0) {
  const g = SE('B4') * q;
  if (ret)
    return -(SE('B9') + SE('B10')) - stor - rm;
  return g - SE('B6') * q - g * SE('B7') - g * SE('B8') - SE('B9') - SE('B10') - stor - rm;
}

function sellerStore(q, d) {
  const r = P('B28');
  const f = P('B29');
  const T = P('B37');
  const m = P('B38');
  const st = q * (Math.max(0, Math.min(d, T) - f) * r + Math.max(0, d - T) * r * m);
  const rm = d > P('B39') ? q * SE('B15') : 0;
  return { st, rm };
}

function calc(i) {
  const q = i.qty ?? P('B6');
  const n = i.n ?? P('B16');
  const d = i.scen === 'long' ? (i.days ?? 30) : (i.days ?? P('B36'));
  const why = [];
  if (i.scen === 'hub')
    why.push('межгород: покупатель в другом городе');
  if (i.scen === 'fail')
    why.push('сбой ПВЗ Б — fallback через хаб');
  if (i.scen !== 'hub' && i.scen !== 'fail') {
    if (!i.stockA)
      why.push('товара нет на ПВЗ А');
    if (!i.pvzB)
      why.push('ПВЗ Б недоступен');
    if (!i.cap)
      why.push('нет свободной ёмкости');
    if (n < P('B17'))
      why.push(`в рейсе ${n} < минимума ${P('B17')}`);
  }
  const route = why.length ? 'hub' : 'mesh';
  const ret = i.scen === 'return';
  const out = P('B27');
  const { st, rm } = route === 'mesh' ? sellerStore(q, d) : { st: 0, rm: 0 };
  const mpd = Math.min(d, P('B29'));
  let mp = route === 'mesh' ? OZ('C8') / n + out + q * (P('B25') + P('B26')) + q * P('B28') * mpd : P('B20') + out;
  if (i.scen === 'fail')
    mp = N('Сценарии_и_риски', 'E10');
  const hubBase = P('B20') + out;
  let rc = 0;
  let hubRc = 0;
  if (ret) {
    hubRc = N('Возвраты', 'B5');
    rc = route === 'hub' ? hubRc : N('Возвраты', { stay: 'B6', ride: 'B7', van: 'B8' }[i.ret]);
  }
  const pa = route === 'mesh' ? q * (P('B25') - P('B31') + P('B26') - P('B32')) + q * P('B28') * mpd + st - q * d * P('B34') : 0;
  const pb = out - P('B33');
  const steps = route === 'mesh' ? [['Приёмка на ПВЗ А', q, 0, q], ['Резерв под заказ', q, q, 0], ['Сборка (до 17:00)', q, q, 0], ['Рейс ПВЗ А → ПВЗ Б', 0, 0, 0], ['Выдача на ПВЗ Б', 0, 0, 0]] : [['Отгрузка продавцом в хаб', 0, 0, 0], ['Магистраль', 0, 0, 0], ['Последняя миля хаб → ПВЗ Б', 0, 0, 0], ['Выдача на ПВЗ Б', 0, 0, 0]];
  if (ret)
    steps.push(i.ret === 'stay' && route === 'mesh' ? ['Возврат принят на ПВЗ Б → локальный сток', q, 0, q] : ['Возврат принят, обратная логистика', 0, 0, 0]);
  return {
    q, n, d, route, why, mp: mp + rc, mpBase: mp, hub: hubBase + hubRc, rc, pa, pb, st, rm, sp: sellerProfit(q, st, ret, rm), steps, ret, sla: route === 'mesh' ? P('B23') : P('B22'), price: P('B8')
  };
}

function simPage() {
  const c = calc(SIM);
  const sc = Object.entries({
    city: 'Заказ в пределах города', hub: 'Заказ через хаб и магистраль', return: 'Возврат', fail: 'Ошибка логистики (ПВЗ Б закрыт)', long: 'Долгое хранение'
  }).map(([k, v]) => `<option value="${k}" ${SIM.scen === k ? 'selected' : ''}>${v}</option>`).join('');
  const chk = (k, l) => `<label class="field"><span style="font-size:11px;color:var(--muted);font-weight:700">${l}</span><select onchange="SIM.${k}=+this.value;render()"><option value="1" ${SIM[k] ? 'selected' : ''}>да</option><option value="0" ${SIM[k] ? '' : 'selected'}>нет</option></select></label>`;
  const inp = (k, l, v) => `<div class="field"><label>${l}</label><input type="number" min="1" value="${v}" onchange="SIM.${k}=+this.value||null;render()"></div>`;
  return head('Расчёт заказа: от приёмки до выдачи', 'Выберите ситуацию и посмотрите маршрут, сроки и начисления') +
    card('Параметры заказа', `<div class="formrow"><div class="field"><label>Кейс</label><select onchange="SIM.scen=this.value;SIM.days=null;render()">${sc}</select></div>${inp('qty', 'Штук', c.q)}${inp('n', 'Заказов в рейсе', c.n)}${inp('days', 'Дней хранения', c.d)}${chk('stockA', 'Товар на ПВЗ А')}${chk('pvzB', 'ПВЗ Б доступен')}${chk('cap', 'Есть место')}<div class="field"><label>Возврат</label><select onchange="SIM.ret=this.value;render()"><option value="stay" ${SIM.ret === 'stay' ? 'selected' : ''}>остаётся на ПВЗ Б</option><option value="ride" ${SIM.ret === 'ride' ? 'selected' : ''}>попутным рейсом</option><option value="van" ${SIM.ret === 'van' ? 'selected' : ''}>отдельная машина</option></select></div></div>`) +
    `<div class="grid kpis" style="margin-top:15px">${kpi('Маршрут', c.route === 'mesh' ? 'Mesh' : 'Хаб', c.why.length ? c.why.join('; ') : 'все условия Mesh выполнены', c.route === 'mesh' ? 'ok' : 'warn')}${kpi('Покупатель', money(c.price), `срок до ${c.sla} ч (цена не меняется)`)}${kpi('ПВЗ А (склад)', `<span class="${cl(c.pa)}">${money(c.pa)}</span>`, 'начисление за заказ')}${kpi('Продавец', `<span class="${cl(c.sp)}">${money(c.sp)}</span>`, 'прибыль по заказу')}</div>` +
    `<div class="grid two">${card('Начисления участникам', tb(['Участник', '₽', 'За что'], [['ПВЗ А (склад)', `<b class="${cl(c.pa)}">${money(c.pa)}</b>`, 'приёмка + сборка + хранение − себестоимость'], ['ПВЗ Б (выдача)', `<b>${money(c.pb)}</b>`, 'тариф выдачи − себестоимость'], ['Продавец: хранение', money(-c.st), `платные дни сверх ${P('B29')}${c.rm ? '; вывоз неликвида ' + money(c.rm) : ''}`], ['Продавец: прибыль по заказу', `<b class="${cl(c.sp)}">${money(c.sp)}</b>${c.ret ? ' <small>(возврат: допущение — продажа аннулируется)</small>' : ''}`, 'до налогов и рекламы']]))}
 ${card('Статусы и остаток ПВЗ А', tb(['Шаг', 'Физ.', 'Резерв', 'Доступно'], c.steps.map(s => [s[0], s[1], s[2], s[3]])) + `<div class="actions" style="margin-top:12px"><button class="ghost" onclick="dup()">Повторить событие «Приёмка»</button></div>${note(toast, 'success')}`)}</div>` +
    note(c.route === 'mesh' ? 'Заказ едет по Mesh: со склада ПВЗ А сразу на ПВЗ Б.' : 'Заказ ушёл по запасному маршруту через хаб — Mesh не выбран.', 'warn');
}

function dup() {
  const id = 'evt-priemka-' + JSON.stringify(SIM);
  if (EV.has(id))
    toast = 'Дубль события отклонён по event_id: остаток и начисления не изменены.';
  else {
    EV.add(id);
    toast = 'Событие записано. Повторная отправка будет отклонена (идемпотентность).';
  }
  render();
}
const orders = () => D.orders || [];
const sum = (a, f) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);
const PAGES = {
  pvz: {
    econ: () => head('Экономика ПВЗ', 'Выручка, переменные затраты и маржа пункта выдачи') + `<div class="grid kpis">${kpi('Маржа ПВЗ А на заказ', money(PE('B17')), 'до постоянных расходов', PE('B17') >= 25 ? 'ok' : 'warn')}${kpi('Маржа выдачи ПВЗ Б', money(PE('B15')), 'на заказ')}${kpi('Прибыль ПВЗ А в месяц', money(PE('B30')), 'сценарий для M-точки', PE('B30') > 0 ? 'ok' : 'bad')}${kpi('Постоянные расходы', money(PE('B26')), 'на Mesh в месяц')}</div>` + card('Тарифы и себестоимость', tb(['Показатель', 'Значение', 'Ед.', 'Комментарий'], rng('ПВЗ_экономика', 4, 17, 'ABCD'))) + card('Месячная экономика', tb(['Показатель', 'Значение', 'Ед.', 'Комментарий'], rng('ПВЗ_экономика', 22, 30, 'ABCD'))) + note(S('ПВЗ_экономика', 'B33')),
    cap: () => head('Ёмкость и нагрузка', 'Какой ПВЗ может быть складом') + card('ПВЗ S / M ', tb(['Размер', 'Лимит, шт', 'Дней на полке', 'Продаётся/день', 'Заказов/день', 'Минут сборки/день', 'Маржа/мес, ₽', 'Склад?'], rng('Ёмкость', 5, 7, 'ABCDEFGH'))) + note(S('Ёмкость', 'A9')) + note(S('Ёмкость', 'A10')) + note('Сборка до 17:00, вечер 18–21 — только выдача (правило из «Методика_и_данные»).', 'warn'),
    sim: simPage,
    ord: () => {
      const codes = [...new Set(orders().map(x => x.delivery_pvz))].sort();
      const f = window.PF || '';
      const o = orders().filter(x => !f || x.delivery_pvz === f);
      const by = codes.map(c => {
        const a = orders().filter(x => x.delivery_pvz === c);
        return [c, a.length, money(sum(a, x => x.pvz_margin)), money(sum(a, x => x.seller_storage)), a.filter(x => x.returned).length];
      });
      return head('Заказы и начисления ПВЗ', 'Заказы, маржа и хранение по пунктам выдачи') + `<div class="grid kpis">${kpi('Заказов', fmt(o.length), f ? 'ПВЗ ' + f : 'все ПВЗ')}${kpi('Маржа ПВЗ-склада', money(sum(o, x => x.pvz_margin)), 'сумма по заказам')}${kpi('Хранение платит продавец', money(sum(o, x => x.seller_storage)), 'начислено ПВЗ')}${kpi('Возвратов', fmt(o.filter(x => x.returned).length), 'в выборке')}</div>` + card('По пунктам выдачи', tb(['ПВЗ', 'Заказов', 'Маржа склада', 'Хранение продавцов', 'Возвраты'], by)) + `<div class="toolbar" style="margin-top:15px"><div class="field"><label>Фильтр ПВЗ</label><select onchange="PF=this.value;render()"><option value="">Все</option>${codes.map(c => `<option ${c === f ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div></div>` + card('Заказы', tb(['№', 'День', 'Товар', 'ПВЗ', 'Штук', 'Склад', 'Маршрут', 'Маржа ПВЗ', 'Хранение прод.'], o.slice(0, 150).map(x => [x.id, x.day, esc(x.sku), esc(x.delivery_pvz), x.qty, esc(x.storage), esc(x.route), money(x.pvz_margin), money(x.seller_storage)])));
    },
    rules: () => head('Стимулы и штрафы', 'Правила работы ПВЗ со стоком') + card('Что получает и чем рискует ПВЗ', tb(['Правило', 'Значение'], [['Доход за приёмку / сборку', `${money(P('B25'))} / ${money(P('B26'))} за шт`], ['Выдача', money(P('B27')) + ' за заказ'], ['Хранение', `${money(P('B28'))} за шт/день; первые ${P('B29')} дн. платит МП, дальше продавец`], ['Повышенный тариф', `с ${P('B37')}-го дня ×${P('B38')}`], ['Вывоз неликвида за счёт продавца', `после ${P('B39')} дней`], ['Штраф ПВЗ за срыв окна', money(P('B47')) + ' (полчаса простоя курьера)'], ['Отказ в приёмке', 'при нехватке ёмкости — заказ уходит через хаб']])) + card('Нештатные ситуации', tb(['Событие', 'Триггер', 'Действие', 'Финансы', 'Остаток', 'SLA'], rng('Сценарии_и_риски', 25, 30, 'ABCDEF')))
  },
  seller: {
    econ: () => {
      const g = SE('B18');
      return head('Прибыль продавца по заказу', 'Выручка, расходы и остаток продавца на один заказ') + `<div class="grid kpis">${kpi('GMV заказа', money(g), SE('B5') + ' шт × ' + money(SE('B4')))}${kpi('Остаток продавца', money(SE('B25')), 'до налогов, рекламы и возвратов', SE('B25') > 0 ? 'ok' : 'bad')}${kpi('Маржа', fmt(g ? SE('B25') / g * 100 : 0) + '%', 'от GMV')}${kpi('Хранение', money(SE('B23')), SE('B11') + ' платный день')}</div>` + card('Расчёт на заказ', tb(['Статья', '₽', 'Как считается'], rng('Продавец_экономика', 18, 25, 'ABD').map((r, i) => {
        if (i === 7)
          r.hl = 1;
        return r;
      }))) + card('Допущения и тарифы', tb(['Параметр', 'Значение', 'Ед.', 'Комментарий'], rng('Продавец_экономика', 4, 15, 'ABCD'))) + note(S('Продавец_экономика', 'B28'), 'warn');
    },
    store: () => {
      const q = P('B6');
      const r = sellerStore(q, SD.d);
      return head('Хранение и неликвид', 'Бесплатный период, прогрессивный тариф и вывоз') + card('Калькулятор', `<div class="formrow"><div class="field"><label>Дней на ПВЗ</label><input type="number" min="1" value="${SD.d}" onchange="SD.d=+this.value||1;render()"></div></div><div class="grid kpis" style="margin-top:12px">${kpi('Хранение', money(r.st), `${q} шт`)}${kpi('Вывоз неликвида', money(r.rm), SD.d > P('B39') ? 'товар исключён из остатка' : 'не требуется', SD.d > P('B39') ? 'bad' : 'ok')}${kpi('Итого продавцу', money(r.st + r.rm), 'за срок хранения')}</div>`) + card('Лестница тарифа', tb(['Период', 'Кто платит', 'Тариф'], [[`1–${P('B29')} дн.`, 'Маркетплейс', money(P('B28')) + '/шт/день'], [`${P('B29') + 1}–${P('B37')} дн.`, 'Продавец', money(P('B28')) + '/шт/день'], [`${P('B37') + 1}–${P('B39')} дн.`, 'Продавец', money(P('B28') * P('B38')) + '/шт/день'], [`> ${P('B39')} дн.`, 'Продавец', 'вывоз ' + money(SE('B15')) + '/шт']])) + card('Сценарии хранения', tb(['Сценарий', 'Дней', 'Доп. хранение продавца', 'Интерпретация'], rng('Сценарии_и_риски', 4, 11, 'ADHI').map((r, i) => [r[0], S('Сценарии_и_риски', 'D' + (4 + i)), r[2], r[3]])));
    },
    sim: simPage,
    sku: () => {
      const o = orders();
      const sk = [...new Set(o.map(x => x.sku))].sort();
      const by = sk.map(s => {
        const a = o.filter(x => x.sku === s);
        const p = D.products.find(x => x.sku === s) || {};
        return [esc(s), esc(p.name), a.length, sum(a, x => x.qty), a.filter(x => x.returned).length, money(sum(a, x => x.seller_storage)), money(sum(a, x => sellerProfit(x.qty, x.seller_storage, x.returned)))];
      });
      return head('Товары и заказы', 'Каталог и прибыль продавца по каждому товару') + card('Прибыль по товарам', tb(['SKU', 'Товар', 'Заказов', 'Штук', 'Возвратов', 'Хранение', 'Прибыль*'], by)) + card('Каталог', tb(['SKU', 'Наименование', 'Группа', 'Где хранится', 'Дней на полке', 'Заказов/день'], D.products.map(x => [esc(x.sku), esc(x.name), esc(x.group), esc(x.storage), fmt(x.shelf_days), fmt(x.orders_per_day)]))) + note('*Прибыль считается по одним и тем же цене и себестоимости для всех товаров — это допущение.', 'warn');
    }
  }
};
let FL = null;
let FM = '';
let LAST = null;
async function fl() {
  try {
    const [a, b] = await Promise.all([fetch('/api/state').then(r => r.json()), fetch('/api/analytics').then(r => r.json())]);
    FL = { s: a, a: b };
    if (page === 'flow')
      render();
  }
  catch (e) {
    FM = 'Ошибка связи: ' + e.message;
  }
}
async function act(path, body, dup) {
  const req = dup && LAST ? LAST : { path, body: { ...body, event_id: 'ui-' + Date.now() + Math.random().toString(36).slice(2, 6) } };
  LAST = req;
  const r = await fetch(req.path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req.body) });
  const j = await r.json();
  FM = r.ok ? (j.duplicate ? 'Дубль события отклонён по event_id: остатки и начисления не изменены.' : (j.message || 'Готово')) : 'Ошибка: ' + (j.detail || r.status);
  await fl();
}
const V = id => document.getElementById(id).value;
const sendRec = () => act('/api/receive', {
  pvz: V('rp'), size: V('rz'), sku: V('rs'), qty: +V('rq')
});
const sendOrd = () => act('/api/orders', {
  pvz_a: V('oa'), pvz_b: V('ob'), sku: V('os'), qty: +V('oq'), n: +V('on') || null, pvz_b_ok: V('ok') === '1', other_city: V('oc') === '1'
});
const O = (id, a, b = {}) => act('/api/orders/' + id + '/' + a, b);

function flowPage() {
  if (!FL) {
    fl();
    return head('Сквозной процесс', 'Загрузка…');
  }
  const s = FL.s;
  const a = FL.a;
  const sk = D.products.map(p => p.sku);
  const pv = ['А', 'Б', 'В'];
  const R = role;
  const op = (arr, sel) => arr.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const fld = (l, id, inner) => `<div class="field"><label>${l}</label>${inner}</div>`;
  const sel = (id, arr, d) => `<select id="${id}">${op(arr, d)}</select>`;
  const num = (id, v) => `<input id="${id}" type="number" min="1" value="${v}">`;
  const yn = (id, d) => `<select id="${id}"><option value="1" ${d ? 'selected' : ''}>да</option><option value="0" ${d ? '' : 'selected'}>нет</option></select>`;
  const btn = o => {
    const b = (t, a, x = '', c = '') => `<button class="${c || 'secondary'}" onclick="O('${o.id}','${a}',${x || '{}'})">${t}</button> `;
    return o.status === 'CREATED' ? (o.route === 'mesh' ? b('Собрать', 'assemble') : b('В хаб', 'dispatch')) : o.status === 'ASSEMBLED' ? b('Отправить рейс', 'dispatch') + b('Сбой ПВЗ Б', 'dispatch', '{fail:true}', 'danger') : o.status === 'IN_TRANSIT' ? b('Выдать', 'deliver') : o.status === 'DELIVERED' ? b('Возврат: остаётся', 'return', "{mode:'stay'}", 'ghost') + b('попутно', 'return', "{mode:'ride'}", 'ghost') + b('машина', 'return', "{mode:'van'}", 'ghost') : '';
  };
  const led = s.ledger.filter(e => R === 'pvz' ? e.party.startsWith('pvz') : R === 'seller' ? e.party.startsWith('seller') : true).slice(-40).reverse();
  const an = R === 'pvz' ? card('Аналитика ПВЗ: стоимость и прибыль', tb(['ПВЗ', 'Выручка', 'Затраты', 'Прибыль'], a.pvz.map(x => [x.pvz, money(x.rev), money(x.cost), `<b class="${cl(x.profit)}">${money(x.profit)}</b>`]))) : card('Аналитика продавца: стоимость и прибыль', tb(['Продавец', 'Заказов', 'GMV', 'Расходы', 'Прибыль'], a.seller.map(x => [x.seller, x.orders, money(x.gmv), money(x.cost), `<b class="${cl(x.profit)}">${money(x.profit)}</b>`])) + tb(['Заказ', 'Прибыль по заказу'], a.seller_orders.map(x => [x.order, `<span class="${cl(x.profit)}">${money(x.profit)}</span>`])));
  return head('Сквозной процесс: приёмка → хранение → заказ → выдача', 'Принимайте товар, создавайте заказы и ведите их до выдачи — начисления считаются автоматически') +
    `<div class="toolbar"><button onclick="act('/api/time/advance',{days:1})">+1 день</button><button onclick="act('/api/time/advance',{days:30})">+30 дней</button><button class="secondary" onclick="act('/api/expire',{})">Вывезти неликвид</button><button class="ghost" onclick="act(0,0,1)">Повторить последнее событие</button><button class="danger" onclick="fetch('/api/reset',{method:'POST'}).then(()=>{FM='Состояние сброшено';fl()})">Сбросить</button><span class="pill neutral" style="align-self:center">День ${s.day}</span></div>` + note(FM, FM.startsWith('Ошибка') ? 'error' : 'success') +
    `<div class="grid two">${card('1. Приёмка на ПВЗ', `<div class="formrow">${fld('ПВЗ', '', sel('rp', pv, 'А'))}${fld('Размер', '', sel('rz', ['S', 'M', 'L'], 'M'))}${fld('Товар', '', sel('rs', sk))}${fld('Штук', '', num('rq', 10))}<button onclick="sendRec()">Принять</button></div>`)}
 ${card('2. Заказ и маршрутизация', `<div class="formrow">${fld('Склад (ПВЗ А)', '', sel('oa', pv, 'А'))}${fld('Выдача (ПВЗ Б)', '', sel('ob', pv, 'Б'))}${fld('Товар', '', sel('os', sk))}${fld('Штук', '', num('oq', 2))}${fld('В рейсе', '', num('on', 6))}${fld('ПВЗ Б доступен', '', yn('ok', 1))}${fld('Другой город', '', yn('oc', 0))}<button onclick="sendOrd()">Создать</button></div>`)}</div>` +
    `<div style="height:15px"></div>` + card('Заказы', tb(['№', 'Товар', 'Шт', 'ПВЗ А → Б', 'Маршрут', 'Статус', 'Причина', 'Действие'], s.orders.slice().reverse().map(o => [o.id, esc(o.sku), o.qty, `${o.pvz_a} → ${o.pvz_b}`, o.route === 'mesh' ? 'Mesh' : o.route === 'hub' ? 'Хаб' : 'Хаб (сбой)', pill(o.status, o.status === 'DELIVERED' ? 'ok' : o.status === 'RETURNED' ? 'warn' : ''), esc(o.why.join('; ')), btn(o)]))) +
    `<div class="grid two" style="margin-top:15px">${card('Остатки: физический / резерв / доступно', tb(['ПВЗ', 'Физ.', 'Резерв', 'Просрочено', 'Доступно', 'Лимит'], s.stock.map(x => [x.pvz, x.phys, x.res, x.expired, x.avail, x.limit])))}
 ${card('Партии и срок хранения', tb(['Партия', 'ПВЗ', 'Товар', 'Осталось', 'Дней', 'Тариф'], s.batches.filter(b => !b.removed).map(b => [b.id, b.pvz, esc(b.sku), b.left, b.age, b.tier])))}</div>` +
    `<div style="height:15px"></div>` + an +
    `<div style="margin-top:15px">${card('Проводки', tb(['Заказ', 'Участник', 'Статья', 'Доход', 'Расход'], led.map(e => [e.order, esc(e.party), esc(e.kind), money(e.rev), money(e.cost)])))}</div>`;
}
PAGES.pvz.flow = flowPage;
PAGES.seller.flow = flowPage;

function render() {
  if (!D)
    return;
  document.querySelectorAll('#seg button').forEach(b => b.classList.toggle('on', b.dataset.r === role));
  if (!PAGES[role][page])
    page = NAV[role][0][0];
  document.getElementById('nav').innerHTML = NAV[role].map(n => `<button class="nav ${n[0] === page ? 'active' : ''}" data-p="${n[0]}"><span class="ico">${n[1]}</span>${n[2]}</button>`).join('');
  document.querySelectorAll('#nav .nav').forEach(b => b.onclick = () => {
    page = b.dataset.p;
    render();
  });
  const warn = D.missing && D.missing.length ? note('Данные временно недоступны. Попробуйте обновить страницу позже.', 'error') : '';
  if (warn) {
    document.getElementById('app').innerHTML = head('Нет данных', 'Сайт не смог получить расчётные данные') + warn;
    return;
  }
  try {
    document.getElementById('app').innerHTML = PAGES[role][page]();
  }
  catch (e) {
    document.getElementById('app').innerHTML = note('Не удалось построить страницу: ' + e.message, 'error');
  }
}
async function refresh(force = false) {
  try {
    const r = await fetch('/api/data?ts=' + Date.now(), { cache: 'no-store' });
    if (!r.ok)
      throw new Error('HTTP ' + r.status);
    const p = await r.json();
    if (force || p.version !== last) {
      D = p;
      last = p.version;
      render();
    }
    document.getElementById('saveState').textContent = '';
  }
  catch (e) {
    document.getElementById('saveState').textContent = '● Нет связи с сервером';
  }
}
document.querySelectorAll('#seg button').forEach(b => b.onclick = () => {
  role = b.dataset.r;
  page = NAV[role][0][0];
  render();
});
refresh(true);
setInterval(() => refresh(false), 3000);