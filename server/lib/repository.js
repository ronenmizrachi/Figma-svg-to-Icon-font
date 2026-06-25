// The repository: state/svg/ holds every cleaned SVG, one file per slug.
// upsert() writes/overwrites; readAll() is what the compiler consumes so the
// font is always the COMPLETE set regardless of how small the payload was.
'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');

function ensureDir() {
  fs.mkdirSync(config.svgDir, { recursive: true });
}

function svgPath(slug) {
  return path.join(config.svgDir, slug + '.svg');
}

// Write (or overwrite) one icon. Returns 'added' | 'updated'.
function upsert(slug, svg) {
  ensureDir();
  const p = svgPath(slug);
  const existed = fs.existsSync(p);
  fs.writeFileSync(p, svg, 'utf8');
  return existed ? 'updated' : 'added';
}

// All slugs currently in the store.
function listSlugs() {
  ensureDir();
  return fs
    .readdirSync(config.svgDir)
    .filter((f) => f.toLowerCase().endsWith('.svg'))
    .map((f) => f.replace(/\.svg$/i, ''))
    .sort();
}

function count() {
  return listSlugs().length;
}

module.exports = { ensureDir, svgPath, upsert, listSlugs, count };
