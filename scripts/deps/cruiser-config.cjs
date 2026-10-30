// dependency-cruiser rules for the api (data-model §6A, PoC-7): no cycles, L0 depends on no module,
// a module imports another only through its public index.ts and only along an allowed edge.
const { MODULE_DIRS, allowed } = require('./modules.cjs');

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** @param {string} root api source root, e.g. `apps/api/src` */
function config(root) {
  const dir = (m) => `^${esc(root)}/${esc(MODULE_DIRS[m])}/`;
  const modules = Object.keys(MODULE_DIRS);
  const forbidden = [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ];
  for (const from of modules) {
    const banned = modules.filter((to) => !allowed(from, to));
    if (banned.length) {
      forbidden.push({
        name: `layer-${from}`,
        comment: `${from} may not depend on ${banned.join(', ')} (data-model §6A)`,
        severity: 'error',
        from: { path: dir(from) },
        to: { path: `(${banned.map(dir).join('|')})` },
      });
    }
    // Inside another module only index.ts is public.
    const others = modules.filter((to) => to !== from);
    forbidden.push({
      name: `public-api-${from}`,
      comment: `${from} imports other modules only through their index.ts`,
      severity: 'error',
      from: { path: dir(from) },
      to: {
        path: `(${others.map(dir).join('|')})`,
        pathNot: `(${others.map((m) => `${dir(m)}index[.]ts$`).join('|')})`,
      },
    });
  }
  return {
    forbidden,
    options: {
      doNotFollow: { path: 'node_modules' },
      exclude: { path: '[.](test|spec)[.]ts$' },
      // Imports are relative paths, so no tsconfig is needed to resolve them.
      tsPreCompilationDeps: true,
    },
  };
}

module.exports = { config };
