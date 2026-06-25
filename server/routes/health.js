// GET /health — the plugin polls this for the connection dot + icon count.
'use strict';

const express = require('express');
const codepoints = require('../lib/codepoints');
const repo = require('../lib/repository');

const router = express.Router();

router.get('/health', (req, res) => {
  let version = 0;
  try {
    version = codepoints.load()._meta.version || 0;
  } catch (e) {
    /* ignore */
  }
  res.json({ ok: true, version, iconCount: repo.count() });
});

module.exports = router;
