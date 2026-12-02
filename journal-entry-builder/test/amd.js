// Loads the one-file Suitelet (define([...], factory)) in Node with stand-ins for its N/ modules.
// The file hands its internals to JEB_TEST, a hook that only exists here (in NetSuite it is undefined).
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'src', 'FileCabinet', 'SuiteScripts', 'JEBuilder', 'jeb_sl.js');
const N_MODULES = ['N/ui/serverWidget', 'N/file', 'N/runtime', 'N/crypto', 'N/encode', 'N/log', 'N/query', 'N/record', 'N/search', 'N/url', 'N/format'];

/** Returns { suitelet: { onRequest }, lib: { CONFIG, core, lookup, jebPost, jebParse, jebPage, PAGE_HTML } }. */
function loadSuitelet(stubs = {}) {
  const code = fs.readFileSync(FILE, 'utf8');
  let captured;
  const define = (deps, factory) => { captured = { deps, factory }; };
  const hook = {};
  new Function('define', 'JEB_TEST', `${code}\n//# sourceURL=jeb_sl.js`)(define, hook); // same realm: deepStrictEqual works
  const args = captured.deps.map((d) => (d in stubs ? stubs[d] : {})); // unstubbed modules: empty objects
  const suitelet = captured.factory(...args);
  return { suitelet, lib: hook.lib, deps: captured.deps };
}

module.exports = { loadSuitelet, FILE, N_MODULES };
