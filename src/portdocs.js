// Port-entry documents of a sailing transaction for Chinese and Russian ports.
//
// The forms follow the IMO FAL forms and the national examples in docs/port-entry-examples:
//   China  – 国际航行船舶进口岸申请书 (MSA entry application), 总申报单, 货物申报单, 船用物品申报单, 船员物品申报单, 船员名单
//   Russia – ИМО ФАЛ формы 1–5 (Письмо ГТК РФ от 18.10.2001 № 01-06/41933)
// Output is Word (one .docx per form) or Excel (one .xlsx, a sheet per form).
// Labels are bilingual (Chinese + English, Russian + English). Data comes from the ship, the transaction, its crew
// (employee profiles), its goods (direction "in" = cargo) and the material stock on board.
const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const ExcelJS = require('exceljs');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  WidthType, AlignmentType, PageOrientation, ShadingType,
} = require('docx');
const db = require('./db');
const { HttpError } = require('./crud');
const specs = require('./specs');

const DOCS_DIR = path.join(__dirname, '..', 'docs', 'port-entry-examples');

// ---------------------------------------------------------------- labels: [Chinese, Russian, English]
const L = {
  arrival: ['抵港', 'Приход', 'Arrival'],
  departure: ['离港', 'Отход', 'Departure'],
  page: ['页数', 'Стр. №', 'Page No.'],
  ship: ['船名', 'Название судна', 'Name of ship'],
  shipType: ['船名及船舶种类', 'Название и описание судна', 'Name and type of ship'],
  imo: ['IMO编号', 'Номер ИМО', 'IMO number'],
  callSign: ['呼号', 'Позывной сигнал', 'Call sign'],
  voyage: ['航次', 'Номер рейса', 'Voyage number'],
  port: ['抵/离港口', 'Порт прихода / отхода', 'Port of arrival / departure'],
  portReport: ['申报港', 'Порт, в котором составлена декларация', 'Port where report is made'],
  date: ['抵/离日期', 'Дата прихода / отхода', 'Date of arrival / departure'],
  dateTime: ['抵/离日期及时间', 'Дата и время прихода / отхода', 'Date and time of arrival / departure'],
  flag: ['船旗国', 'Национальная принадлежность судна', 'Flag State of ship'],
  master: ['船长姓名', 'Фамилия капитана', 'Name of master'],
  lastNext: ['上一港/下一港', 'Порт отправления / порт назначения', 'Last port of call / next port of call'],
  lastPort: ['上一港', 'Порт отправления', 'Last port of call'],
  registry: ['国籍证书（船籍港，签发日期，编号）', 'Свидетельство о регистрации (порт, дата, номер)', 'Certificate of registry (port, date, number)'],
  agent: ['船舶代理名称和联系方式', 'Фамилия и адрес судового агента', "Name and contact details of ship's agent"],
  gt: ['总吨', 'Валовая вместимость', 'Gross tonnage'],
  nt: ['净吨', 'Чистая вместимость', 'Net tonnage'],
  berth: ['船舶在港位置（锚位或泊位）', 'Место стоянки судна в порту', 'Position of the ship in the port (berth or station)'],
  voyageInfo: ['航次摘要（先后挂靠港口，并在即将卸下留存货物的港名下划线标注）',
    'Краткие сведения о рейсе (предыдущие и последующие порты захода; подчеркнуть, где будет выгружен остающийся на борту груз)',
    'Brief particulars of voyage (previous and subsequent ports of call; underline where remaining cargo will be discharged)'],
  cargoInfo: ['货物简述', 'Краткое описание груза', 'Brief description of the cargo'],
  crewCount: ['船员人数（包括船长）', 'Количество членов экипажа (включая капитана)', 'Number of crew (incl. master)'],
  paxCount: ['旅客人数', 'Количество пассажиров', 'Number of passengers'],
  remarks: ['备注', 'Замечания', 'Remarks'],
  attached: ['所附单证（标明份数）', 'Прилагаемые документы (укажите количество экземпляров)', 'Attached documents (indicate number of copies)'],
  attCargo: ['货物申报单', 'Декларация о грузе', 'Cargo Declaration'],
  attStores: ['船用物品申报单', 'Декларация о судовых запасах', "Ship's Stores Declaration"],
  attCrew: ['船员名单', 'Судовая роль', 'Crew List'],
  attPax: ['旅客名单', 'Список пассажиров', 'Passenger List'],
  attWaste: ['船舶对废弃物和残余物接收设施的需求', 'Потребности судна в приёмных сооружениях для отходов и остатков',
    "The ship's requirements in terms of waste and residue reception facilities"],
  attEffects: ['船员物品申报单', 'Декларация о личных вещах экипажа', "Crew's Effects Declaration"],
  attHealth: ['航海健康申报书', 'Морская санитарная декларация', 'Maritime Declaration of Health'],
  sign: ['船长或其授权代理人签名及日期', 'Дата и подпись капитана, уполномоченного агента или лица командного состава',
    'Date and signature by master, authorized agent or officer'],
  signDate: ['日期', 'Дата', 'Date'],
  loadDisch: ['装货港/卸货港', 'Порт погрузки / порт выгрузки', 'Port of loading / port of discharge'],
  marks: ['标记和编号', 'Маркировка и номера', 'Marks and numbers'],
  packages: ['包装种类和数量；货名或HS编码（如有）', 'Число и род упаковок; описание груза или код ТН ВЭД',
    'Number and kind of packages; description of goods, or HS code if available'],
  gross: ['毛重', 'Вес брутто', 'Gross weight'],
  measure: ['尺寸', 'Размеры', 'Measurement'],
  persons: ['船上人数', 'Количество лиц на борту', 'Number of persons on board'],
  stay: ['停留期限', 'Продолжительность стоянки', 'Period of stay'],
  storage: ['存放地点', 'Место хранения', 'Place of storage'],
  onBoard: ['船上', 'На борту', 'On board'],
  article: ['物品名称', 'Наименование предметов', 'Name of article'],
  qty: ['数量', 'Количество', 'Quantity'],
  official: ['官方用', 'Для официального использования', 'For official use'],
  no: ['编号', '№', 'No.'],
  name: ['姓名', 'Фамилия, имя', 'Family name, given names'],
  rank: ['职务', 'Должность', 'Rank or rating'],
  effects: ['不能免税或受禁止或限制的物品（如酒、烟等）',
    'Вещи, не подлежащие освобождению от таможенных пошлин и налогов или подпадающие под запреты или ограничения (вина, спиртные напитки, сигареты, табак и т.п.)',
    'Effects ineligible for relief from customs duties and taxes or subject to prohibitions or restrictions (e.g. wines, spirits, cigarettes, tobacco)'],
  signature: ['签名', 'Подпись', 'Signature'],
  gender: ['性别', 'Пол', 'Gender'],
  nationality: ['国籍', 'Национальность', 'Nationality'],
  birth: ['出生日期及地点', 'Дата и место рождения', 'Date and place of birth'],
  idDoc: ['证件种类及号码', 'Вид и номер документа, удостоверяющего личность', 'Nature and number of identity document'],
  passport: ['护照', 'Паспорт', 'Passport'],
  seamanBook: ['海员证', 'Паспорт моряка', "Seafarer's ID"],
  male: ['男', 'М', 'M'],
  female: ['女', 'Ж', 'F'],
};

