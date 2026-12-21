const express = require('express');
const sports = require('../lib/sports');

const router = express.Router();

/* GET /api/sports/live — cricket + football match cards (scores only, no stream) */
router.get('/live', async (req, res) => {
  try {
    const data = await sports.liveScores();
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: 'sports_failed', detail: err.message, causes: err.causes || [] });
  }
});

module.exports = router;
