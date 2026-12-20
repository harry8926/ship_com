const express = require('express');
const { can } = require('../auth');
const { wrap } = require('../http/shared');
const { latestStates, tracks } = require('../services/positions');

const router = express.Router();

const shipsOrSailing = (req, res, next) => (can(req.user, 'ships') || can(req.user, 'sailing') ? next() : res.status(403).json({ error: 'No view privilege for ships' }));
router.get('/ships/latest', shipsOrSailing, wrap(async (req, res) => res.json(await latestStates())));
router.get('/ships/tracks', shipsOrSailing,
  wrap(async (req, res) => res.json(await tracks(Number(req.query.transaction_id) || null))));

module.exports = router;