// the documents of each country: key, file name, title, IMO FAL form number
const DOCS = {
  cn: [
    { key: 'entry', file: '国际航行船舶进口岸申请书_Entry-application', title: '国际航行船舶进口岸申请书', en: 'Application for entry into port (MSA)' },
    { key: 'gd', file: '总申报单_General-Declaration_FAL1', title: '总申报单', en: 'General Declaration', fal: 1 },
    { key: 'cargo', file: '货物申报单_Cargo-Declaration_FAL2', title: '货物申报单', en: 'Cargo Declaration', fal: 2 },
    { key: 'stores', file: '船用物品申报单_Ships-Stores-Declaration_FAL3', title: '船用物品申报单', en: "Ship's Stores Declaration", fal: 3 },
    { key: 'effects', file: '船员物品申报单_Crews-Effects-Declaration_FAL4', title: '船员物品申报单', en: "Crew's Effects Declaration", fal: 4 },
    { key: 'crew', file: '船员名单_Crew-List_FAL5', title: '船员名单', en: 'Crew List', fal: 5 },
  ],
  ru: [
    { key: 'gd', file: 'Генеральная-декларация_General-Declaration_FAL1', title: 'ГЕНЕРАЛЬНАЯ (ОБЩАЯ) ДЕКЛАРАЦИЯ', en: 'General Declaration', fal: 1 },
    { key: 'cargo', file: 'Декларация-о-грузе_Cargo-Declaration_FAL2', title: 'ДЕКЛАРАЦИЯ О ГРУЗЕ', en: 'Cargo Declaration', fal: 2 },
    { key: 'stores', file: 'Декларация-о-судовых-запасах_Ships-Stores_FAL3', title: 'ДЕКЛАРАЦИЯ О СУДОВЫХ ЗАПАСАХ', en: "Ship's Stores Declaration", fal: 3 },
    { key: 'effects', file: 'Декларация-о-личных-вещах-экипажа_Crews-Effects_FAL4', title: 'ДЕКЛАРАЦИЯ О ЛИЧНЫХ ВЕЩАХ ЭКИПАЖА', en: "Crew's Effects Declaration", fal: 4 },
    { key: 'crew', file: 'Судовая-роль_Crew-List_FAL5', title: 'СУДОВАЯ РОЛЬ', en: 'Crew List', fal: 5 },
  ],
};

// blank forms copied from docs/ when "reference forms" is ticked: the country's folder plus these international ones
const REFERENCE = {
  cn: ['3-china'],
  ru: ['2-russia'],
  both: ['1-international-IMO-FAL/Maritime-Declaration-of-Health', '1-international-IMO-FAL/Waste-notification', '1-international-IMO-FAL/FAL7_', '1-international-IMO-FAL/FAL6_'],
};

// ---------------------------------------------------------------- small helpers
const isChinese = (n) => /china|chinese|prc|^cn$|中国|中华|китай/i.test(String(n || '').trim());
const isMaster = (r) => /master|captain|船长|капитан/i.test(String(r || ''));
const num = (v) => (v === null || v === undefined || v === '' ? '' : String(Number(v)));
const tons = (q, unit) => {
  const u = String(unit || '').trim().toLowerCase();
  if (['t', 'ton', 'tons', 'tonne', 'tonnes', 'mt', '吨', 'т', 'тонн'].includes(u)) return Number(q) || 0;
  if (['kg', '千克', '公斤', 'кг'].includes(u)) return (Number(q) || 0) / 1000;
  return null;
};

function fmtDate(v, lang) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(v ?? ''));
  if (!m) return String(v ?? '');
  const d = lang === 'ru' ? `${m[3]}.${m[2]}.${m[1]}` : `${m[1]}-${m[2]}-${m[3]}`;
  return m[4] ? `${d} ${m[4]}:${m[5]}` : d;
}

function daysBetween(a, b) {
  const x = Date.parse(String(a || '').slice(0, 10));
  const y = Date.parse(String(b || '').slice(0, 10));
  return Number.isFinite(x) && Number.isFinite(y) && y >= x ? Math.round((y - x) / 86400000) : null;
}

