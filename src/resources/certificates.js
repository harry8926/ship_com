const { ref } = require('./reference');

// certificates
const certCols = (owner) => ({
  ...owner,
  type_id: { t: 'int', ref: ref('cert_types'), h: 'Certificate type', w: 24 }, name: { t: 'str', h: 'Certificate name', w: 22 },
  number: { t: 'str', h: 'Number', w: 14 }, issuer: { t: 'str', h: 'Issued by', w: 16 },
  issue_date: { t: 'date', h: 'Issue date', w: 11 }, expire_date: { t: 'date', h: 'Expire date', w: 11 },
  sort_order: { t: 'int', h: 'Showing order', w: 8 }, note: { t: 'str', h: 'Note', w: 16 }, photo: { t: 'str', h: 'Photo', readonly: true, export: false },
});
exports.ship_certs = {
  table: 'ship_certs', module: 'certificates', title: 'Ship certificates', required: ['ship_id'],
  order: 't.ship_id, COALESCE(ct.sort_order, 999), t.sort_order, t.id', joinOrder: 'LEFT JOIN cert_types ct ON ct.id = t.type_id',
  extraSelect: ["(SELECT GROUP_CONCAT(i.file ORDER BY i.sort_order, i.id SEPARATOR '|') FROM cert_images i WHERE i.ship_cert_id = t.id) AS images"],
  cols: certCols({ ship_id: { t: 'int', ref: ref('ships'), h: 'Ship', w: 12 } }),
  filters: { ship_id: { op: 'eq', cols: ['t.ship_id'] }, type_id: { op: 'eq', cols: ['t.type_id'] }, expiring: { op: 'expiring', cols: ['t.expire_date'] } },
};
exports.marine_certs = {
  table: 'marine_certs', module: 'certificates', title: 'Marine certificates', required: ['employee_id'],
  order: 'e.name, COALESCE(ct.sort_order, 999), t.sort_order, t.id',
  joinOrder: 'LEFT JOIN cert_types ct ON ct.id = t.type_id LEFT JOIN employees e ON e.id = t.employee_id',
  extraSelect: ["(SELECT GROUP_CONCAT(i.file ORDER BY i.sort_order, i.id SEPARATOR '|') FROM cert_images i WHERE i.marine_cert_id = t.id) AS images"],
  cols: certCols({ employee_id: { t: 'int', ref: ref('employees'), h: 'Marine', w: 18 } }),
  filters: {
    employee_id: { op: 'eq', cols: ['t.employee_id'] }, type_id: { op: 'eq', cols: ['t.type_id'] },
    ship_id: { op: 'sql', sql: 't.employee_id IN (SELECT id FROM employees WHERE ship_id = ?)' },
    transaction_id: { op: 'sql', sql: 't.employee_id IN (SELECT employee_id FROM transaction_crew WHERE transaction_id = ?)' },
    expiring: { op: 'expiring', cols: ['t.expire_date'] },
  },
};
