// Orchestrates one build. Single-flight: concurrent builds are serialized so
// two requests can never corrupt the store or codepoint ledger.
'use strict';

const config = require('./config');
const { sanitize } = require('./sanitize');
const repo = require('./repository');
const codepoints = require('./codepoints');
const { compile } = require('./compile');
const version = require('./version');
const writer = require('./writer');

let chain = Promise.resolve(); // serialization queue

function runExclusive(fn) {
  const result = chain.then(fn, fn);
  // keep the chain alive regardless of success/failure, but swallow here
  chain = result.then(() => {}, () => {});
  return result;
}

/**
 * @param {{name:string, svg:string}[]} incoming
 * @returns full build report
 */
function build(incoming) {
  return runExclusive(() => doBuild(incoming));
}

async function doBuild(incoming) {
  if (!Array.isArray(incoming) || incoming.length === 0) {
    const e = new Error('No icons in payload.');
    e.status = 400;
    throw e;
  }

  // 1. Sanitize + strict viewBox validation (no writes yet).
  const clean = [];
  const warnings = [];
  const errors = [];

  for (const item of incoming) {
    try {
      const r = sanitize(item.name, item.svg);
      clean.push(r);
      if (r.warnings && r.warnings.length) warnings.push(...r.warnings);
    } catch (err) {
      errors.push({ icon: err.icon || item.name, msg: err.message });
    }
  }

  // 2. Fail-fast: one bad icon aborts the whole build, nothing is written.
  if (config.failFast && errors.length) {
    const e = new Error(
      'Build aborted — ' + errors.length + ' icon(s) failed validation. Nothing was written.'
    );
    e.status = 422;
    e.warnings = errors;
    throw e;
  }

  if (clean.length === 0) {
    const e = new Error('No valid icons to compile.');
    e.status = 422;
    e.warnings = errors;
    throw e;
  }

  // Dedupe slugs within this payload (last one wins) — backstop for the plugin check.
  const bySlug = new Map();
  for (const c of clean) bySlug.set(c.slug, c);

  // 3. Back up the ledger before any mutation.
  codepoints.backup();

  // 4. Upsert cleaned SVGs into the repository.
  const added = [];
  const updated = [];
  for (const c of bySlug.values()) {
    const op = repo.upsert(c.slug, c.svg);
    (op === 'added' ? added : updated).push(c.slug);
  }

  // 5. Assign codepoints (new slugs only) and persist the ledger.
  const allSlugs = repo.listSlugs();
  const map = codepoints.load();
  codepoints.assign(map, allSlugs);
  map._meta.version += 1;
  codepoints.save(map);

  // 6. Compile the FULL store.
  const compilerMap = codepoints.asCompilerMap(map, allSlugs);
  const built = await compile(config.svgDir, compilerMap);

  try {
    // 7. Version via content hash, stamp the CSS.
    const hash = version.hashFile(built.woff2);
    version.stampCss(built.css, hash);

    // 8. Atomic publish into OUTPUT_DIR.
    writer.publish(built);

    return {
      ok: true,
      version: map._meta.version,
      hash,
      added: added.sort(),
      updated: updated.sort(),
      warnings: warnings.concat(errors),
      iconCount: allSlugs.length,
      css: config.fontName + '.css?v=' + hash,
      outputDir: config.outputDir
    };
  } finally {
    writer.cleanup(built.dir);
  }
}

module.exports = { build };
