/* Tâche à finir APRÈS la réponse HTTP (ex. envoi des notifications push).
   Sur Vercel, l'instance est gelée dès que la réponse est partie : une promesse encore en
   cours (push) ne reprend qu'au prochain appel → notification en retard, ou perdue.
   waitUntil (contexte de requête Vercel, même mécanisme que @vercel/functions) garde la
   fonction en vie jusqu'à la fin de la tâche, sans retarder la réponse au joueur.
   Ailleurs (serveur local, contexte absent) : on attend la fin avant de répondre (max maxMs). */
function runInBackground(promise, maxMs = 15000) {
  const task = Promise.race([Promise.resolve(promise).catch(() => {}), new Promise(r => setTimeout(r, maxMs))]);
  try {
    const store = globalThis[Symbol.for('@vercel/request-context')];
    const ctx = store && typeof store.get === 'function' ? store.get() : null;
    if (ctx && typeof ctx.waitUntil === 'function') { ctx.waitUntil(task); return Promise.resolve(); }
  } catch (_) {}
  return task;
}
module.exports = { runInBackground };
