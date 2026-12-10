/* ===========================================================
   NOTIFICATIONS PUSH (serveur → téléphone), sans dépendance externe
   - iOS     : APNs (HTTP/2, jeton JWT ES256 signé avec la clé .p8 d'Apple)
   - Android : Firebase Cloud Messaging, API HTTP v1 (compte de service Google)
   Variables d'environnement (Vercel) :
     APNS_KEY        contenu de la clé .p8 (les retours à la ligne peuvent être écrits \n)
     APNS_KEY_ID     identifiant de la clé (10 caractères)
     APNS_TEAM_ID    identifiant d'équipe Apple (10 caractères)
     APNS_BUNDLE_ID  theme.js → brand.appId par défaut
     APNS_SANDBOX=1  pour les builds de développement Xcode (sinon production / TestFlight / App Store)
     FCM_SERVICE_ACCOUNT  JSON complet du compte de service Firebase (ou les 3 suivantes)
     FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY
   Sans configuration, sendPush renvoie { ok: false, skipped: true } : rien ne casse.
   =========================================================== */
const http2 = require('http2');
const https = require('https');
const jwt = require('jsonwebtoken');

const pem = (s) => String(s || '').replace(/\\n/g, '\n').trim();

/* ---------- APNs ---------- */
const APNS = {
  key: pem(process.env.APNS_KEY),
  keyId: process.env.APNS_KEY_ID || '',
  teamId: process.env.APNS_TEAM_ID || '',
  topic: process.env.APNS_BUNDLE_ID || require('../theme/theme.js').brand.appId,
  host: process.env.APNS_SANDBOX === '1' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com',
};
const apnsReady = () => !!(APNS.key && APNS.keyId && APNS.teamId);
let apnsJwt = null, apnsJwtAt = 0;
function apnsToken() {
  // Apple : jeton valable 1 h, à ne pas régénérer plus d'une fois toutes les 20 min.
  if (apnsJwt && Date.now() - apnsJwtAt < 40 * 60 * 1000) return apnsJwt;
  apnsJwt = jwt.sign({ iss: APNS.teamId, iat: Math.floor(Date.now() / 1000) }, APNS.key, { algorithm: 'ES256', header: { alg: 'ES256', kid: APNS.keyId } });
  apnsJwtAt = Date.now();
  return apnsJwt;
}
let apnsSession = null;
function apnsClient() {
  if (apnsSession && !apnsSession.closed && !apnsSession.destroyed) return apnsSession;
  apnsSession = http2.connect(APNS.host);
  apnsSession.on('error', () => { apnsSession = null; });
  apnsSession.on('goaway', () => { apnsSession = null; });
  apnsSession.setTimeout(60_000, () => { try { apnsSession.close(); } catch (_) {} apnsSession = null; });
  return apnsSession;
}
function sendApns(token, msg) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    try {
      // Image (msg.image, URL https publique) : téléchargée et jointe par l'extension iOS
      // « NotificationService » grâce à mutable-content (sans l'extension : notification sans image).
      const body = JSON.stringify({
        aps: { alert: { title: msg.title, body: msg.body }, sound: 'default', 'thread-id': msg.thread || 'game', ...(msg.image ? { 'mutable-content': 1 } : {}),
          // « urgent » (débat qui attend un adversaire) : passe le résumé programmé et les modes Concentration
          // si l'app a la capacité « Time Sensitive Notifications » (sinon iOS la traite comme une notif normale)
          'interruption-level': msg.urgent ? 'time-sensitive' : 'active' },
        ...(msg.data || {}),
        ...(msg.image ? { image: String(msg.image) } : {}),
      });
      const req = apnsClient().request({
        ':method': 'POST', ':path': '/3/device/' + token,
        authorization: 'bearer ' + apnsToken(),
        'apns-topic': APNS.topic, 'apns-push-type': 'alert', 'apns-priority': '10',
        ...(msg.collapse ? { 'apns-collapse-id': String(msg.collapse).slice(0, 60) } : {}),
        'content-type': 'application/json', 'content-length': Buffer.byteLength(body),
      });
      let status = 0, data = '';
      req.setTimeout(6000, () => { try { req.close(); } catch (_) {} finish({ ok: false, error: 'timeout' }); });
      req.on('response', (h) => { status = Number(h[':status']) || 0; });
      req.on('data', (c) => { data += c; });
      req.on('end', () => {
        let reason = '';
        try { reason = (JSON.parse(data || '{}').reason) || ''; } catch (_) {}
        // 410 = appli désinstallée ; BadDeviceToken = jeton d'un autre environnement → à oublier.
        const invalid = status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(reason);
        finish({ ok: status === 200, status, error: reason || undefined, invalid });
      });
      req.on('error', (e) => finish({ ok: false, error: e.message }));
      req.end(body);
    } catch (e) { finish({ ok: false, error: e.message }); }
  });
}

