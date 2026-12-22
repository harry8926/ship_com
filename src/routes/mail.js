// Internal mail between users of the site: inbox, sent, starred, trash, attachments, reply and forward.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const db = require('../db');
const { HttpError } = require('../http/error');
const { UPLOAD_DIR, wrap } = require('../http/shared');

const router = express.Router();
// files live in a dot-folder, which the public /uploads route never serves; they are sent only to sender and recipients
const MAIL_DIR = path.join(UPLOAD_DIR, '.mail');
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => { const d = path.join(MAIL_DIR, new Date().toISOString().slice(0, 7)); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + (path.extname(file.originalname) || '').toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10)),
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 10 },
});
const origName = (f) => Buffer.from(f.originalname, 'latin1').toString('utf8').slice(0, 250);
const ids = (v) => [...new Set(String(v || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))];

// my relation to a message: sender, recipient row, or nothing
async function access(id, uid) {
  const m = await db.one(`SELECT m.*, u.username sender_username, u.full_name sender_name FROM mail_messages m LEFT JOIN users u ON u.id = m.sender_id WHERE m.id = ?`, [id]);
  if (!m) throw new HttpError(404, 'Message not found');
  const r = await db.one('SELECT * FROM mail_recipients WHERE message_id = ? AND user_id = ?', [id, uid]);
  const isSender = m.sender_id === uid;
  if (!isSender && !r) throw new HttpError(404, 'Message not found');
  return { m, r, isSender };
}

// remove a message (and files nobody else uses) once every participant has deleted it for good
async function purge(id) {
  const m = await db.one('SELECT sender_state FROM mail_messages WHERE id = ?', [id]);
  if (!m || m.sender_state !== 2) return;
  const { n } = await db.one('SELECT COUNT(*) n FROM mail_recipients WHERE message_id = ? AND state < 2', [id]);
  if (n) return;
  const files = (await db.q('SELECT file FROM mail_attachments WHERE message_id = ?', [id])).map((a) => a.file);
  await db.q('DELETE FROM mail_messages WHERE id = ?', [id]);
  for (const f of files) {
    const { c } = await db.one('SELECT COUNT(*) c FROM mail_attachments WHERE file = ?', [f]);
    if (!c) fs.rm(path.join(MAIL_DIR, f), () => {});
  }
}

router.get('/mail/contacts', wrap(async (req, res) => {
  res.json(await db.q('SELECT id, username, full_name, photo, avatar FROM users WHERE active = 1 ORDER BY COALESCE(full_name, username)'));
}));

router.get('/mail/counts', wrap(async (req, res) => {
  const u = req.user.id;
  res.json(await db.one(`SELECT
      (SELECT COUNT(*) FROM mail_recipients WHERE user_id = ? AND state = 0 AND read_at IS NULL) unread,
      (SELECT COUNT(*) FROM mail_recipients WHERE user_id = ? AND state = 0) inbox,
      (SELECT COUNT(*) FROM mail_messages WHERE sender_id = ? AND sender_state = 0) sent,
      (SELECT COUNT(*) FROM mail_recipients WHERE user_id = ? AND state < 2 AND starred = 1)
        + (SELECT COUNT(*) FROM mail_messages WHERE sender_id = ? AND sender_state < 2 AND sender_starred = 1) starred,
      (SELECT COUNT(*) FROM mail_recipients WHERE user_id = ? AND state = 1)
        + (SELECT COUNT(*) FROM mail_messages WHERE sender_id = ? AND sender_state = 1) trash`, [u, u, u, u, u, u, u]));
}));

