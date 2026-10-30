// npm run deps:check (T08-L0A-3). Rules live in scripts/deps/; DEPS_ROOT lets the tests apply the
// same rules to fixture trees.
module.exports = require('./scripts/deps/cruiser-config.cjs').config(
  process.env.DEPS_ROOT ?? 'apps/api/src',
);
