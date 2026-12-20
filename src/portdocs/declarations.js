const { makeForm, layout, HEAD_FILL } = require('./layout');
const { num, fmtDate } = require('./format');
const { values, signRow } = require('./values');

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

module.exports = { generalDeclaration, cargoDeclaration, storesDeclaration, effectsDeclaration, crewList };
