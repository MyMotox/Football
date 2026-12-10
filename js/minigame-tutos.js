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
      ['stuff', L("Tape {{le:bulletin}} pour le glisser dans l'urne")],
      ['warn', L("« Hmm ? » : il va se retourner, arrête-toi")],
      ['caught', L("S'il te voit, tu perds tout")],
    ],
    discours: [
      ['pick', L("À chaque tour, choisis 1 phrase parmi 3")],
      ['build', L("Ton discours se construit ligne par ligne")],
      ['crowd', L("La salle applaudit… ou lance des tomates")],
    ],
    twitter: [
      ['clash', L("Un rival te clashe sur le réseau")],
      ['type', L("Réponds en 140 caractères maximum")],
      ['likes', L("Plus c'est drôle et percutant, plus tu gagnes")],
    ],
    manif: [
      ['side', L("Choisis ton camp : pour ou contre")],
      ['write', L("Écris ton slogan sur la pancarte")],
      ['sticker', L("Colle jusqu'à 2 autocollants")],
    ],
    budget: [
      ['target', L("On te demande de trouver des économies")],
      ['check', L("Coche des mesures pour les trouver")],
      ['deficit', L("Termine avec une dette sous 3 %")],
    ],
  };

  function inner(kind, k) {
    switch (kind) {
      case 'urne':
        return '<div class="mgxt-asse">' + (k === 'stuff' ? '💬' : k === 'warn' ? '❓' : '👀') + '</div>' +
          '<div class="mgxt-urn"><i class="slot"></i></div><div class="mgxt-ballot"></div>' +
          (k === 'caught' ? L("<div class=\"mgxt-stamp\">PRIS !</div>") : k === 'warn' ? '<div class="mgxt-stop">✋</div>' : F);
      case 'discours':
        if (k === 'pick') return '<div class="mgxt-opts"><i></i><i class="good"></i><i></i></div>' + F;
        if (k === 'build') return '<div class="mgxt-paper"><i></i><i></i><i></i><i></i></div><div class="mgxt-desk">🎤</div>';
        return '<div class="mgxt-stagep">🎤</div><div class="mgxt-clap">👏</div><div class="mgxt-tom">🍅</div>';
      case 'twitter':
        if (k === 'clash') return '<div class="mgxt-post rival"><i class="av"></i><i class="l1"></i><i class="l2"></i></div>';
        if (k === 'type') return '<div class="mgxt-post rival small"><i class="av"></i><i class="l1"></i></div><div class="mgxt-reply"><i class="txt"></i><i class="caret"></i><b>140</b></div>';
        return '<div class="mgxt-post me"><i class="av"></i><i class="l1"></i><i class="l2"></i></div><div class="mgxt-likes">❤️ <span></span></div>';
      case 'manif':
        if (k === 'side') return L("<div class=\"mgxt-sides\"><i class=\"pour\">POUR</i><i class=\"contre\">CONTRE</i></div>{0}", [F]);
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
        L("<div class=\"mg-tuto-item\"><div class=\"mgx-tuto {0} {1}\">{2}</div><div class=\"mg-tuto-label\">{3}</div></div>", [kind, k, inner(kind, k), label])).join('');
    },
  };
})();
