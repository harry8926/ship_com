// Port-entry documents of a sailing transaction for Chinese and Russian ports.
//
// The forms follow the IMO FAL forms and the national examples in docs/port-entry-examples:
//   China  – 国际航行船舶进口岸申请书 (MSA entry application), 总申报单, 货物申报单, 船用物品申报单, 船员物品申报单, 船员名单
//   Russia – ИМО ФАЛ формы 1–5 (Письмо ГТК РФ от 18.10.2001 № 01-06/41933)
// Output is Word (one .docx per form) or Excel (one .xlsx, a sheet per form).
// Labels are bilingual (Chinese + English, Russian + English). Data comes from the ship, the transaction, its crew
// (employee profiles), its goods (direction "in" = cargo) and the material stock on board.
const archiver = require('archiver');
const ExcelJS = require('exceljs');
const { HttpError } = require('../http/error');
const { DOCS } = require('./catalog');
const { load, info, referenceFiles } = require('./data');
const { generalDeclaration, cargoDeclaration, storesDeclaration, effectsDeclaration, crewList } = require('./declarations');
const { entryApplication } = require('./entry-application');
const { toDocx } = require('./docx');
const { sheetName, toSheet } = require('./xlsx');

const BUILDERS = { entry: entryApplication, gd: generalDeclaration, cargo: cargoDeclaration, stores: storesDeclaration, effects: effectsDeclaration, crew: crewList };

// build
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