router.get('/mail', wrap(async (req, res) => {
  const u = req.user.id, box = req.query.box || 'inbox';
  const q = String(req.query.q || '').trim();
  const like = `%${q}%`;
  const search = q ? 'AND (m.subject LIKE ? OR m.body LIKE ? OR su.full_name LIKE ? OR su.username LIKE ?)' : '';
  const sp = q ? [like, like, like, like] : [];
  const cols = `m.id, m.subject, LEFT(m.body, 160) snippet, m.created_at, COALESCE(su.full_name, su.username, '(deleted user)') sender,
    (SELECT COUNT(*) FROM mail_attachments a WHERE a.message_id = m.id) att,
    (SELECT GROUP_CONCAT(COALESCE(ru.full_name, ru.username) ORDER BY rr.id SEPARATOR ', ') FROM mail_recipients rr JOIN users ru ON ru.id = rr.user_id WHERE rr.message_id = m.id AND rr.kind = 'to') recipients`;
  const inbox = (state, extra = '') => [`SELECT ${cols}, 'in' side, r.read_at IS NOT NULL is_read, r.starred FROM mail_recipients r JOIN mail_messages m ON m.id = r.message_id
      LEFT JOIN users su ON su.id = m.sender_id WHERE r.user_id = ? AND r.state ${state} ${extra} ${search}`, [u, ...sp]];
  const sent = (state, extra = '') => [`SELECT ${cols}, 'out' side, 1 is_read, m.sender_starred starred FROM mail_messages m
      LEFT JOIN users su ON su.id = m.sender_id WHERE m.sender_id = ? AND m.sender_state ${state} ${extra} ${search}`, [u, ...sp]];
  let parts;
  if (box === 'inbox') parts = [inbox('= 0')];
  else if (box === 'sent') parts = [sent('= 0')];
  else if (box === 'starred') parts = [inbox('< 2', 'AND r.starred = 1'), sent('< 2', 'AND m.sender_starred = 1')];
  else if (box === 'trash') parts = [inbox('= 1'), sent('= 1')];
  else throw new HttpError(400, 'Unknown mailbox');
  const sql = parts.map((p) => `(${p[0]})`).join(' UNION ALL ') + ' ORDER BY created_at DESC, id DESC LIMIT 300';
  res.json(await db.q(sql, parts.flatMap((p) => p[1])));
}));

router.get('/mail/:id(\\d+)', wrap(async (req, res) => {
  const u = req.user.id;
  const { m, r, isSender } = await access(req.params.id, u);
  if (r && !r.read_at) await db.q('UPDATE mail_recipients SET read_at = NOW() WHERE id = ?', [r.id]);
  const recipients = await db.q(`SELECT r.user_id, r.kind, r.read_at, u.username, u.full_name FROM mail_recipients r JOIN users u ON u.id = r.user_id
                                 WHERE r.message_id = ? ORDER BY r.kind DESC, r.id`, [m.id]);
  const attachments = await db.q('SELECT id, orig_name, size, mime FROM mail_attachments WHERE message_id = ? ORDER BY id', [m.id]);
  res.json({
    id: m.id, subject: m.subject, body: m.body, created_at: m.created_at, reply_to_id: m.reply_to_id,
    sender: { id: m.sender_id, username: m.sender_username, full_name: m.sender_name },
    // the sender sees who has read the message
    recipients: recipients.map((x) => ({ ...x, read_at: isSender ? x.read_at : undefined })),
    attachments, is_sender: isSender,
    starred: !!((r && r.starred) || (isSender && m.sender_starred)), state: r ? r.state : m.sender_state,
  });
}));