// ---------------------------------------------------------------- data
async function load(id) {
  const t = await db.one('SELECT * FROM transactions WHERE id = ?', [id]);
  if (!t) throw new HttpError(404, 'Transaction not found');
  const ship = (await db.one('SELECT * FROM ships WHERE id = ?', [t.ship_id])) || {};
  ship.spec = specs.parse(ship.specs); // technical specification by abbreviation (GT, NT, LOA …)
  const crew = await db.q(`
    SELECT e.id, e.name, e.gender, e.nationality, e.birthday, e.birthplace, e.passport_no, e.seaman_book_no,
           COALESCE(r.name, e.job_role) rank_name
    FROM transaction_crew c
    JOIN employees e ON e.id = c.employee_id
    LEFT JOIN marine_roles r ON r.id = c.role_id
    WHERE c.transaction_id = ?
    ORDER BY COALESCE(r.sort_order, 999), c.sort_order, e.name`, [id]);
  // cargo = goods coming in on this transaction
  const cargo = await db.q(`
    SELECT good_name name, standard, unit, SUM(quantity) quantity
    FROM transaction_items
    WHERE transaction_id = ? AND direction = 'in' AND COALESCE(good_name, '') <> ''
    GROUP BY good_name, standard, unit
    ORDER BY MIN(seq), MIN(id)`, [id]);
  // ship's stores = material stock at the ship's location
  const stores = await db.q(`
    SELECT m.material name, m.standard, m.unit, SUM(m.q) quantity
    FROM (SELECT to_loc_id loc, material, standard, unit, quantity q FROM material_moves
            WHERE kind IN ('buy', 'move') AND to_loc_id IS NOT NULL
          UNION ALL
          SELECT from_loc_id, material, standard, unit, -quantity FROM material_moves
            WHERE kind IN ('move', 'out', 'consume') AND from_loc_id IS NOT NULL) m
    JOIN locations l ON l.id = m.loc
    WHERE l.ship_id = ?
    GROUP BY m.material, m.standard, m.unit
    HAVING SUM(m.q) > 0.0000001
    ORDER BY m.material`, [t.ship_id]);
  const master = crew.find((c) => isMaster(c.rank_name));
  return { t, ship, crew, cargo, stores, master: master ? master.name : '' };
}

function referenceFiles(country) {
  const out = [];
  for (const spec of [...REFERENCE[country], ...REFERENCE.both]) {
    const [folder, prefix = ''] = spec.split('/');
    const dir = path.join(DOCS_DIR, folder);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      if (/\.(docx|xlsx)$/i.test(f) && f.startsWith(prefix)) out.push({ folder, name: f, file: path.join(dir, f) });
    }
  }
  return out;
}

function crewCounts(crew) {
  const c = { cn_m: 0, cn_f: 0, fo_m: 0, fo_f: 0, unknown: 0 };
  for (const m of crew) {
    if (m.gender !== 'M' && m.gender !== 'F') { c.unknown++; continue; }
    c[(isChinese(m.nationality) ? 'cn_' : 'fo_') + m.gender.toLowerCase()]++;
  }
  return c;
}

// what the tab shows before making the documents: defaults, counts and missing data
async function info(id) {
  const d = await load(id);
  const warn = [];
  const missing = (k) => d.crew.filter((c) => !c[k]).map((c) => c.name);
  if (!d.crew.length) warn.push('No crew in “Crew & salary”: the crew list and crew counts will be empty.');
  if (d.crew.length && !d.master) warn.push('No crew member has the role Master / Captain: type the master’s name.');
  for (const s of ['imo', 'call_sign', 'flag']) if (!d.ship[s]) warn.push(`The ship has no ${s.replace('_', ' ')} (Certificates → Ship technical specification).`);
  // specification items the documents print; NAME_CN and AIR_DRAFT can also be typed on the tab
  const needed = specs.DOC_SPECS.filter((k) => !['NAME_CN', 'AIR_DRAFT'].includes(k) && (d.ship.spec[k] === undefined || d.ship.spec[k] === ''));
  if (needed.length) warn.push(`The ship's specification has no ${needed.join(', ')} (Certificates → Ship technical specification).`);
  const noDoc = d.crew.filter((c) => !c.passport_no && !c.seaman_book_no).map((c) => c.name);
  const checks = [
    [noDoc, 'no passport or seaman’s book number'],
    [missing('nationality'), 'no nationality'],
    [missing('birthday'), 'no date of birth'],
    [missing('gender'), 'no gender'],
  ];
  for (const [names, what] of checks) if (names.length) warn.push(`${names.length} crew member(s) have ${what}: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ', …' : ''}`);
  if (!d.cargo.length) warn.push('No goods with direction “in”: the cargo declaration uses the cargo text of the transaction.');
  const ref = (c) => referenceFiles(c).map((f) => `${f.folder}/${f.name}`);
  return {
    master: d.master,
    spec: { NAME_CN: d.ship.spec.NAME_CN || '', AIR_DRAFT: d.ship.spec.AIR_DRAFT ?? '' },
    crew: d.crew.length,
    counts: crewCounts(d.crew),
    cargo: d.cargo,
    stores: d.stores.length,
    dangerous: /tanker|oil|chemical|lpg|lng|油|танкер/i.test(`${d.ship.spec.TYPE || ''} ${d.t.cargo || ''}`),
    docs: { cn: DOCS.cn.map(({ key, title, en, fal }) => ({ key, title, en, fal })), ru: DOCS.ru.map(({ key, title, en, fal }) => ({ key, title, en, fal })) },
    reference: { cn: ref('cn'), ru: ref('ru') },
    warnings: warn,
  };
}

// ---------------------------------------------------------------- form layout
// A form is a list of blocks that both renderers (docx and xlsx) understand:
//   { t: 'title', text, size, bold, color }   centred title line
//   { t: 'line', text }                        right-aligned line (arrival / departure ticks)
//   { t: 'boxes', row: [box, ...] }            one row of labelled boxes on a 12-column grid
//   { t: 'list', cols, rows }                  a table with a header row
//   { t: 'gap' }                               empty space
// box = { label: { loc, en } | null, value, span, fill, minLines }
const GRID = 12;
const HEAD_FILL = 'E8EDF3';

