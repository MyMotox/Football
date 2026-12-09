/* ===========================================================
   Vercel serverless function — catch-all pour /api/*
   Les fichiers statiques (index.html, css/, js/) sont servis
   automatiquement par Vercel depuis la racine du repo.
   =========================================================== */

const { handle } = require('../lib/handler');

const handler = async (req, res) => handle(req, res);

// Augmente le timeout par défaut (10s) — utile pour les appels OpenAI longs.
module.exports = handler;
module.exports.config = { maxDuration: 30 };
