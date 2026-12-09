/* ===========================================================
   Liste de domaines d'emails jetables / temporaires.
   Source : extraction des plus utilisés (top ~80). Non exhaustif
   par design, il en existe des milliers ; mieux vaut bloquer
   les plus courants que rien.
   =========================================================== */

module.exports = new Set([
  '0-mail.com','10minute.email','10minutemail.com','10minutemail.net',
  '20minutemail.it','24hourmail.com','30minutemail.com','anonbox.net',
  'anonmail.top','byom.de','crazymailing.com','deadaddress.com',
  'discardmail.com','dispostable.com','dropmail.me','emailtemporanea.net',
  'fakeinbox.com','fakemailgenerator.com','getairmail.com','getnada.com',
  'guerrillamail.biz','guerrillamail.com','guerrillamail.de','guerrillamail.info',
  'guerrillamail.net','guerrillamail.org','guerrillamailblock.com','harakirimail.com',
  'inboxalias.com','jetable.fr.nf','jetable.org','mail-temporaire.fr',
  'mail.tm','mailcatch.com','maildrop.cc','mailforspam.com','mailimate.com',
  'mailinator.com','mailinator.net','mailinator2.com','mailmetrash.com',
  'mailnesia.com','mailtemp.info','mailtothis.com','mailtrash.net',
  'mintemail.com','minutemail.com','mohmal.com','moncourrier.fr.nf',
  'mt2015.com','my10minutemail.com','mytemp.email','mytemporaryemail.com',
  'nada.email','no-spam.ws','one-time.email','sharklasers.com','spam4.me',
  'spambog.com','spambox.us','spamex.com','spamgourmet.com','spamthis.co.uk',
  'tempail.com','tempemail.biz','tempemail.com','tempemail.net','tempinbox.com',
  'tempmail.email','tempmail.io','tempmail.ninja','tempmail.org','tempmail.us',
  'tempmaila.com','tempmailaddress.com','tempmailer.com','tempmailo.com',
  'temp-mail.com','temp-mail.io','temp-mail.org','tempr.email','throwam.com',
  'throwawaymail.com','tmail.io','tmail.ws','tmpmail.org','trashmail.com',
  'trashmail.de','trashmail.io','trashmail.net','trashmail.org','wegwerfmail.de',
  'wegwerfmail.net','yopmail.com','yopmail.fr','yopmail.net','zoemail.net',
  'zoemail.org',
]);
