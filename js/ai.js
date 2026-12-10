/* ===========================================================
   AI, client léger qui parle au proxy local /api/turn
   La clé OpenAI reste côté serveur. Aucune clé n'est exposée
   au navigateur.
   =========================================================== */

window.AI = (() => {

  function authHeaders() {
    const t = window.Auth?.getToken?.();
    return t ? { 'Authorization': `Bearer ${t}` } : {};
  }

  /** Génère le prochain tour côté serveur. */
  // Garde-fou longueur d'un choix : JAMAIS coupé en plein mot. Au-delà de 200 car.
  // (rare : le prompt demande 40-90), on coupe au dernier espace + « … ».
  function clampLabel(v) {
    const t = String(v || '').trim();
    if (t.length <= 200) return t;
    const cut = t.slice(0, 200);
    return cut.slice(0, Math.max(cut.lastIndexOf(' '), 120)).replace(/[\s,;:]+$/, '') + '…';
  }

  // Mode « sans filtre » (choisi par le joueur, par appareil) : rival insultant en débat.
  function unfilteredOn() { try { return localStorage.getItem('GAME_UNFILTERED') === '1'; } catch (_) { return false; } }

  async function generateTurn({ scenario, candidate, turnIndex, history, customAnswer = false, memory = [], topic = '', runId = '', totalTurns = 10 }) {
    const response = await fetch('/api/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ scenario, candidate, turnIndex, history, customAnswer, memory, topic, runId, totalTurns, unfiltered: unfilteredOn() }),
    });

    if (!response.ok) {
      let msg = `${response.status}`, code = '';
      try { const j = await response.json(); if (j.error) msg = j.error; if (j.code) code = j.code; }
      catch (e) {}
      const err = new Error(msg);
      if (code) err.code = code;
      throw err;
    }

    const parsed = await response.json();
    if (!parsed.npc_line || !Array.isArray(parsed.choices) || parsed.choices.length < 3) {
      throw new Error(L("Réponse IA mal formée."));
    }

    const validTones = ['absurd', 'left', 'right'];
    const axisStart = Number(candidate?.axisStart) || 0;
    parsed.choices = parsed.choices.slice(0, 3).map(c => {
      const tone = validTones.includes(c.tone) ? c.tone : 'absurd';
      return {
        label: clampLabel(c.label),
        tone,
        // "pop" déterministe (plus de hasard) : on garde la tonalité décidée par
        // l'IA, mais l'effet sur la popularité dépend de la FIDÉLITÉ à la ligne.
        pop: choicePop(tone, axisStart),
        axis: clamp(Number(c.axis) || 0, -15, 15),
        reply: '',
      };
    });

    if (parsed.previous_eval) {
      // important : ne pas écraser une valeur 0 valide via "|| 0", on
      // utilise Number() puis isFinite pour distinguer "absent" de "0".
      const evRaw = parsed.previous_eval;
      const popN  = Number(evRaw.pop);
      const axisN = Number(evRaw.axis);
      parsed.previous_eval = {
        // Base plafonnée à ±5 (jeu accessible), puis amplitude ajustée selon la
        // difficulté choisie (le malus s'accentue en "difficile").
        pop:  applyDiff(nonZeroPop(clamp(Number.isFinite(popN)  ? popN  : 0, -5, 5), null)),
        axis: clamp(Number.isFinite(axisN) ? axisN : 0, -15, 15),
      };
    }

    return parsed;
  }

  // Réduit la charge utile envoyée au serveur (évite "body trop long") : on ne
  // garde que les champs utiles au prompt, aiBrief tronqué.
  function slimCandidate(c) {
    if (!c || typeof c !== 'object') return {};
    return { id: c.id, name: c.name, party: c.party, img: c.img, gender: c.gender || null, aiBrief: c.aiBrief ? String(c.aiBrief).slice(0, 400) : '' };
  }
  function slimMemory(m) {
    return Array.isArray(m) ? m.slice(-10).map(x => String(x || '').slice(0, 200)) : [];   // tout le carnet (10 points)
  }

  /** Mini-jeu « Le grand discours » : 3 propositions pour la ligne suivante. */
  async function discoursLines({ candidate, topic = '', phase = 'dev', lineIndex = 0, chosen = [], president = false }) {
    const response = await fetch('/api/discours', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ candidate: slimCandidate(candidate), topic, phase, lineIndex, chosen: (chosen || []).map(s => String(s).slice(0, 160)), president: !!president }),
    });
    if (!response.ok) {
      let msg = `${response.status}`;
      try { const j = await response.json(); if (j.error) msg = j.error; } catch (e) {}
      throw new Error(msg);
    }
    const parsed = await response.json();
    if (!Array.isArray(parsed.options) || parsed.options.length < 3) throw new Error(L("Réponse IA mal formée."));
    return parsed.options.slice(0, 3);
  }

  /** Mini-jeu « ClashApp » : génère un post de rival, ou juge la répartie. */
  async function clashPost({ author, topic = '', target, memory = [], focus = '' }) {
    const r = await fetch('/api/clash', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ op: 'post', author: slimCandidate(author), topic, target: slimCandidate(target), memory: slimMemory(memory), focus: String(focus || '').slice(0, 220), unfiltered: unfilteredOn() }),
    });
    if (!r.ok) { let m = `${r.status}`; try { const j = await r.json(); if (j.error) m = j.error; } catch (e) {} throw new Error(m); }
    const j = await r.json();
    if (!j.text) throw new Error(L("Réponse IA mal formée."));
    return j.text;
  }
  async function clashJudge({ post, reply, candidate }) {
    const r = await fetch('/api/clash', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ op: 'judge', post: String(post || '').slice(0, 240), reply: String(reply || '').slice(0, 200), candidate: slimCandidate(candidate), unfiltered: unfilteredOn() }),
    });
    if (!r.ok) { let m = `${r.status}`; try { const j = await r.json(); if (j.error) m = j.error; } catch (e) {} throw new Error(m); }
    return await r.json();   // { pop, likes, verdict }
  }

  /** Mini-jeu « La manif » : 5 causes tirées de l'actu, puis note de chaque pancarte. */
  async function manifCall(body) {
    const r = await fetch('/api/manif', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(body),
    });
    if (!r.ok) { let m = `${r.status}`; try { const j = await r.json(); if (j.error) m = j.error; } catch (e) {} throw new Error(m); }
    return await r.json();
  }
  async function manifCauses(topics, avoid) {
    const j = await manifCall({ op: 'causes', topics: (topics || []).slice(0, 12), avoid: (avoid || []).slice(-30) });
    if (!Array.isArray(j.causes) || j.causes.length < 5) throw new Error(L("Réponse IA mal formée."));
    return j.causes;
  }
  async function manifJudge({ cause, side, slogan, stickers, candidate }) {
    return manifCall({ op: 'judge', cause, side, slogan: String(slogan || '').slice(0, 110), stickers, candidate: slimCandidate(candidate) });   // { pop, reaction, verdict, crowd }
  }

  /** Mini-jeu « Le Budget » : 5 épisodes (crise + montant + mesures chiffrées) générés par l'IA. */
  async function budgetEpisodes({ candidate, axis, topics, president = false }) {
    const r = await fetch('/api/budget', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        candidate: { name: candidate && candidate.name, party: candidate && candidate.party, axis, fixette: candidate && candidate.fixette && candidate.fixette.theme },
        topics: (topics || []).slice(0, 10),
        president: !!president,
      }),
    });
    if (!r.ok) { let m = `${r.status}`; try { const j = await r.json(); if (j.error) m = j.error; } catch (e) {} throw new Error(m); }
    const j = await r.json();
    if (!Array.isArray(j.episodes) || j.episodes.length < 5) throw new Error(L("Réponse IA mal formée."));
    return j.episodes;
  }

  /** Indique si le serveur a une clé OpenAI configurée. */
  async function status() {
    try {
      const r = await fetch('/api/status');
      if (!r.ok) return { aiAvailable: false };
      return await r.json();
    } catch (e) {
      return { aiAvailable: false };
    }
  }

  /** Test live : ping OpenAI via le proxy. */
  async function testKey() {
    const r = await fetch('/api/test', { method: 'POST', headers: { ...authHeaders() } });
    if (!r.ok) {
      try { const j = await r.json(); throw new Error(j.error || r.status); }
      catch (e) { throw new Error(String(e.message || r.status)); }
    }
    return await r.json();
  }

  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

  // Garantit un signal non nul : un "pop" de 0 ne produit aucun bonus/malus
  // visible. On le pousse vers une petite valeur cohérente avec la tonalité
  // (l'absurde déçoit, une réponse plate sans angle vaut un léger malus).
  function nonZeroPop(pop, tone) {
    if (pop !== 0) return pop;
    return tone === 'absurd' ? -4 : -2;
  }

  function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

  // Effet déterministe d'un choix sur la popularité, selon sa tonalité et la
  // ligne du candidat (axisStart), PLAFONNÉ À ±5 (jeu accessible) :
  //   - réponse fidèle à la ligne (bon camp) → petit bonus +2..+5
  //   - réponse du camp adverse             → petit malus  -5..-2
  //   - réponse drôle (absurd)              → petit faux pas -5..-2
  // Aucun facteur lié à l'écart politique : l'effet ne dépend QUE de la
  // tonalité vs la ligne du candidat.
  function choicePop(tone, axisStart) {
    let base;
    // Base RESSERRÉE : bonus plus modeste qu'avant → atteindre 100 % demande de
    // la constance sur plusieurs scénarios, pas un seul sans-faute.
    if (tone === 'absurd') base = randInt(-4, -2);
    else {
      const onSide = tone === 'right' ? axisStart >= 0 : axisStart <= 0;
      base = onSide ? randInt(2, 4) : randInt(-4, -2);
    }
    return applyDiff(base);
  }

  // Difficulté (idée 10) : on ne touche PAS à la logique (fidélité à la ligne),
  // seulement à l'AMPLITUDE (bonus/malus). Aucun lien avec l'écart politique.
  //  - facile    : gains généreux, malus doux (progression facile)
  //  - normal    : gains modérés, vrai malus (100 % se meritent)
  //  - difficile  : gains faibles, malus sévère (chaque erreur coûte cher)
  function diffScale() {
    // Les candidats PERSO jouent toujours en NORMAL (pas d'option de difficulté).
    const st = window.GameState && GameState.get && GameState.get();
    const isCustom = st && st.candidate && st.candidate.id === 'custom';
    const d = isCustom ? 'normal'
            : ((window.GameState && GameState.getDifficulty && GameState.getDifficulty()) || 'normal');
    if (d === 'facile')    return { pos: 1.4, neg: 0.6 };
    if (d === 'difficile') return { pos: 0.5, neg: 2.4 };
    return { pos: 0.75, neg: 1.4 };   // normal, plus exigeant qu'avant
  }
  function applyDiff(pop) {
    const m = diffScale();
    const scaled = pop < 0 ? pop * m.neg : pop * m.pos;
    return clamp(Math.round(scaled), -12, 6);
  }

  // CHUTE du scénario : une réplique finale du PNJ après la dernière réponse.
  async function generateFinale({ scenario, candidate, history }) {
    const response = await fetch('/api/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ scenario, candidate, history, finale: true, unfiltered: unfilteredOn() }),
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }

  return { generateTurn, generateFinale, discoursLines, clashPost, clashJudge, manifCauses, manifJudge, budgetEpisodes, status, testKey };
})();
