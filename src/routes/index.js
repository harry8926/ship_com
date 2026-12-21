// Authenticated API routes, mounted under /api by server.js.
const router = require('express').Router();

router.use(require('./lookups'));
router.use(require('./tables'));
router.use(require('./goods'));
router.use(require('./uploads'));
router.use(require('./users'));
router.use(require('./sailing'));
router.use(require('./certificates'));
router.use(require('./materials'));
router.use('/materials/tickets', require('./material-tickets'));
router.use(require('./material-analysis'));
router.use(require('./ships'));
router.use(require('./dashboard'));
router.use(require('./mail'));

module.exports = router;
