const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  WidthType, AlignmentType, PageOrientation, ShadingType,
} = require('docx');
const { GRID, HEAD_FILL } = require('./layout');

// docx renderer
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

module.exports = { toDocx };
