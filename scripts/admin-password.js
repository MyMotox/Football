#!/usr/bin/env node
/* ===========================================================
   Génère le mot de passe ADMIN (page stats / modération) et les
   deux valeurs à coller dans Vercel → Settings → Environment Variables :
     STATS_AUTH_SALT  et  STATS_AUTH_HASH
   Le mot de passe en clair n'est écrit nulle part : il s'affiche
   une seule fois ici, garde-le dans ton gestionnaire de mots de passe.

   Usage :
     node scripts/admin-password.js            → mot de passe aléatoire fort
     node scripts/admin-password.js "MonMdp…"  → ton propre mot de passe (16+ caractères)
   =========================================================== */
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
function randomPassword(len = 24) {
  let out = '';
  while (out.length < len) {
    for (const b of crypto.randomBytes(len)) {
      if (b < 256 - (256 % ALPHABET.length) && out.length < len) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return out.match(/.{1,6}/g).join('-');   // ex. Ab3kQz-9xPmWt-…
}

const given = process.argv[2];
if (given !== undefined && given.length < 16) {
  console.error('Mot de passe trop court : 16 caractères minimum (ou lance sans argument pour en générer un).');
  process.exit(1);
}
const password = given || randomPassword();
const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync(password, salt, 64).toString('hex');   // même calcul que lib/handler.js

console.log('\nMot de passe admin (à garder précieusement, il ne sera plus affiché) :\n');
console.log('  ' + password + '\n');
console.log('Variables à ajouter sur Vercel (Production) et dans .env pour le local :\n');
console.log('STATS_AUTH_SALT=' + salt);
console.log('STATS_AUTH_HASH=' + hash + '\n');
