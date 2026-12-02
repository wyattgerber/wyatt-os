// Loads a SuiteScript AMD module (define([...], factory)) in Node. Dependencies are supplied by the caller:
// relative './x' paths resolve to sibling files, N/ modules must be passed in `stubs`.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'src', 'FileCabinet', 'SuiteScripts', 'JEBuilder');

function load(name, stubs = {}, cache = {}) {
  name = name.replace(/^\.\//, '').replace(/\.js$/, '');
  if (cache[name]) return cache[name];
  const code = fs.readFileSync(path.join(DIR, name + '.js'), 'utf8');
  let captured;
  const define = (deps, factory) => { captured = { deps, factory }; };
  new Function('define', `${code}\n//# sourceURL=${name}`)(define); // same realm, so deepStrictEqual works
  const args = captured.deps.map((d) => (d in stubs ? stubs[d] : d.startsWith('./') ? load(d, stubs, cache) : (() => { throw new Error(`No stub for ${d}`); })()));
  cache[name] = captured.factory(...args);
  return cache[name];
}

module.exports = { load, DIR };
