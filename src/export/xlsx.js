const ExcelJS = require('exceljs');
const { cellValue, safe } = require('./columns');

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

module.exports = { sendXlsx };
