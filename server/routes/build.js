// POST /build — { icons: [{ name, svg }] } -> upsert + recompile full font.
'use strict';

const express = require('express');
const pipeline = require('../lib/pipeline');

const router = express.Router();

router.post('/build', async (req, res) => {
  const icons = req.body && req.body.icons;
  if (!Array.isArray(icons)) {
    return res.status(400).json({ ok: false, error: 'Body must be { icons: [...] }.' });
  }

  try {
    const report = await pipeline.build(icons);
    res.json(report);
  } catch (err) {
    res.status(err.status || 500).json({
      ok: false,
      error: err.message,
      warnings: err.warnings || []
    });
  }
});

module.exports = router;
