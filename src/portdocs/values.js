const { fmtDate, daysBetween } = require('./format');

// the documents
function values(d, o, lang) {
  const { t, ship } = d;
  const dirDate = o.direction === 'departure' ? (o.etd || t.end_date) : (o.eta || t.end_date);
  return {
    shipName: ship.name || '',
    shipType: [ship.name, ship.spec.TYPE].filter(Boolean).join(' / '),
    port: o.port || t.destination || '',
    dateTime: fmtDate(dirDate, lang),
    date: fmtDate(String(dirDate || '').slice(0, 10), lang),
    lastPort: o.last_port || t.origin || '',
    nextPort: o.next_port || '',
    lastNext: [o.last_port || t.origin, o.next_port].filter(Boolean).join(' / '),
    master: o.master || d.master || '',
    registry: [ship.port_of_registry, o.registry_date, o.registry_no].filter(Boolean).join(', '),
    voyage: o.route || [o.last_port || t.origin, o.via, o.port || t.destination, o.next_port].filter(Boolean).join(' → '),
    cargoText: o.cargo || t.cargo || d.cargo.map((c) => c.name).join(', '),
    persons: d.crew.length + (Number(o.passengers) || 0),
    stay: (() => {
      const n = daysBetween(o.eta, o.etd);
      if (n === null) return '';
      return lang === 'cn' ? `${n} 天 days` : `${n} сут. / days`;
    })(),
    sign: fmtDate(o.sign_date, lang),
  };
}

function signRow(f, v, no) {
  return f.boxes([['sign', v.master, 8, { no, minLines: 1 }], ['signDate', v.sign, 4]]);
}

module.exports = { values, signRow };