// helpers of one form; lang = cn | ru, the English text is always added
function makeForm(lang) {
  const li = lang === 'cn' ? 0 : 1;
  const loc = (k) => (Array.isArray(k) ? k[li] : (L[k] ? L[k][li] : k));
  const en = (k) => (Array.isArray(k) ? k[2] : (L[k] ? L[k][2] : ''));
  const label = (k, no) => (k ? { loc: `${no ? no + '. ' : ''}${loc(k)}`, en: en(k) } : null);

  // one row of boxes: [[labelKey, value, span, opts], ...] with spans adding up to GRID
  const boxes = (row) => ({
    t: 'boxes',
    row: row.map(([k, value, span, o = {}]) => ({ label: label(k, o.no), value: value ?? '', span, fill: o.fill, minLines: o.minLines || 0 })),
  });

  // a list table: cols [{k, w, align}] (w = relative width); pads with empty rows up to minRows
  const list = (cols, rows, minRows = 0) => {
    const body = rows.map((r) => r.map((v) => v ?? ''));
    while (body.length < minRows) body.push(cols.map(() => ''));
    return { t: 'list', cols: cols.map((c) => ({ ...c, label: label(c.k) })), rows: body };
  };

  // title, "IMO FAL Form n", arrival/departure ticks and page number
  const header = (doc, direction, withPage = true) => {
    const tick = (on, k) => `${on ? '☒' : '☐'} ${loc(k)} ${en(k)}`;
    const fal = doc.fal ? (lang === 'cn' ? `IMO FAL 表格 ${doc.fal} / IMO FAL Form ${doc.fal}` : `ИМО ФАЛ Форма ${doc.fal} / IMO FAL Form ${doc.fal}`) : '';
    return [
      { t: 'title', text: doc.title, size: 15, bold: true },
      { t: 'title', text: doc.en.toUpperCase(), size: 10, bold: true, color: '444444' },
      ...(fal ? [{ t: 'title', text: fal, size: 8, color: '666666' }] : []),
      { t: 'line', text: `${tick(direction !== 'departure', 'arrival')}        ${tick(direction === 'departure', 'departure')}${withPage ? `        ${loc('page')} ${en('page')}: 1` : ''}` },
    ];
  };

  const title = (text, sub) => [
    { t: 'title', text, size: 16, bold: true },
    { t: 'title', text: sub, size: 10, bold: true, color: '444444' },
    { t: 'gap' },
  ];

  return { loc, en, boxes, list, header, title, gap: () => ({ t: 'gap' }) };
}

const layout = (blocks, landscape = false) => ({ blocks: blocks.flat(), landscape });

// ---------------------------------------------------------------- docx renderer
const PORTRAIT = { width: 11906, height: 16838 };
const MARGIN = 720;
const FONT = { ascii: 'Arial', hAnsi: 'Arial', cs: 'Arial', eastAsia: 'SimSun' };

function runs(text, o = {}) {
  return String(text ?? '').split('\n').map((s, i) => new TextRun({ text: s, break: i ? 1 : 0, size: o.size || 18, bold: o.bold, color: o.color }));
}

function para(children, o = {}) {
  return new Paragraph({ alignment: o.align, spacing: { before: o.before || 0, after: o.after || 0 }, children });
}

const labelRuns = (lb) => (lb ? [
  ...runs(lb.loc, { size: 15, bold: true }),
  ...(lb.en ? [new TextRun({ text: lb.en, break: 1, size: 13, color: '666666' })] : []),
] : []);

function toDocx({ blocks, landscape }) {
  const width = (landscape ? PORTRAIT.height : PORTRAIT.width) - 2 * MARGIN;
  const unit = Math.floor(width / GRID);
  const shade = (fill) => (fill ? { type: ShadingType.CLEAR, fill, color: 'auto' } : undefined);
  const children = [];
  for (const b of blocks) {
    if (b.t === 'title') {
      children.push(para(runs(b.text, { size: b.size * 2, bold: b.bold, color: b.color }), { align: AlignmentType.CENTER, after: b.size < 10 ? 120 : 0 }));
    } else if (b.t === 'line') {
      children.push(para(runs(b.text, { size: 18 }), { align: AlignmentType.RIGHT, after: 80 }));
    } else if (b.t === 'gap') {
      children.push(para([], { after: 120 }));
    } else if (b.t === 'boxes') {
      // every row is a table on the same 12-column grid, so the rows line up as one form
      children.push(new Table({
        width: { size: unit * GRID, type: WidthType.DXA },
        columnWidths: Array(GRID).fill(unit),
        rows: [new TableRow({
          cantSplit: true,
          children: b.row.map((x) => new TableCell({
            columnSpan: x.span,
            width: { size: x.span * unit, type: WidthType.DXA },
            margins: { top: 50, bottom: 50, left: 80, right: 80 },
            shading: shade(x.fill),
            children: [
              para(labelRuns(x.label)),
              para(runs(x.value, { size: 19 }), { before: x.label ? 60 : 0 }),
              ...Array.from({ length: x.minLines }, () => para([])),
            ],
          })),
        })],
      }));
    } else if (b.t === 'list') {
      const total = b.cols.reduce((s, c) => s + c.w, 0);
      const widths = b.cols.map((c) => Math.floor((c.w / total) * unit * GRID));
      const cell = (content, i, fill) => new TableCell({
        width: { size: widths[i], type: WidthType.DXA },
        margins: { top: 40, bottom: 40, left: 70, right: 70 },
        shading: shade(fill),
        children: [para(content, { align: b.cols[i].align })],
      });
      children.push(new Table({
        width: { size: widths.reduce((x, y) => x + y, 0), type: WidthType.DXA },
        columnWidths: widths,
        rows: [
          new TableRow({ tableHeader: true, children: b.cols.map((c, i) => cell(labelRuns(c.label), i, HEAD_FILL)) }),
          ...b.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((v, i) => cell(runs(v, { size: 17 }), i)) })),
        ],
      }));
    }
  }
  return Packer.toBuffer(new Document({
    creator: 'Ship DevOps',
    styles: { default: { document: { run: { font: FONT, size: 18 } } } },
    sections: [{
      properties: {
        page: {
          size: { ...PORTRAIT, orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
          margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
        },
      },
      children,
    }],
  }));
}

