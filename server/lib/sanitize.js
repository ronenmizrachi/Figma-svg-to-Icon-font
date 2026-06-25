// Turns a raw Figma SVG + layer name into a clean { slug, svg } pair, or a
// hard error. Strips Figma junk and enforces the strict 0 0 24 24 viewBox.
'use strict';

const { optimize } = require('svgo');
const config = require('./config');

// --- name -> slug -----------------------------------------------------------
function slugify(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[\s/]+/g, '-')        // spaces and slashes -> dash
    .replace(/[^a-z0-9-]/g, '')     // drop anything else
    .replace(/-+/g, '-')            // collapse repeats
    .replace(/^-|-$/g, '');         // trim leading/trailing dash
}

// --- SVGO config: aggressive cleanup, but KEEP the viewBox ------------------
const SVGO_CONFIG = {
  multipass: true,
  plugins: [
    {
      name: 'preset-default',
      params: {
        overrides: {
          removeViewBox: false,        // we depend on the viewBox
          cleanupIds: true,
          inlineStyles: { onlyMatchedOnce: false },
          convertPathData: { floatPrecision: 3 },
          mergePaths: true
        }
      }
    },
    'removeDimensions',                // strip width/height -> rely on viewBox
    'convertStyleToAttrs',
    { name: 'convertTransform', params: {} },
    'removeXMLNS'                      // not needed inside the font pipeline
  ]
};

function extractViewBox(svg) {
  const m = svg.match(/viewBox\s*=\s*["']([^"']+)["']/i);
  if (!m) return null;
  return m[1].trim().replace(/\s+/g, ' ');
}

// Heuristic: more than one distinct, non-"none" fill colour => multicolour.
function looksMultiColor(svg) {
  const fills = (svg.match(/fill\s*=\s*["']([^"']+)["']/gi) || [])
    .map((s) => s.replace(/.*["']([^"']+)["']/, '$1').toLowerCase())
    .filter((c) => c && c !== 'none' && c !== 'currentcolor');
  return new Set(fills).size > 1;
}

function looksStrokeBased(svg) {
  return /stroke-width/i.test(svg) && /fill\s*=\s*["']none["']/i.test(svg);
}

/**
 * @returns {{ slug, svg, warnings: string[] }} on success
 * @throws  {Error} with .icon set, on hard rejection (strict viewBox)
 */
function sanitize(name, rawSvg) {
  const slug = slugify(name);
  if (!slug) {
    const e = new Error('Name "' + name + '" produced an empty slug.');
    e.icon = name;
    throw e;
  }

  let optimized;
  try {
    optimized = optimize(rawSvg, SVGO_CONFIG).data;
  } catch (err) {
    const e = new Error('SVGO failed: ' + err.message);
    e.icon = slug;
    throw e;
  }

  const warnings = [];
  const vb = extractViewBox(optimized);

  if (config.strictViewBox) {
    if (vb !== config.requiredViewBox) {
      const e = new Error(
        'viewBox "' + (vb || 'missing') + '" ≠ "' + config.requiredViewBox +
        '". Draw the icon inside a 24×24 frame.'
      );
      e.icon = slug;
      throw e;
    }
  } else if (vb !== config.requiredViewBox) {
    warnings.push({ icon: slug, msg: 'viewBox ' + (vb || 'missing') + ' (not enforced)' });
  }

  if (looksMultiColor(optimized)) {
    warnings.push({ icon: slug, msg: 'multiple fill colours — icon fonts are monochrome' });
  }
  if (looksStrokeBased(optimized)) {
    warnings.push({ icon: slug, msg: 'stroke-based — outline strokes in Figma for correct glyphs' });
  }

  return { slug, svg: optimized, warnings };
}

module.exports = { sanitize, slugify };
