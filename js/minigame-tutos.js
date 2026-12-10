/* ===========================================================
   TUTORIELS ANIMÉS DU BRIEFING DES MINI-JEUX
   3 vignettes animées (84 × 112) + une légende, même gabarit que
   « La guerre des affiches » et « L'esquive » (rendus dans app.js).
   app.js : renderBriefTutorial(mb) → MiniTutos.html(mb.tutoKind).
   =========================================================== */
window.MiniTutos = (() => {
  const F = '<div class="mgxt-f">👆</div>';
  const TUTOS = {
    /* ---- Mini-jeux de la campagne ---- */
    urne: [
      ['stuff', 'Tape {{le:bulletin}} pour le glisser dans l\'urne'],
      ['warn', '« Hmm ? » : il va se retourner, arrête-toi'],
      ['caught', 'S\'il te voit, tu perds tout'],
    ],
    discours: [
      ['pick', 'À chaque tour, choisis 1 phrase parmi 3'],
      ['build', 'Ton discours se construit ligne par ligne'],
      ['crowd', 'La salle applaudit… ou lance des tomates'],
    ],
    twitter: [
      ['clash', 'Un rival te clashe sur le réseau'],
      ['type', 'Réponds en 140 caractères maximum'],
      ['likes', 'Plus c\'est drôle et percutant, plus tu gagnes'],
    ],
    manif: [
      ['side', 'Choisis ton camp : pour ou contre'],
      ['write', 'Écris ton slogan sur la pancarte'],
      ['sticker', 'Colle jusqu\'à 2 autocollants'],
    ],
    budget: [
      ['target', 'On te demande de trouver des économies'],
      ['check', 'Coche des mesures pour les trouver'],
      ['deficit', 'Termine avec une dette sous 3 %'],
    ],
  };

  function inner(kind, k) {
    switch (kind) {
      case 'urne':
        return '<div class="mgxt-asse">' + (k === 'stuff' ? '💬' : k === 'warn' ? '❓' : '👀') + '</div>' +
          '<div class="mgxt-urn"><i class="slot"></i></div><div class="mgxt-ballot"></div>' +
          (k === 'caught' ? '<div class="mgxt-stamp">PRIS !</div>' : k === 'warn' ? '<div class="mgxt-stop">✋</div>' : F);
      case 'discours':
        if (k === 'pick') return '<div class="mgxt-opts"><i></i><i class="good"></i><i></i></div>' + F;
        if (k === 'build') return '<div class="mgxt-paper"><i></i><i></i><i></i><i></i></div><div class="mgxt-desk">🎤</div>';
        return '<div class="mgxt-stagep">🎤</div><div class="mgxt-clap">👏</div><div class="mgxt-tom">🍅</div>';
      case 'twitter':
        if (k === 'clash') return '<div class="mgxt-post rival"><i class="av"></i><i class="l1"></i><i class="l2"></i></div>';
        if (k === 'type') return '<div class="mgxt-post rival small"><i class="av"></i><i class="l1"></i></div><div class="mgxt-reply"><i class="txt"></i><i class="caret"></i><b>140</b></div>';
        return '<div class="mgxt-post me"><i class="av"></i><i class="l1"></i><i class="l2"></i></div><div class="mgxt-likes">❤️ <span></span></div>';
      case 'manif':
        if (k === 'side') return '<div class="mgxt-sides"><i class="pour">POUR</i><i class="contre">CONTRE</i></div>' + F;
        if (k === 'write') return '<div class="mgxt-sign"><i class="w1"></i><i class="w2"></i></div><div class="mgxt-pen">✏️</div>';
        return '<div class="mgxt-sign"><i class="w1 done"></i><i class="w2 done"></i><b class="stk">⭐</b></div><div class="mgxt-crowd">✊✊✊</div>';
      case 'budget':
        if (k === 'target') return '<div class="mgxt-bill">−12 ' + (((((window.THEME_CONTENT || {}).minigames || {}).budget || {}).texts || {}).unit || 'k€') + '</div><div class="mgxt-g"><i class="fill"></i></div>';
        if (k === 'check') return '<div class="mgxt-checks"><i><b></b></i><i><b></b></i><i><b></b></i></div>' + F;
        return '<div class="mgxt-chart"><i class="lim"></i><span>3 %</span><i class="bar"></i></div>';
    }
    return '';
  }

  return {
    has: (kind) => !!TUTOS[kind],
    html(kind) {
      const steps = TUTOS[kind]; if (!steps) return '';
      return steps.map(([k, label]) =>
        '<div class="mg-tuto-item"><div class="mgx-tuto ' + kind + ' ' + k + '">' + inner(kind, k) + '</div><div class="mg-tuto-label">' + label + '</div></div>').join('');
    },
  };
})();