// ---------------------------------------------------------------- xlsx renderer: one sheet per form, same 12-column grid
const XL_FONT = 'Arial';
const thin = { style: 'thin', color: { argb: 'FF808080' } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };

// estimated text lines of a cell (CJK characters are about twice as wide)
function lineCount(text, chars) {
  return String(text ?? '').split('\n').reduce((n, s) => {
    const w = [...s].reduce((a, ch) => a + (/[⺀-￯]/.test(ch) ? 2 : 1), 0);
    return n + Math.max(1, Math.ceil(w / Math.max(chars, 1)));
  }, 0);
}

// spread relative widths over the 12 grid columns (at least 1 each, largest remainders get the rest)
function spans(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  const share = weights.map((w) => (w / total) * (GRID - weights.length));
  const out = share.map((x) => 1 + Math.floor(x));
  let left = GRID - out.reduce((a, b) => a + b, 0);
  share.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => {
    if (left > 0) { out[i]++; left--; }
  });
  return out;
}

function sheetName(doc, used) {
  let n = (doc.fal ? `FAL${doc.fal} ${doc.title}` : doc.title).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim();
  while (used.has(n)) n = `${n.slice(0, 28)} ${used.size}`;
  used.add(n);
  return n;
}

function toSheet(wb, name, { blocks, landscape }) {
  const ws = wb.addWorksheet(name, {
    pageSetup: {
      paperSize: 9, orientation: landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
    views: [{ showGridLines: false }],
  });
  const colW = landscape ? 13 : 8.4;
  ws.columns = Array.from({ length: GRID }, () => ({ width: colW }));
  const chars = (span) => Math.floor(span * colW * 1.1);
  let r = 1;

  const rich = (lb, value) => {
    const parts = [];
    if (lb) {
      parts.push({ text: lb.loc, font: { name: XL_FONT, size: 8, bold: true } });
      if (lb.en) parts.push({ text: `\n${lb.en}`, font: { name: XL_FONT, size: 7, color: { argb: 'FF666666' } } });
    }
    if (value !== null && value !== undefined && value !== '') parts.push({ text: `${lb ? '\n' : ''}${value}`, font: { name: XL_FONT, size: 10 } });
    return parts.length ? { richText: parts } : '';
  };
  const put = (row, c1, c2, value, style = {}) => {
    if (c2 > c1) ws.mergeCells(row, c1, row, c2);
    const cell = ws.getCell(row, c1);
    cell.value = value;
    cell.alignment = { wrapText: true, vertical: 'top', horizontal: style.align || 'left' };
    if (style.font) cell.font = style.font;
    if (style.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${style.fill}` } };
    if (style.border !== false) for (let c = c1; c <= c2; c++) ws.getCell(row, c).border = BORDER;
  };
  const labelLines = (lb, span) => (lb ? lineCount(lb.loc, chars(span)) + (lb.en ? lineCount(lb.en, chars(span) * 1.3) : 0) : 0);

  for (const b of blocks) {
    if (b.t === 'title') {
      put(r, 1, GRID, b.text, {
        border: false, align: 'center',
        font: { name: XL_FONT, size: b.size, bold: b.bold, color: b.color ? { argb: `FF${b.color}` } : undefined },
      });
      ws.getRow(r).height = b.size * 1.6;
      r++;
    } else if (b.t === 'line') {
      put(r, 1, GRID, b.text, { border: false, align: 'right', font: { name: XL_FONT, size: 9 } });
      r++;
    } else if (b.t === 'gap') {
      ws.getRow(r).height = 8;
      r++;
    } else if (b.t === 'boxes') {
      let c = 1;
      let lines = 1;
      for (const x of b.row) {
        put(r, c, c + x.span - 1, rich(x.label, x.value), { fill: x.fill });
        lines = Math.max(lines, labelLines(x.label, x.span) + (x.value !== '' ? lineCount(x.value, chars(x.span)) : 1) + x.minLines);
        c += x.span;
      }
      ws.getRow(r).height = Math.max(26, lines * 11.5 + 4);
      r++;
    } else if (b.t === 'list') {
      const sp = spans(b.cols.map((c) => c.w));
      const writeRow = (vals, head) => {
        let c = 1;
        let lines = 1;
        vals.forEach((v, i) => {
          const col = b.cols[i];
          put(r, c, c + sp[i] - 1, head ? rich(col.label, '') : v, {
            fill: head ? HEAD_FILL : undefined,
            align: head ? 'left' : col.align,
            font: head ? undefined : { name: XL_FONT, size: 9 },
          });
          lines = Math.max(lines, head ? labelLines(col.label, sp[i]) : lineCount(v, chars(sp[i])));
          c += sp[i];
        });
        ws.getRow(r).height = Math.max(18, lines * 11.5 + 4);
        r++;
      };
      writeRow(b.cols, true);
      b.rows.forEach((row) => writeRow(row, false));
    }
  }
  return ws;
}

// ---------------------------------------------------------------- the documents
function values(d, o, lang) {
  const { t, ship } = d;
  const dirDate = o.direction === 'departure' ? (o.etd || t.end_date) : (o.eta || t.end_date);
  return {
    shipName: ship.name || '',
    shipType: [ship.name, ship.spec.TYPE].filter(Boolean).join(' / '),
    port: o.port || t.destination || '',
    dateTime: fmtDate(dirDate, lang),
    date: fmtDate(String(dirDate || '').slice(0, 10), lang),
    lastPort: o.last_port || t.origin || '',
    nextPort: o.next_port || '',
    lastNext: [o.last_port || t.origin, o.next_port].filter(Boolean).join(' / '),
    master: o.master || d.master || '',
    registry: [ship.port_of_registry, o.registry_date, o.registry_no].filter(Boolean).join(', '),
    voyage: o.route || [o.last_port || t.origin, o.via, o.port || t.destination, o.next_port].filter(Boolean).join(' → '),
    cargoText: o.cargo || t.cargo || d.cargo.map((c) => c.name).join(', '),
    persons: d.crew.length + (Number(o.passengers) || 0),
    stay: (() => {
      const n = daysBetween(o.eta, o.etd);
      if (n === null) return '';
      return lang === 'cn' ? `${n} 天 days` : `${n} сут. / days`;
    })(),
    sign: fmtDate(o.sign_date, lang),
  };
}

function signRow(f, v, no) {
  return f.boxes([['sign', v.master, 8, { no, minLines: 1 }], ['signDate', v.sign, 4]]);
}

// FAL 1 – general declaration
function generalDeclaration(d, o, lang, doc, made) {
  const f = makeForm(lang);
  const v = values(d, o, lang);
  const copies = (k) => (made.has(k) ? '1' : '');
  return layout([
    ...f.header(doc, o.direction, false),
    f.boxes([
      ['shipType', v.shipType, 5, { no: '1.1' }], ['port', v.port, 4, { no: 2 }], ['dateTime', v.dateTime, 3, { no: 3 }],
    ]),
    f.boxes([
      ['imo', d.ship.imo, 3, { no: '1.2' }], ['callSign', d.ship.call_sign, 2, { no: '1.3' }],
      ['voyage', d.t.sailing_no, 4, { no: '1.4' }], [null, '', 3],
    ]),
    f.boxes([
      ['flag', d.ship.flag, 3, { no: 4 }], ['master', v.master, 4, { no: 5 }], ['lastNext', v.lastNext, 5, { no: 6 }],
    ]),
    f.boxes([['registry', v.registry, 6, { no: 7 }], ['agent', o.agent, 6, { no: 8 }]]),
    f.boxes([['gt', num(d.ship.spec.GT), 3, { no: 9 }], ['nt', num(d.ship.spec.NT), 3, { no: 10 }], ['berth', o.berth, 6, { no: 11 }]]),
    f.boxes([['voyageInfo', v.voyage, 12, { no: 12, minLines: 1 }]]),
    f.boxes([['cargoInfo', v.cargoText, 12, { no: 13, minLines: 1 }]]),
    f.boxes([
      ['crewCount', String(d.crew.length), 4, { no: 14 }], ['paxCount', String(Number(o.passengers) || 0), 4, { no: 15 }],
      ['remarks', o.remarks, 4, { no: 16 }],
    ]),
    f.boxes([['attached', '', 12, { fill: HEAD_FILL }]]),
    f.boxes([
      ['attCargo', copies('cargo'), 4, { no: 17 }], ['attStores', copies('stores'), 4, { no: 18 }], ['attCrew', copies('crew'), 4, { no: 19 }],
    ]),
    f.boxes([
      ['attPax', Number(o.passengers) ? '' : '—', 4, { no: 20 }], ['attWaste', '', 4, { no: 21 }], ['attEffects', copies('effects'), 4, { no: 22 }],
    ]),
    f.boxes([['attHealth', '', 4, { no: 23 }], [null, '', 8]]),
    signRow(f, v, 24),
  ]);
}

// FAL 2 – cargo declaration
function cargoDeclaration(d, o, lang, doc) {
  const f = makeForm(lang);
  const v = values(d, o, lang);
  const rows = d.cargo.length
    ? d.cargo.map((c, i) => [String(i + 1), [c.name, c.standard].filter(Boolean).join(', '), `${num(c.quantity)} ${c.unit || ''}`.trim(), ''])
    : (v.cargoText ? [['1', v.cargoText, '', '']] : []);
  return layout([
    ...f.header(doc, o.direction),
    f.boxes([['ship', v.shipName, 4, { no: '1.1' }], ['imo', d.ship.imo, 3, { no: '1.2' }], ['callSign', d.ship.call_sign, 2, { no: '1.3' }],
      ['portReport', v.port, 3, { no: 2 }]]),
    f.boxes([['flag', d.ship.flag, 3, { no: 3 }], ['master', v.master, 4, { no: 4 }],
      ['loadDisch', [v.lastPort, v.port].filter(Boolean).join(' / '), 5, { no: 5 }]]),
    f.gap(),
    f.list([{ k: 'marks', w: 2 }, { k: 'packages', w: 6 }, { k: 'gross', w: 2, align: 'right' }, { k: 'measure', w: 2 }], rows, 12),
    f.gap(),
    signRow(f, v, 6),
  ]);
}

// FAL 3 – ship's stores declaration
function storesDeclaration(d, o, lang, doc) {
  const f = makeForm(lang);
  const v = values(d, o, lang);
  const onBoard = lang === 'cn' ? '船上 On board' : 'На борту / On board';
  const rows = d.stores.map((s) => [[s.name, s.standard].filter(Boolean).join(', '), `${num(Math.round(s.quantity * 1000) / 1000)} ${s.unit || ''}`.trim(), '']);
  return layout([
    ...f.header(doc, o.direction),
    f.boxes([['ship', v.shipName, 4, { no: '1.1' }], ['imo', d.ship.imo, 2, { no: '1.2' }], ['callSign', d.ship.call_sign, 2, { no: '1.3' }],
      ['port', v.port, 2, { no: 2 }], ['date', v.date, 2, { no: 3 }]]),
    f.boxes([['flag', d.ship.flag, 6, { no: 4 }], ['lastNext', v.lastNext, 6, { no: 5 }]]),
    f.boxes([['persons', String(v.persons), 4, { no: 6 }], ['stay', v.stay, 4, { no: 7 }], ['storage', o.storage || onBoard, 4, { no: 8 }]]),
    f.gap(),
    f.list([{ k: 'article', w: 7 }, { k: 'qty', w: 3, align: 'right' }, { k: 'official', w: 2 }], rows, 15),
    f.gap(),
    signRow(f, v, 12),
  ]);
}

// FAL 4 – crew's effects declaration
function effectsDeclaration(d, o, lang, doc) {
  const f = makeForm(lang);
  const v = values(d, o, lang);
  const rows = d.crew.map((c, i) => [String(i + 1), c.name, c.rank_name || '', '', '']);
  return layout([
    ...f.header(doc, o.direction),
    f.boxes([['ship', v.shipName, 4, { no: '1.1' }], ['imo', d.ship.imo, 2, { no: '1.2' }], ['callSign', d.ship.call_sign, 2, { no: '1.3' }],
      ['flag', d.ship.flag, 4, { no: 3 }]]),
    f.gap(),
    f.list([{ k: 'no', w: 1, align: 'center' }, { k: 'name', w: 4 }, { k: 'rank', w: 3 }, { k: 'effects', w: 9 }, { k: 'signature', w: 3 }], rows, 10),
    f.gap(),
    signRow(f, v, 8),
  ], true);
}

// FAL 5 – crew list
function crewList(d, o, lang, doc) {
  const f = makeForm(lang);
  const v = values(d, o, lang);
  const g = (x) => (x === 'M' ? f.loc('male') : x === 'F' ? f.loc('female') : '');
  const idDoc = (c) => [
    c.seaman_book_no && `${f.loc('seamanBook')} ${c.seaman_book_no}`,
    c.passport_no && `${f.loc('passport')} ${c.passport_no}`,
  ].filter(Boolean).join('\n');
  const rows = d.crew.map((c, i) => [
    String(i + 1), c.name, g(c.gender), c.rank_name || '', c.nationality || '',
    [fmtDate(c.birthday, lang), c.birthplace].filter(Boolean).join('\n'), idDoc(c),
  ]);
  return layout([
    ...f.header(doc, o.direction),
    f.boxes([['ship', v.shipName, 3, { no: '1.1' }], ['imo', d.ship.imo, 2, { no: '1.2' }], ['callSign', d.ship.call_sign, 1, { no: '1.3' }],
      ['port', v.port, 3, { no: 2 }], ['date', v.date, 3, { no: 3 }]]),
    f.boxes([['flag', d.ship.flag, 3, { no: 4 }], ['lastPort', v.lastPort, 3, { no: 5 }], ['voyage', d.t.sailing_no, 3], ['master', v.master, 3]]),
    f.gap(),
    f.list([
      { k: 'no', w: 1, align: 'center' }, { k: 'name', w: 5 }, { k: 'gender', w: 1, align: 'center' },
      { k: 'rank', w: 3 }, { k: 'nationality', w: 2 }, { k: 'birth', w: 3 }, { k: 'idDoc', w: 4 },
    ], rows, 10),
    f.gap(),
    signRow(f, v, 12),
  ], true);
}

// China MSA – 国际航行船舶进口岸申请书 (application for entry into port)
function entryApplication(d, o, lang, doc) {
  const f = makeForm('cn');
  const v = values(d, o, 'cn');
  const c = crewCounts(d.crew);
  const pax = Number(o.passengers) || 0;
  const t = d.cargo.reduce((s, x) => { const n = tons(x.quantity, x.unit); return n === null ? s : s + n; }, 0);
  const cargoTons = t ? `${Math.round(t * 1000) / 1000}` : '';
  const dg = o.dangerous === '1' || o.dangerous === true;
  const people = (m, fem) => `男 M ${m}   女 F ${fem}`;
  const L2 = (cn, en) => [cn, '', en];
  const draft = [o.draft_fore && `前 Fore ${o.draft_fore} m`, o.draft_aft && `后 Aft ${o.draft_aft} m`].filter(Boolean).join('   ');
  return layout([
    f.title(doc.title, 'APPLICATION FOR ENTRY OF INTERNATIONAL SHIP INTO PORT'),
    f.boxes([
      [L2('船名（中文）', 'Name of ship (Chinese)'), o.name_cn || d.ship.spec.NAME_CN || '', 4], [L2('船名（英文）', 'Name of ship (English)'), v.shipName, 4],
      [L2('国籍', 'Nationality (flag)'), d.ship.flag, 2], ['callSign', d.ship.call_sign, 2],
    ]),
    f.boxes([[L2('船舶所有人', 'Shipowner'), d.ship.spec.OWNER, 6], ['imo', d.ship.imo, 3], [L2('船舶类型', 'Type of ship'), d.ship.spec.TYPE, 3]]),
    f.boxes([
      [L2('全长（米）', 'Length overall (m)'), num(d.ship.spec.LOA), 2], [L2('宽度（米）', 'Breadth (m)'), num(d.ship.spec.B), 2],
      [L2('船速（节）', 'Speed (kn)'), num(d.ship.spec.SPEED), 2], [L2('总吨位', 'Gross tonnage'), num(d.ship.spec.GT), 2],
      [L2('净吨位', 'Net tonnage'), num(d.ship.spec.NT), 2], [L2('载重吨', 'Deadweight (t)'), num(d.ship.spec.DWT), 2],
    ]),
    f.boxes([
      [L2('建造时间', 'Year of build'), num(d.ship.spec.BUILT), 3], [L2('水面以上最大高度（米）', 'Max. height above water (m)'), o.air_draft || num(d.ship.spec.AIR_DRAFT), 3],
      [L2('进口吃水', 'Arrival draft'), draft, 6],
    ]),
    f.boxes([
      [L2('出发港', 'Port of departure'), v.lastPort, 4], [L2('出发日期', 'Date of departure'), fmtDate(d.t.begin_date, 'cn'), 4],
      [L2('经过港口', 'Ports passed'), o.via || '', 4],
    ]),
    f.boxes([
      [L2('预到日期', 'Expected arrival'), fmtDate(o.eta || d.t.end_date, 'cn'), 4], [L2('预靠泊位', 'Expected berth'), o.berth || '', 4],
      [L2('抵达港', 'Port of arrival'), v.port, 4],
    ]),
    f.boxes([
      [L2('预离日期', 'Expected departure'), fmtDate(o.etd, 'cn'), 4], [L2('开往港口', 'Next port'), v.nextPort, 4],
      [L2('出口最大吃水（米）', 'Max. departure draft (m)'), o.draft_out || '', 4],
    ]),
    f.boxes([[L2('进口', 'Inbound'), '', 12, { fill: HEAD_FILL }]]),
    f.boxes([
      [L2('旅客总数', 'Passengers'), String(pax), 2], [L2('船员 中国籍', 'Crew – Chinese'), people(c.cn_m, c.cn_f), 3],
      [L2('船员 外国籍', 'Crew – foreign'), people(c.fo_m, c.fo_f), 3], [L2('船员总数', 'Crew total'), String(d.crew.length), 4],
    ]),
    f.boxes([
      [L2('载货名称', 'Cargo'), v.cargoText, 4], [L2('吨数', 'Tons'), cargoTons, 2],
      [L2('普通货物（吨）', 'General cargo (t)'), dg ? '0' : cargoTons, 3], [L2('危险货物（吨）', 'Dangerous goods (t)'), dg ? cargoTons : '0', 3],
    ]),
    f.boxes([[L2('出口（预计）', 'Outbound (expected)'), '', 12, { fill: HEAD_FILL }]]),
    f.boxes([
      [L2('预计旅客总数', 'Passengers'), '', 2], [L2('船员 中国籍', 'Crew – Chinese'), '男 M      女 F', 3],
      [L2('船员 外国籍', 'Crew – foreign'), '男 M      女 F', 3], [L2('预计载货', 'Cargo'), '', 4],
    ]),
    f.boxes([
      [L2('此致', 'To'), '海事局 Maritime Safety Administration\n海关 Customs\n边防检查站 Border Inspection Station', 6],
      [L2('核准机关盖章', 'Approving authority seal'), '', 6, { minLines: 2 }],
    ]),
    f.boxes([
      [L2('申请人（船长/代理人）签名', 'Applicant (master / agent)'), [v.master && `船长 Master: ${v.master}`, o.agent && `代理 Agent: ${o.agent}`].filter(Boolean).join('\n'), 8, { minLines: 1 }],
      ['signDate', v.sign, 4],
    ]),
  ]);
}

const BUILDERS = { entry: entryApplication, gd: generalDeclaration, cargo: cargoDeclaration, stores: storesDeclaration, effects: effectsDeclaration, crew: crewList };

// ---------------------------------------------------------------- build
// docx: one file per form (a zip when there are several); xlsx: one workbook with a sheet per form.
// Reference forms from docs/ are added to a zip.
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const safe = (s) => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '');

async function zipOf(files, reference) {
  const zip = archiver('zip', { zlib: { level: 9 } });
  const chunks = [];
  zip.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => { zip.on('end', resolve); zip.on('error', reject); });
  for (const f of files) zip.append(f.buf, { name: f.name });
  for (const r of reference) zip.file(r.file, { name: `reference-forms/${r.folder}/${r.name}` });
  zip.finalize();
  await done;
  return Buffer.concat(chunks);
}

async function build(id, o) {
  const country = o.country;
  if (!DOCS[country]) throw new HttpError(400, 'country must be cn or ru');
  const format = o.format || 'docx';
  if (!['docx', 'xlsx'].includes(format)) throw new HttpError(400, 'format must be docx or xlsx');
  const wanted = String(o.docs || DOCS[country].map((x) => x.key).join(',')).split(',').map((s) => s.trim()).filter(Boolean);
  const docs = DOCS[country].filter((x) => wanted.includes(x.key));
  const reference = o.reference === '1' || o.reference === true ? referenceFiles(country) : [];
  if (!docs.length && !reference.length) throw new HttpError(400, 'Select at least one document');

  const d = await load(id);
  const made = new Set(docs.map((x) => x.key));
  const base = `port-entry_${country.toUpperCase()}_${safe(d.ship.name)}_${safe(d.t.sailing_no)}`;
  const files = [];

  if (format === 'xlsx' && docs.length) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Ship DevOps';
    const used = new Set();
    for (const doc of docs) toSheet(wb, sheetName(doc, used), BUILDERS[doc.key](d, o, country, doc, made));
    files.push({ name: `${base}.xlsx`, buf: Buffer.from(await wb.xlsx.writeBuffer()), type: XLSX_TYPE });
  } else {
    for (const [i, doc] of docs.entries()) {
      const buf = await toDocx(BUILDERS[doc.key](d, o, country, doc, made));
      files.push({ name: `${String(i + 1).padStart(2, '0')}_${doc.file}.docx`, buf, type: DOCX_TYPE, single: `${base}_${doc.file}.docx` });
    }
  }

  if (files.length === 1 && !reference.length) {
    return { filename: files[0].single || files[0].name, type: files[0].type, buf: files[0].buf };
  }
  return { filename: `${base}.zip`, type: 'application/zip', buf: await zipOf(files, reference) };
}

module.exports = { info, build, DOCS };
