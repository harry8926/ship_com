const { makeForm, layout, HEAD_FILL } = require('./layout');
const { values } = require('./values');
const { crewCounts } = require('./data');
const { tons, num, fmtDate } = require('./format');

// China MSA – 国际航行船舶进口岸申请书 (application for entry into port)
function entryApplication(d, o, lang, doc) {
  const f = makeForm('cn');
  const v = values(d, o, 'cn');
  const c = crewCounts(d.crew);
  const pax = Number(o.passengers) || 0;
  const t = d.cargo.reduce((s, x) => { const n = tons(x.quantity, x.unit); return n === null ? s : s + n; }, 0);
  const cargoTons = t ? `${Math.round(t * 1000) / 1000}` : '';
  const dg = o.dangerous === '1' || o.dangerous === true;
  const people = (m, fem) => `男 M ${m}   女 F ${fem}`;
  const L2 = (cn, en) => [cn, '', en];
  const draft = [o.draft_fore && `前 Fore ${o.draft_fore} m`, o.draft_aft && `后 Aft ${o.draft_aft} m`].filter(Boolean).join('   ');
  return layout([
    f.title(doc.title, 'APPLICATION FOR ENTRY OF INTERNATIONAL SHIP INTO PORT'),
    f.boxes([
      [L2('船名（中文）', 'Name of ship (Chinese)'), o.name_cn || d.ship.spec.NAME_CN || '', 4], [L2('船名（英文）', 'Name of ship (English)'), v.shipName, 4],
      [L2('国籍', 'Nationality (flag)'), d.ship.flag, 2], ['callSign', d.ship.call_sign, 2],
    ]),
    f.boxes([[L2('船舶所有人', 'Shipowner'), d.ship.spec.OWNER, 6], ['imo', d.ship.imo, 3], [L2('船舶类型', 'Type of ship'), d.ship.spec.TYPE, 3]]),
    f.boxes([
      [L2('全长（米）', 'Length overall (m)'), num(d.ship.spec.LOA), 2], [L2('宽度（米）', 'Breadth (m)'), num(d.ship.spec.B), 2],
      [L2('船速（节）', 'Speed (kn)'), num(d.ship.spec.SPEED), 2], [L2('总吨位', 'Gross tonnage'), num(d.ship.spec.GT), 2],
      [L2('净吨位', 'Net tonnage'), num(d.ship.spec.NT), 2], [L2('载重吨', 'Deadweight (t)'), num(d.ship.spec.DWT), 2],
    ]),
    f.boxes([
      [L2('建造时间', 'Year of build'), num(d.ship.spec.BUILT), 3], [L2('水面以上最大高度（米）', 'Max. height above water (m)'), o.air_draft || num(d.ship.spec.AIR_DRAFT), 3],
      [L2('进口吃水', 'Arrival draft'), draft, 6],
    ]),
    f.boxes([
      [L2('出发港', 'Port of departure'), v.lastPort, 4], [L2('出发日期', 'Date of departure'), fmtDate(d.t.begin_date, 'cn'), 4],
      [L2('经过港口', 'Ports passed'), o.via || '', 4],
    ]),
    f.boxes([
      [L2('预到日期', 'Expected arrival'), fmtDate(o.eta || d.t.end_date, 'cn'), 4], [L2('预靠泊位', 'Expected berth'), o.berth || '', 4],
      [L2('抵达港', 'Port of arrival'), v.port, 4],
    ]),
    f.boxes([
      [L2('预离日期', 'Expected departure'), fmtDate(o.etd, 'cn'), 4], [L2('开往港口', 'Next port'), v.nextPort, 4],
      [L2('出口最大吃水（米）', 'Max. departure draft (m)'), o.draft_out || '', 4],
    ]),
    f.boxes([[L2('进口', 'Inbound'), '', 12, { fill: HEAD_FILL }]]),
    f.boxes([
      [L2('旅客总数', 'Passengers'), String(pax), 2], [L2('船员 中国籍', 'Crew – Chinese'), people(c.cn_m, c.cn_f), 3],
      [L2('船员 外国籍', 'Crew – foreign'), people(c.fo_m, c.fo_f), 3], [L2('船员总数', 'Crew total'), String(d.crew.length), 4],
    ]),
    f.boxes([
      [L2('载货名称', 'Cargo'), v.cargoText, 4], [L2('吨数', 'Tons'), cargoTons, 2],
      [L2('普通货物（吨）', 'General cargo (t)'), dg ? '0' : cargoTons, 3], [L2('危险货物（吨）', 'Dangerous goods (t)'), dg ? cargoTons : '0', 3],
    ]),
    f.boxes([[L2('出口（预计）', 'Outbound (expected)'), '', 12, { fill: HEAD_FILL }]]),
    f.boxes([
      [L2('预计旅客总数', 'Passengers'), '', 2], [L2('船员 中国籍', 'Crew – Chinese'), '男 M      女 F', 3],
      [L2('船员 外国籍', 'Crew – foreign'), '男 M      女 F', 3], [L2('预计载货', 'Cargo'), '', 4],
    ]),
    f.boxes([
      [L2('此致', 'To'), '海事局 Maritime Safety Administration\n海关 Customs\n边防检查站 Border Inspection Station', 6],
      [L2('核准机关盖章', 'Approving authority seal'), '', 6, { minLines: 2 }],
    ]),
    f.boxes([
      [L2('申请人（船长/代理人）签名', 'Applicant (master / agent)'), [v.master && `船长 Master: ${v.master}`, o.agent && `代理 Agent: ${o.agent}`].filter(Boolean).join('\n'), 8, { minLines: 1 }],
      ['signDate', v.sign, 4],
    ]),
  ]);
}

module.exports = { entryApplication };
