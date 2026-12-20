const { labels } = require('./labels');

// form layout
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
  const loc = (k) => (Array.isArray(k) ? k[li] : (labels[k] ? labels[k][li] : k));
  const en = (k) => (Array.isArray(k) ? k[2] : (labels[k] ? labels[k][2] : ''));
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

module.exports = { GRID, HEAD_FILL, makeForm, layout };
