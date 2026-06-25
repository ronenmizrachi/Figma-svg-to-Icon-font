// Content-hash cache busting. The hash is derived from the woff2 bytes, so the
// ?v= token changes only when the font actually changes. Rewrites the CSS in
// place to append ?v=<hash> to every font url().
'use strict';

const fs = require('fs');
const crypto = require('crypto');

function hashFile(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
}

// Normalizes the query on every font url() to ?v=<hash>. This strips any hash
// fantasticon added itself, so our content hash is the single source of truth.
function stampCss(cssPath, hash) {
  let css = fs.readFileSync(cssPath, 'utf8');
  css = css.replace(
    /url\(\s*(['"]?)([^'")?]+\.(?:woff2|ttf))(?:\?[^'")]*)?\1\s*\)/gi,
    'url($1$2?v=' + hash + '$1)'
  );
  fs.writeFileSync(cssPath, css, 'utf8');
  return css;
}

module.exports = { hashFile, stampCss };
