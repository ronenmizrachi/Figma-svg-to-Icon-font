// Icon Font Builder — local service bootstrap.
'use strict';

const express = require('express');
const cors = require('cors');
const config = require('./lib/config');
const repo = require('./lib/repository');
const codepoints = require('./lib/codepoints');

const app = express();

// Figma plugin UI runs in a null-origin sandbox; allow it (localhost only).
app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use('/', require('./routes/health'));
app.use('/', require('./routes/build'));

// Ensure the repository + ledger exist on first run.
repo.ensureDir();
try {
  require('fs').accessSync(config.codepointsFile);
} catch (e) {
  codepoints.save(codepoints.emptyMap());
}

app.listen(config.port, () => {
  console.log('Icon Font Builder running:');
  console.log('  port:      ' + config.port);
  console.log('  output:    ' + config.outputDir);
  console.log('  store:     ' + config.svgDir);
  console.log('  viewBox:   ' + (config.strictViewBox ? 'strict ' + config.requiredViewBox : 'unenforced'));
  console.log('  failFast:  ' + config.failFast);
  console.log('  icons:     ' + repo.count());
});
