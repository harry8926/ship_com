// Declarative table resources. One definition drives list/search, bulk save, xlsx and docx export.
// Column types: str, text, int, num, date, datetime, bool, enum.  ref = lookup table for labels in exports.
const resources = {
  ...require('./people-and-ships'),
  ...require('./settings'),
  ...require('./sailing'),
  ...require('./certificates'),
  ...require('./finance'),
  ...require('./materials'),
  ...require('./fleet'),
  ...require('./calendar'),
  ...require('./goods'),
};

for (const [name, resource] of Object.entries(resources)) resource.name = name;
module.exports = resources;
