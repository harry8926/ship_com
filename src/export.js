// xlsx (exceljs) and docx (docx) export of a table: title, info lines, columns, rows, sums.
const ExcelJS = require('exceljs');
const docx = require('docx');

// dates are shown as yyyy.m.d (2026.12.6) and date-times as yyyy.m.d hh:mm
function fd(v) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(v ?? ''));
  return m ? `${m[1]}.${Number(m[2])}.${Number(m[3])}` : String(v ?? '');
}
function fdt(v) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/.exec(String(v ?? ''));
  return m ? `${m[1]}.${Number(m[2])}.${Number(m[3])} ${m[4].padStart(2, '0')}:${m[5]}` : fd(v);
}

// columns: [{key, h, w, t, fmt, sum}] ; value for ref columns is taken from `${key}__label`
function cellValue(c, row) {
  if (c.value) return c.value(row);
  if (c.ref) return row[`${c.key}__label`] ?? '';
  const v = row[c.key];
  if (v === null || v === undefined) return '';
  if (c.t === 'bool') return v ? 'Yes' : 'No';
  if (c.t === 'num' || c.t === 'int') return Number(v);
  if (c.t === 'datetime') return fdt(v);
  return v;
}

function columnsOf(res, only) {
  return Object.entries(res.cols)
    .filter(([k, c]) => c.export !== false && (!only || only.includes(k)))
    .map(([key, c]) => ({ key, ...c }));
}

const safe = (s) => String(s || 'export').replace(/[^\w.\- ]+/g, '_').trim() || 'export';

function writeMetadata(ws, start, columns, metadata) {
  const columnCount = Math.max(columns.length, 3);
  let index = 1;
  for (const [offset, count] of [3, 2, 3].entries()) {
    const row = start + offset;
    let lines = 1;
    for (let i = 0; i < count; i++) {
      const first = Math.round(i * columnCount / 3);
      const end = i === count - 1 ? columnCount : Math.round((i + 1) * columnCount / 3);
      if (end > first + 1) ws.mergeCells(row, first + 1, row, end);
      const cell = ws.getCell(row, first + 1);
      const key = 'metadata' + index++;
      cell.value = `${key}: ${metadata[key] || ''}`;
      cell.alignment = { vertical: 'top', wrapText: true };
      const width = columns.slice(first, end).reduce((n, c) => n + (c.w || 14), 0) || 9;
      lines = Math.max(lines, Math.ceil(cell.value.length / (width * 0.8)));
    }
    ws.getRow(row).height = Math.min(409, lines * 16);
  }
}

async function sendXlsx(res, { title, info = [], metadata, columns, rows, filename }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ship DevOps';
  const ws = wb.addWorksheet(safe(title).slice(0, 31));
  let r = 1;
  ws.getCell(r, 1).value = title; ws.getCell(r, 1).font = { bold: true, size: 14 }; r++;
  for (const line of info) { ws.getCell(r, 1).value = line; r++; }
  if (metadata) {
    writeMetadata(ws, r, columns, metadata);
    r += 3;
  }
  if (info.length || title) r++;
  const head = ws.getRow(r);
  columns.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.h || c.key;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3F66' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
    ws.getColumn(i + 1).width = c.w || 14;
  });
  const first = r + 1;
  for (const row of rows) {
    r++;
    const xr = ws.getRow(r);
    columns.forEach((c, i) => {
      const cell = xr.getCell(i + 1);
      let v = cellValue(c, row);
      if (c.t === 'date' && v) v = new Date(v + 'T00:00:00Z');
      cell.value = v === '' ? null : v;
      if (c.t === 'date') cell.numFmt = 'yyyy.m.d';
      else if (c.t === 'num') cell.numFmt = c.fmt || '#,##0.00';
    });
  }
  if (columns.some((c) => c.sum)) {
    r++;
    const xr = ws.getRow(r);
    xr.getCell(1).value = 'Total';
    columns.forEach((c, i) => {
      if (!c.sum) return;
      const col = ws.getColumn(i + 1).letter;
      const total = rows.reduce((s, row) => s + (Number(cellValue(c, row)) || 0), 0);
      xr.getCell(i + 1).value = rows.length ? { formula: `SUM(${col}${first}:${col}${r - 1})`, result: total } : 0;
      xr.getCell(i + 1).numFmt = c.fmt || '#,##0.00';
    });
    xr.font = { bold: true };
  }
  ws.views = [{ state: 'frozen', ySplit: first - 1 }];
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${safe(filename || title)}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}

function fmtText(c, row) {
  const v = cellValue(c, row);
  if (typeof v === 'number') {
    const d = c.t === 'int' ? 0 : (c.fmt && c.fmt.includes('.000') ? 3 : 2);
    return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  if (c.t === 'date') return fd(v);
  return String(v ?? '');
}

async function sendDocx(res, { title, info = [], columns, rows, filename }) {
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, PageOrientation, AlignmentType } = docx;
  const W = 15138; // A4 landscape text width (DXA) with 1.5 cm margins
  const total = columns.reduce((s, c) => s + (c.w || 14), 0);
  const widths = columns.map((c) => Math.floor(((c.w || 14) / total) * W));
  const cell = (text, i, opts = {}) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA },
    shading: opts.head ? { type: ShadingType.CLEAR, fill: '1F3F66', color: 'auto' } : undefined,
    margins: { top: 40, bottom: 40, left: 60, right: 60 },
    children: [new Paragraph({ alignment: opts.right ? AlignmentType.RIGHT : AlignmentType.LEFT,
      children: [new TextRun({ text: String(text), size: 16, bold: !!opts.head || !!opts.bold, color: opts.head ? 'FFFFFF' : undefined })] })],
  });
  const isNum = (c) => c.t === 'num' || c.t === 'int';
  const tRows = [new TableRow({ tableHeader: true, children: columns.map((c, i) => cell(c.h || c.key, i, { head: true })) })];
  for (const row of rows) tRows.push(new TableRow({ children: columns.map((c, i) => cell(fmtText(c, row), i, { right: isNum(c) })) }));
  if (columns.some((c) => c.sum)) {
    tRows.push(new TableRow({ children: columns.map((c, i) => {
      if (i === 0 && !c.sum) return cell('Total', i, { bold: true });
      if (!c.sum) return cell('', i);
      const s = rows.reduce((a, row) => a + (Number(cellValue(c, row)) || 0), 0);
      return cell(fmtText({ ...c, value: () => s }, {}), i, { bold: true, right: true });
    }) }));
  }
  const doc = new Document({
    creator: 'Ship DevOps', title,
    styles: { default: { document: { run: { font: 'Arial', size: 20 } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE }, margin: { top: 850, bottom: 850, left: 850, right: 850 } } },
      children: [
        new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: title, bold: true, size: 28 })] }),
        ...info.map((l) => new Paragraph({ children: [new TextRun({ text: l, size: 18 })] })),
        new Paragraph({ children: [] }),
        new Table({ width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths, rows: tRows }),
        new Paragraph({ spacing: { before: 120 }, children: [new TextRun({ text: `${rows.length} rows · exported ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, size: 14, color: '777777' })] }),
      ],
    }],
  });
  const buf = await Packer.toBuffer(doc);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${safe(filename || title)}.docx"`);
  res.end(buf);
}

module.exports = { sendXlsx, sendDocx, columnsOf, cellValue, fd, fdt };
