// Codepoint ledger: slug -> permanent Unicode PUA codepoint.
// Assign-only. A codepoint is NEVER reassigned and nextFree only increments,
// so existing icons keep their unicode across rebuilds (backward compatible).
'use strict';

const fs = require('fs');
const config = require('./config');

function emptyMap() {
  return {
    _meta: { pua_start: config.puaStart, nextFree: config.puaStart, version: 0 },
    icons: {}
  };
}

function load() {
  try {
    const raw = fs.readFileSync(config.codepointsFile, 'utf8');
    const map = JSON.parse(raw);
    if (!map._meta) map._meta = emptyMap()._meta;
    if (!map.icons) map.icons = {};
    if (typeof map._meta.nextFree !== 'number') map._meta.nextFree = config.puaStart;
    if (typeof map._meta.pua_start !== 'number') map._meta.pua_start = config.puaStart;
    if (typeof map._meta.version !== 'number') map._meta.version = 0;
    return map;
  } catch (e) {
    return emptyMap();
  }
}

// Write current map to .bak before any mutation, so a crash is recoverable.
function backup() {
  try {
    if (fs.existsSync(config.codepointsFile)) {
      fs.copyFileSync(config.codepointsFile, config.codepointsBak);
    }
  } catch (e) {
    /* best effort */
  }
}

function save(map) {
  fs.writeFileSync(config.codepointsFile, JSON.stringify(map, null, 2) + '\n', 'utf8');
}

/**
 * Ensure every slug has a codepoint. Existing slugs are untouched; new slugs
 * get the next free value. Returns { map, assignedNew: string[] }.
 */
function assign(map, slugs) {
  const assignedNew = [];
  for (const slug of slugs) {
    if (typeof map.icons[slug] !== 'number') {
      map.icons[slug] = map._meta.nextFree;
      map._meta.nextFree += 1;
      assignedNew.push(slug);
    }
  }
  return { map, assignedNew };
}

// fantasticon expects { slug: number } over ALL slugs in the store.
function asCompilerMap(map, slugs) {
  const out = {};
  for (const slug of slugs) {
    if (typeof map.icons[slug] === 'number') out[slug] = map.icons[slug];
  }
  return out;
}

module.exports = { load, save, backup, assign, asCompilerMap, emptyMap };
