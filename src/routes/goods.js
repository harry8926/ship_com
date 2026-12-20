const express = require('express');
const db = require('../db');
const { can } = require('../auth');
const { wrap } = require('../http/shared');

const router = express.Router();

// goods suggestions
// the goods most like the typed text (name, standard or price), for the name cells of Materials and Sailing.
// Every word must match the name, the standard or the beginning of the price.
const canGoods = (req, res, next) =>
  ['goods', 'materials', 'sailing'].some((m) => can(req.user, m)) ? next() : res.status(403).json({ error: 'No privilege' });

router.get('/goods/search', canGoods, wrap(async (req, res) => {
  const text = String(req.query.q || '').trim().slice(0, 100);
  const limit = Math.min(Math.max(Number(req.query.limit) || 5, 1), 20);
  const words = text.split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return res.json([]);

  const where = [];
  const params = [];
  for (const w of words) {
    const price = w.replace(/,/g, '');
    where.push("(g.name LIKE ? OR g.standard LIKE ? OR CAST(g.price AS CHAR) LIKE ?)");
    params.push(`%${w}%`, `%${w}%`, `${price}%`);
  }
  // best first: same name, name starting with the text, name containing it, then standard
  const rank = `(g.name = ?) * 100 + (g.name LIKE ?) * 50 + (g.name LIKE ?) * 20 + (g.standard LIKE ?) * 10`;
  const rows = await db.q(
    `SELECT g.id, g.name, g.standard, g.unit, g.price, c.name category
     FROM goods g LEFT JOIN goods_categories c ON c.id = g.category_id
     WHERE ${where.join(' AND ')}
     ORDER BY ${rank} DESC, g.name, g.standard
     LIMIT ${limit}`,
    [...params, text, `${text}%`, `%${text}%`, `%${text}%`],
  );
  res.json(rows);
}));

module.exports = router;
