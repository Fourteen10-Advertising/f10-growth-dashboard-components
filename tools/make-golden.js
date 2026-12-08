#!/usr/bin/env node
/**
 * Writes the golden snapshot that test/defaults.test.js compares against.
 *
 *   node tools/make-golden.js <dir-with-release-files> [out.json]
 *
 * <dir> holds f10-growth-core.js and f10-growth-shell.js from the release the
 * snapshot should describe, for example extracted with
 *   git show v0.10.0:f10-growth-core.js > /tmp/v0.10.0/f10-growth-core.js
 *   git show v0.10.0:f10-growth-shell.js > /tmp/v0.10.0/f10-growth-shell.js
 * Default output: test/fixtures/golden-v0.10.0.json. Regenerate only when a
 * release deliberately changes default output, and say so in its notes.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { runAll } = require('../test/helpers/scenarios');

const srcDir = process.argv[2];
if (!srcDir) { console.error('usage: node tools/make-golden.js <dir-with-release-files> [out.json]'); process.exit(2); }
const out = process.argv[3] || path.join(__dirname, '..', 'test', 'fixtures', 'golden-v0.10.0.json');

runAll(path.resolve(srcDir)).then((snap) => {
  fs.writeFileSync(out, JSON.stringify(snap, null, 2) + '\n');
  console.log('wrote', Object.keys(snap).length, 'snapshots to', out);
}).catch((e) => { console.error(e); process.exit(1); });
