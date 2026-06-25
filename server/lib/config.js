// Central configuration, loaded once from .env (with sane defaults).
'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const SERVER_DIR = path.join(__dirname, '..');
const STATE_DIR = path.join(SERVER_DIR, 'state');

function bool(v, dflt) {
  if (v === undefined) return dflt;
  return String(v).toLowerCase() === 'true';
}

const config = {
  port: parseInt(process.env.PORT, 10) || 6543,
  outputDir: process.env.OUTPUT_DIR || path.join(SERVER_DIR, '..', 'dist'),
  puaStart: parseInt(process.env.PUA_START, 10) || 0xe000,
  strictViewBox: bool(process.env.STRICT_VIEWBOX, true),
  failFast: bool(process.env.FAIL_FAST, true),
  classPrefix: process.env.CLASS_PREFIX || 'icon',
  fontName: process.env.FONT_NAME || 'icons',

  // Internal paths — the repository (source of truth).
  serverDir: SERVER_DIR,
  stateDir: STATE_DIR,
  svgDir: path.join(STATE_DIR, 'svg'),
  codepointsFile: path.join(STATE_DIR, 'codepoints.json'),
  codepointsBak: path.join(STATE_DIR, 'codepoints.json.bak'),

  // Required canonical viewBox.
  requiredViewBox: '0 0 24 24'
};

module.exports = config;
