// Runs every *.test.js in its own process (a WebGL context per test) and reports a summary.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort();
let failed = 0;
for (const f of files) {
  console.log('\n== ' + f);
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit', timeout: 600000 });
  if (r.status !== 0) failed++;
}
console.log('\n' + (failed ? failed + ' test file(s) failed' : 'all ' + files.length + ' test files passed'));
process.exit(failed ? 1 : 0);