/* ---------- FCM (Android) ---------- */
let FCM = null;
try {
  if (process.env.FCM_SERVICE_ACCOUNT) {
    const sa = JSON.parse(process.env.FCM_SERVICE_ACCOUNT);
    FCM = { projectId: sa.project_id, email: sa.client_email, key: pem(sa.private_key) };
  } else if (process.env.FCM_PROJECT_ID && process.env.FCM_CLIENT_EMAIL && process.env.FCM_PRIVATE_KEY) {
    FCM = { projectId: process.env.FCM_PROJECT_ID, email: process.env.FCM_CLIENT_EMAIL, key: pem(process.env.FCM_PRIVATE_KEY) };
  }
} catch (_) { FCM = null; }
const fcmReady = () => !!(FCM && FCM.projectId && FCM.email && FCM.key);

function httpsPost(host, path, headers, body) {
  return new Promise((resolve) => {
    const req = https.request({ host, path, method: 'POST', headers: { ...headers, 'Content-Length': Buffer.byteLength(body) }, timeout: 8000 }, (res) => {
      let d = ''; res.on('data', c => { d += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(d); } catch (_) {} resolve({ status: res.statusCode, json: j }); });
    });
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, json: null, error: 'timeout' }); });
    req.on('error', (e) => resolve({ status: 0, json: null, error: e.message }));
    req.end(body);
  });
}
let fcmAccess = null, fcmAccessExp = 0;
async function fcmToken() {
  if (fcmAccess && Date.now() < fcmAccessExp - 60_000) return fcmAccess;
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt.sign({ iss: FCM.email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }, FCM.key, { algorithm: 'RS256' });
  const body = 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + encodeURIComponent(assertion);
  const r = await httpsPost('oauth2.googleapis.com', '/token', { 'Content-Type': 'application/x-www-form-urlencoded' }, body);
  if (!r.json || !r.json.access_token) throw new Error('FCM auth ' + r.status);
  fcmAccess = r.json.access_token; fcmAccessExp = Date.now() + (Number(r.json.expires_in) || 3600) * 1000;
  return fcmAccess;
}
async function sendFcm(token, msg) {
  try {
    const data = {}; for (const k in (msg.data || {})) data[k] = String(msg.data[k]);   // FCM : valeurs texte uniquement
    const body = JSON.stringify({ message: {
      token,
      notification: { title: msg.title, body: msg.body, ...(msg.image ? { image: String(msg.image) } : {}) },   // Android : grande image native
      data,
      android: { priority: 'HIGH', ...(msg.collapse ? { collapse_key: String(msg.collapse).slice(0, 60) } : {}), notification: { sound: 'default', ...(msg.collapse ? { tag: String(msg.collapse).slice(0, 60) } : {}) } },
    } });
    const r = await httpsPost('fcm.googleapis.com', `/v1/projects/${FCM.projectId}/messages:send`, { Authorization: 'Bearer ' + await fcmToken(), 'Content-Type': 'application/json' }, body);
    const err = r.json && r.json.error;
    const code = err ? (err.status || '') + ' ' + JSON.stringify(err.details || '') : '';
    const invalid = r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT.*token/i.test(code);
    return { ok: r.status === 200, status: r.status, error: err ? (err.message || err.status) : r.error, invalid };
  } catch (e) { return { ok: false, error: e.message }; }
}

/* ---------- API ---------- */
// push = { token, platform: 'ios' | 'android' } (enregistré sur le compte).
// msg = { title, body, data: { screen, dep, … }, collapse, image? (URL https publique) }
async function sendPush(push, msg) {
  if (!push || !push.token) return { ok: false, skipped: true };
  if (push.platform === 'ios') {
    if (!apnsReady()) return { ok: false, skipped: true };
    let r = await sendApns(push.token, msg);
    // échec réseau (status 0 : connexion HTTP/2 coupée pendant que l'instance dormait) → connexion neuve, 2e essai
    if (!r.ok && !r.status) { try { if (apnsSession) apnsSession.destroy(); } catch (_) {} apnsSession = null; r = await sendApns(push.token, msg); }
    return r;
  }
  if (push.platform === 'android') return fcmReady() ? sendFcm(push.token, msg) : { ok: false, skipped: true };
  return { ok: false, skipped: true };
}
function pushStatus() { return { ios: apnsReady(), android: fcmReady() }; }

module.exports = { sendPush, pushStatus };
