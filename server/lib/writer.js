// Atomic publish into OUTPUT_DIR: write each artifact to a temp sibling then
// rename, so WordPress never reads a half-written font file.
'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');

function atomicCopy(srcPath, destPath) {
  const tmp = destPath + '.tmp-' + process.pid + '-' + Date.now();
  fs.copyFileSync(srcPath, tmp);
  fs.renameSync(tmp, destPath); // rename is atomic on the same filesystem
}

/**
 * Publish woff2 / ttf / css into OUTPUT_DIR.
 * @returns {string[]} the destination paths written
 */
function publish(built) {
  fs.mkdirSync(config.outputDir, { recursive: true });
  const targets = [
    [built.woff2, path.join(config.outputDir, config.fontName + '.woff2')],
    [built.ttf, path.join(config.outputDir, config.fontName + '.ttf')],
    [built.css, path.join(config.outputDir, config.fontName + '.css')]
  ];
  const written = [];
  for (const [src, dest] of targets) {
    atomicCopy(src, dest);
    written.push(dest);
  }
  return written;
}

function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    /* best effort */
  }
}

module.exports = { publish, cleanup, atomicCopy };
