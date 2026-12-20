// xlsx (exceljs) and docx (docx) export of a table: title, info lines, columns, rows, sums.
const { columnsOf, cellValue, fd, fdt } = require('./columns');
const { sendXlsx } = require('./xlsx');
const { sendDocx } = require('./docx');

module.exports = { sendXlsx, sendDocx, columnsOf, cellValue, fd, fdt };
