const docx = require('docx');
const { cellValue, fd, safe } = require('./columns');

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

module.exports = { sendDocx };
