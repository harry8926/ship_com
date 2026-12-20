import { Util } from '../core/util.js';

// date helpers (local time, ISO strings)
const { localDateISO: iso } = Util;
const parse = (s) => new Date(String(s).replace(' ', 'T'));
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dateOf = (s) => String(s || '').slice(0, 10);
const timeOf = (s) => String(s || '').slice(11, 16);

export { iso, parse, addDays, dateOf, timeOf };
