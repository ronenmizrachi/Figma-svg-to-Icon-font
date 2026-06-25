// Compiles the FULL svg store into woff2/ttf/css using fantasticon, with our
// codepoint map passed IN (fantasticon never auto-assigns). Writes to a temp
// build dir; the caller versions + atomically moves the result.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { generateFonts } = require('fantasticon');
const config = require('./config');

/**
 * @param {string} inputDir   directory of cleaned svgs (the store)
 * @param {object} codepoints { slug: number } for every slug in inputDir
 * @returns {Promise<{ dir, woff2, ttf, css }>}  temp build dir + file paths
 */
async function compile(inputDir, codepoints) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iconfont-'));

  await generateFonts({
    inputDir,
    outputDir: dir,
    name: config.fontName,
    fontTypes: ['woff2', 'ttf'],
    assetTypes: ['css'],
    prefix: config.classPrefix,
    tag: 'i',
    normalize: true,
    codepoints,
    formatOptions: { woff2: {}, ttf: {} }
  });

  return {
    dir,
    woff2: path.join(dir, config.fontName + '.woff2'),
    ttf: path.join(dir, config.fontName + '.ttf'),
    css: path.join(dir, config.fontName + '.css')
  };
}

module.exports = { compile };