router.post('/mail', upload.array('files', 10), wrap(async (req, res) => {
  const files = req.files || [];
  const drop = () => files.forEach((f) => fs.rm(f.path, () => {}));
  try {
    const to = ids(req.body.to), cc = ids(req.body.cc).filter((x) => !to.includes(x));
    if (!to.length) throw new HttpError(400, 'Choose at least one recipient');
    const subject = String(req.body.subject || '').trim().slice(0, 250);
    const body = String(req.body.body || '').slice(0, 200000);
    if (!subject && !body.trim() && !files.length) throw new HttpError(400, 'The message is empty');
    const known = await db.q('SELECT id FROM users WHERE id IN (?) AND active = 1', [[...to, ...cc]]);
    if (known.length !== to.length + cc.length) throw new HttpError(400, 'A recipient does not exist or is not active');
    // forwarded attachments must come from a message this user can read
    let fwd = [];
    if (req.body.forward_id) {
      await access(Number(req.body.forward_id), req.user.id);
      const keep = ids(req.body.forward_att);
      fwd = (await db.q('SELECT id, file, orig_name, size, mime FROM mail_attachments WHERE message_id = ?', [Number(req.body.forward_id)]))
        .filter((a) => req.body.forward_att === undefined || keep.includes(a.id));
    }
    const replyTo = Number(req.body.reply_to_id) || null;
    if (replyTo) await access(replyTo, req.user.id);
    const id = await db.tx(async (c) => {
      const [r] = await c.query('INSERT INTO mail_messages (sender_id, subject, body, reply_to_id) VALUES (?,?,?,?)', [req.user.id, subject || '(no subject)', body, replyTo]);
      for (const uid of to) await c.query("INSERT INTO mail_recipients (message_id, user_id, kind) VALUES (?,?,'to')", [r.insertId, uid]);
      for (const uid of cc) await c.query("INSERT INTO mail_recipients (message_id, user_id, kind) VALUES (?,?,'cc')", [r.insertId, uid]);
      for (const f of files) {
        await c.query('INSERT INTO mail_attachments (message_id, file, orig_name, size, mime) VALUES (?,?,?,?,?)',
          [r.insertId, path.relative(MAIL_DIR, f.path).split(path.sep).join('/'), origName(f), f.size, f.mimetype]);
      }
      for (const a of fwd) await c.query('INSERT INTO mail_attachments (message_id, file, orig_name, size, mime) VALUES (?,?,?,?,?)', [r.insertId, a.file, a.orig_name, a.size, a.mime]);
      return r.insertId;
    });
    res.json({ ok: true, id });
  } catch (e) { drop(); throw e; }
}));

// my own flags: starred, read, state (0 = mailbox, 1 = trash, 2 = deleted for good)
router.put('/mail/:id(\\d+)', express.json(), wrap(async (req, res) => {
  const u = req.user.id;
  const { m, r, isSender } = await access(req.params.id, u);
  const b = req.body || {};
  const state = b.state === undefined ? undefined : Number(b.state);
  if (state !== undefined && ![0, 1, 2].includes(state)) throw new HttpError(400, 'bad state');
  if (r) {
    if (b.starred !== undefined) await db.q('UPDATE mail_recipients SET starred = ? WHERE id = ?', [b.starred ? 1 : 0, r.id]);
    if (b.read !== undefined) await db.q('UPDATE mail_recipients SET read_at = ? WHERE id = ?', [b.read ? new Date() : null, r.id]);
    if (state !== undefined) await db.q('UPDATE mail_recipients SET state = ? WHERE id = ?', [state, r.id]);
  }
  if (isSender) {
    if (b.starred !== undefined) await db.q('UPDATE mail_messages SET sender_starred = ? WHERE id = ?', [b.starred ? 1 : 0, m.id]);
    if (state !== undefined) await db.q('UPDATE mail_messages SET sender_state = ? WHERE id = ?', [state, m.id]);
  }
  if (state === 2) await purge(m.id);
  res.json({ ok: true });
}));

router.get('/mail/att/:id(\\d+)', wrap(async (req, res) => {
  const a = await db.one('SELECT * FROM mail_attachments WHERE id = ?', [req.params.id]);
  if (!a) throw new HttpError(404, 'Attachment not found');
  await access(a.message_id, req.user.id);
  const file = path.join(MAIL_DIR, a.file);
  if (!file.startsWith(MAIL_DIR + path.sep) || !fs.existsSync(file)) throw new HttpError(404, 'File is missing');
  const inline = req.query.inline === '1' && /^image\/(png|jpeg|gif|webp)$/.test(a.mime || '');
  if (inline) { res.type(a.mime); res.setHeader('Content-Disposition', 'inline'); return res.sendFile(file); }
  res.download(file, a.orig_name || 'attachment');
}));

module.exports = router;
