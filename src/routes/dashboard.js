const express = require('express');
const db = require('../db');
const { can } = require('../auth');
const { wrap } = require('../http/shared');
const { latestStates } = require('../services/positions');

const router = express.Router();

// certificates that are expired or expire within `days` days
function expiring(days) {
  return db.q(`SELECT 'ship' kind, c.id, s.name owner, s.id ship_id, COALESCE(c.name, ct.name) cert, ct.name type_name, c.expire_date, DATEDIFF(c.expire_date, CURDATE()) days_left
        FROM ship_certs c JOIN ships s ON s.id = c.ship_id LEFT JOIN cert_types ct ON ct.id = c.type_id
        WHERE c.expire_date IS NOT NULL AND c.expire_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)
      UNION ALL
      SELECT 'marine', c.id, e.name, e.ship_id, COALESCE(c.name, ct.name), ct.name, c.expire_date, DATEDIFF(c.expire_date, CURDATE())
        FROM marine_certs c JOIN employees e ON e.id = c.employee_id LEFT JOIN cert_types ct ON ct.id = c.type_id
        WHERE c.expire_date IS NOT NULL AND c.expire_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)
      ORDER BY expire_date`, [days, days]);
}

// light status for the desktop client's tray: unread mail and certificate alarms of the logged-in user
router.get('/notify', wrap(async (req, res) => {
  const u = req.user;
  const mail = await db.q(`SELECT m.id, m.subject, m.created_at, COALESCE(su.full_name, su.username, '') sender
      FROM mail_recipients r JOIN mail_messages m ON m.id = r.message_id LEFT JOIN users su ON su.id = m.sender_id
      WHERE r.user_id = ? AND r.state = 0 AND r.read_at IS NULL ORDER BY m.created_at DESC, m.id DESC LIMIT 20`, [u.id]);
  const { unread } = await db.one('SELECT COUNT(*) unread FROM mail_recipients WHERE user_id = ? AND state = 0 AND read_at IS NULL', [u.id]);
  let certs = null;
  if (can(u, 'certificates')) {
    const rows = await expiring(30);
    certs = { expired: rows.filter((x) => x.days_left < 0).length, soon: rows.filter((x) => x.days_left >= 0).length,
      items: rows.slice(0, 10).map((x) => ({ kind: x.kind, owner: x.owner, cert: x.cert, expire_date: x.expire_date, days_left: x.days_left })) };
  }
  res.json({ user: u.full_name || u.username, mail: { unread, latest: mail }, certs });
}));

router.get('/dashboard', wrap(async (req, res) => {
  const u = req.user, out = {};
  const year = Number(req.query.year) || new Date().getFullYear();
  out.year = year;
  if (can(u, 'sailing')) {
    out.current = await db.q(`SELECT t.id, t.sailing_no, t.status, t.begin_date, t.end_date, t.origin, t.destination, s.name ship,
        (SELECT COALESCE(SUM(CASE WHEN direction='in' THEN cash ELSE -cash END),0) FROM transaction_items i WHERE i.transaction_id = t.id)
        - (SELECT COALESCE(SUM(amount),0) FROM transaction_crew c WHERE c.transaction_id = t.id)
        + (SELECT COALESCE(SUM(CASE WHEN direction='in' THEN cash ELSE -cash END),0) FROM fees f WHERE f.transaction_id = t.id) profit
      FROM transactions t JOIN ships s ON s.id = t.ship_id
      WHERE t.status <> 'finished' OR t.end_date >= CURDATE() ORDER BY t.begin_date DESC LIMIT 20`);
    out.profits = await db.q(`SELECT s.id, s.name ship, COUNT(DISTINCT t.id) sailings,
        COALESCE(SUM(x.income),0) income, COALESCE(SUM(x.expense),0) expense, COALESCE(SUM(x.salary),0) salary, COALESCE(SUM(x.fees),0) fees,
        COALESCE(SUM(x.income - x.expense - x.salary - x.fees),0) profit
      FROM ships s LEFT JOIN transactions t ON t.ship_id = s.id AND t.year = ?
      LEFT JOIN (SELECT t2.id,
          (SELECT COALESCE(SUM(cash),0) FROM transaction_items WHERE transaction_id = t2.id AND direction = 'in') income,
          (SELECT COALESCE(SUM(cash),0) FROM transaction_items WHERE transaction_id = t2.id AND direction = 'out') expense,
          (SELECT COALESCE(SUM(amount),0) FROM transaction_crew WHERE transaction_id = t2.id) salary,
          (SELECT COALESCE(SUM(CASE WHEN direction='out' THEN cash ELSE -cash END),0) FROM fees WHERE transaction_id = t2.id) fees
        FROM transactions t2 WHERE t2.year = ?) x ON x.id = t.id
      GROUP BY s.id, s.name ORDER BY s.sort_order, s.id`, [year, year]);
  }
  if (can(u, 'fees')) {
    out.balances = await db.q(`SELECT ft.id, ft.name, ft.opening_balance,
        COALESCE(SUM(CASE WHEN f.direction='in' THEN f.cash END),0) cash_in, COALESCE(SUM(CASE WHEN f.direction='out' THEN f.cash END),0) cash_out,
        ft.opening_balance + COALESCE(SUM(CASE WHEN f.direction='in' THEN f.cash ELSE -f.cash END),0) balance
      FROM fee_types ft LEFT JOIN fees f ON f.fee_type_id = ft.id AND (ft.balance_date IS NULL OR f.fee_date >= ft.balance_date)
      GROUP BY ft.id ORDER BY ft.sort_order, ft.id`);
  }
  if (can(u, 'ships')) { out.states = await latestStates(); }
  if (can(u, 'certificates')) out.expiring = await expiring(Number(req.query.days) || 30);
  if (can(u, 'tax')) {
    out.tax = await db.one(`SELECT (SELECT COALESCE(SUM(planned_cash),0) FROM tax_plans WHERE plan_year = ?) planned,
                                   (SELECT COALESCE(SUM(cash),0) FROM tax_payments WHERE YEAR(pay_date) = ?) paid`, [year, year]);
  }
  res.json(out);
}));

module.exports = router;
