const { GRID, HEAD_FILL } = require('./layout');

// xlsx renderer: one sheet per form, same 12-column grid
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

module.exports = { toSheet, sheetName };
