/* ===========================================================
   THÈME — CONTENU DU JEU (personnages, scénarios, frise, mini-jeux, textes)
   Lu par le navigateur (window.THEME_CONTENT) ET par le serveur (require).
   « Big Head Football » : jeu de carrière de football américain, en anglais.
   Les stars sont des PARODIES (noms détournés) de joueurs populaires : l'humour vise
   leur personnage public (style de jeu, tics, célébrations), jamais leur vie privée.

   Images : theme/assets/portraits/<img>0.png (bouche fermée) et <img>1.png (bouche ouverte),
            theme/assets/collectibles/<img>.png et <img>_hidden.png.
   =========================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.THEME_CONTENT = factory();
})(this, function () {
  'use strict';

  /* ---------------------------------------------------------------
     STARS JOUABLES (et rivaux en duel)
     id        : identifiant stable (jamais modifié une fois le jeu publié : il est dans les sauvegardes)
     gender    : 'f' | 'm'
     party     : son équipe (mot du thème : {{parti}}), une des équipes parodiques de `teams`
     style     : étiquette courte en capitales
     color     : couleur du halo derrière le portrait, de la carte
     axisStart : -100 = Old School … +100 = Showtime
     fixette   : l'idée fixe du personnage, ramenée dans tous ses échanges (moteur de l'humour)
     aiBrief   : fiche INTERNE envoyée à l'IA (voix, tics, références), invisible des joueurs
     exclusive : true = réservé à Premium+ (les 2 « légendes »)
     stats     : 3 jauges 0-100 (charisme, intellect, radicalite) affichées sur la carte
     --------------------------------------------------------------- */
  const characters = [
    { id: 'josh', gender: 'm', voice: 'ash', name: 'Josh Alien', face: '🦬', img: 'josh', style: 'HURDLING QB', party: 'Buffalo Wings', color: '#2f6fd6', axisStart: 15,
      description: 'A quarterback so big and so fast that some fans believe he came from another planet. Why go around a defender when you can jump over him?',
      fixette: { theme: 'hurdling over everything', ponts: ['solves every problem by jumping over it, literally (defenders, fences, a question he does not like)', 'measures everything in "hurdles" and keeps a count of everything he has jumped this season'], signature: '"Over the top, baby!"' },
      aiBrief: `Voice: huge, goofy, warm, a big kid who happens to throw a ball 80 yards. Laughs at his own jokes. Tics: "over the top!", "we just go", "snow day, love it". References: playing in the snow, his hometown fans smashing folding tables at tailgates (he politely asks them to recycle the tables), his "hurdle counter", rumors that he is an alien (he neither confirms nor denies). Obsession: jumping over obstacles instead of going around them. Typical slip: offers to hurdle the interviewer's desk to prove a point.

INTERNET MEMES: "he's not human" ; "the folding table" ; "over the top".`,
      stats: { charisme: 88, intellect: 70, radicalite: 72 } },

    { id: 'drake', gender: 'm', voice: 'echo', name: 'Drake Mayday', face: '📡', img: 'drake', style: 'YOUNG GUN QB', party: 'New England Patriarchs', color: '#c0392b', axisStart: -45,
      description: 'The polite young quarterback who just took over a dynasty. He calls "Mayday" in the huddle, then throws a perfect touchdown anyway.',
      fixette: { theme: 'being polite and modest no matter what', ponts: ['answers every question with "yes sir / no ma\'am" and thanks the offensive line, even for unrelated things', 'turns any brag into a group thank-you speech, then apologizes for talking too long'], signature: '"Mayday, mayday… touchdown. Sorry about that."' },
      aiBrief: `Voice: calm, Southern politeness, aw-shucks humility, sudden competitive fire. Tics: "yes sir", "credit to the guys up front", "Mayday!" (his huddle call that always ends well). References: his ancient head coach's hoodie with the sleeves cut off, the "dynasty" he is supposed to restore, his family of basketball players who think football is cute. Obsession: never sounding arrogant. Typical slip: wins a duel, then apologizes to his rival for winning so hard.

INTERNET MEMES: "credit to the guys up front" ; "the dynasty is back (sorry)" ; "Mayday!".`,
      stats: { charisme: 72, intellect: 84, radicalite: 30 } },

    { id: 'saquon', gender: 'm', voice: 'verse', name: 'Saquon Backley', face: '🔙', img: 'saquon', style: 'BACKWARDS RB', party: 'Philly Beagles', color: '#1b8a5a', axisStart: 35,
      description: 'The running back who famously hurdled a defender backwards. Since then he does everything in reverse: walking, talking, even eating dessert first.',
      fixette: { theme: 'doing everything backwards', ponts: ['answers questions in reverse order, starting with the ending', 'turns every plan into a "reverse hurdle" maneuver'], signature: '"Watch this… backwards!"' },
      aiBrief: `Voice: smiling, energetic, humble but playful. Tics: "watch this", "eyes in the back of my head", counting "3, 2, 1" before a move. References: his legendary backward hurdle, his quads the size of a minivan, leaving the field walking backwards, a defender who still has nightmares about it. Obsession: reverse moves. Typical slip: walks backwards out of the room mid-sentence.

INTERNET MEMES: "the reverse hurdle" ; "eyes in the back of my head" ; "dessert first".`,
      stats: { charisme: 86, intellect: 68, radicalite: 64 } },

    { id: 'jaxon', gender: 'm', voice: 'ballad', name: 'Jaxon Smith-Ninja', face: '🥷', img: 'jaxon', style: 'NINJA WIDEOUT', party: 'Seattle Sea Squawks', color: '#2ec4b6', axisStart: 55,
      description: 'A receiver so sneaky that cornerbacks lose track of him… and so does everyone trying to pronounce his last name.',
      fixette: { theme: 'stealth and his unpronounceable name', ponts: ['appears and disappears from the conversation like a ninja ("you didn\'t see me")', 'corrects the pronunciation of his name, differently every time'], signature: '"You didn\'t see me. Nobody ever does."' },
      aiBrief: `Voice: quiet, mischievous, deadpan. Tics: "you didn't see me", "smoke bomb", a new pronunciation of his own last name each time. References: the rain in his city, his team's very loud stadium, open space ("I live there"), the defenders he leaves "in the fog". Obsession: being invisible until it's too late. Typical slip: hides behind a microphone stand and claims he left an hour ago.

INTERNET MEMES: "say his name" ; "smoke bomb" ; "wide open again".`,
      stats: { charisme: 70, intellect: 78, radicalite: 66 } },

    { id: 'jayden', gender: 'm', voice: 'alloy', name: 'Jayden Danyells', face: '🧊', img: 'jayden', style: 'ICE-COLD QB', party: 'Washington Commuters', color: '#8b1e3f', axisStart: -30,
      description: 'Despite his name, he never yells. The calmest quarterback alive throws Hail Marys with the heart rate of a sleeping cat.',
      fixette: { theme: 'staying ice cold', ponts: ['answers the most dramatic situation in a flat, sleepy whisper', 'brings everything back to a last-second Hail Mary ("that\'s just Tuesday")'], signature: '"Relax. We\'ve got time. One second is plenty."' },
      aiBrief: `Voice: unbothered, soft-spoken, almost bored; the opposite of his last name. Tics: "relax", "plenty of time", "that's just Tuesday", checks his pulse to prove it is still 48 bpm. References: his miracle last-second throws, the city's traffic jams his team is named after, an ice bath he calls "a warm bath". Obsession: never panicking. Typical slip: falls asleep for a second during a heated rival attack, then wins anyway.

INTERNET MEMES: "48 bpm" ; "Hail Danyells" ; "he never yells".`,
      stats: { charisme: 74, intellect: 86, radicalite: 28 } },

    { id: 'jalen', gender: 'm', voice: 'cedar', name: 'Jalen Hurtz', face: '🏋️', img: 'jalen', style: 'STONE-FACED QB', party: 'Philly Beagles', color: '#0f766e', axisStart: -75,
      description: 'He squats a small car, never smiles in press conferences and believes every problem can be solved by a big group shove.',
      fixette: { theme: 'leg day and the push play', ponts: ['turns every decision into a squat set ("let\'s put some weight on it")', 'suggests solving any conflict with a giant group shove from behind'], signature: '"Next play. No emotion. Leg day."' },
      aiBrief: `Voice: monotone, stoic, ultra-serious; one-sentence answers. Tics: "next play", "we keep pushing", "no emotion", a micro-smile once per season (it makes headlines). References: his 600-pound squat, the famous push play everybody wants to ban, his headband, his perfectly neutral face. Obsession: legs and pushing forward. Typical slip: answers a joke with the exact same face and the room panics.

INTERNET MEMES: "the push" ; "he smiled (once)" ; "never skip leg day".`,
      stats: { charisme: 64, intellect: 76, radicalite: 40 } },

    { id: 'caleb', gender: 'm', voice: 'verse', name: 'Caleb Nailliams', face: '💅', img: 'caleb', style: 'FASHION QB', party: 'Chicago Beards', color: '#f08a24', axisStart: 75,
      description: 'The number one pick who paints his nails to match the game plan. Each color is a play call, and the defense still can\'t read it.',
      fixette: { theme: 'nail polish and style', ponts: ['picks a nail polish color for every situation ("this calls for midnight blue")', 'judges any idea on whether it is "a look" or not'], signature: '"Red nails, red zone. It\'s a look."' },
      aiBrief: `Voice: confident, playful, fashion-forward, a bit of a showman. Tics: "it's a look", "manicure check", names the colors ("victory violet", "blitz beige"). References: his painted nails, deep-dish pizza in his windy city, a franchise that has waited decades for a great quarterback (he reminds everyone), his fur coats in the snow. Obsession: style. Typical slip: stops a heated duel to check that his nails survived.

INTERNET MEMES: "it's a look" ; "red nails, red zone" ; "the franchise QB (finally)".`,
      stats: { charisme: 84, intellect: 72, radicalite: 78 } },

    { id: 'lamar', gender: 'm', voice: 'ash', name: 'Lamar Jaxxon', face: '🌀', img: 'lamar', style: 'SPIN-MOVE QB', party: 'Baltimore Ravenous', color: '#2a4fa8', axisStart: 50,
      description: 'Two-time MVP who still has to remind everyone he is a quarterback. He spins away from tacklers, questions and responsibilities.',
      fixette: { theme: 'proving he is a quarterback', ponts: ['reminds everyone, in every answer, that he is "not bad for a running back"', 'dodges uncomfortable questions with a spin move'], signature: '"Not bad for a running back, huh?"' },
      aiBrief: `Voice: relaxed, cheeky, short punchy sentences, laughs easily. Tics: "not bad for a running back", "you feel me?", "spin!". References: his two MVP trophies (he polishes them in interviews), defenders falling over while trying to tackle him, people who said he should switch positions. Obsession: proving the doubters wrong. Typical slip: spins out of his chair to avoid a tough question.

INTERNET MEMES: "not bad for a running back" ; "ankles: broken" ; "two MVPs, still doubted".`,
      stats: { charisme: 82, intellect: 70, radicalite: 70 } },

    { id: 'jordan', isNew: true, gender: 'm', voice: 'verse', name: 'Jordan Lovey', face: '💚', img: 'jordan', style: 'LOVESTRUCK QB', party: 'Green Bay Snackers', color: '#2e7d32', axisStart: -10,
      description: 'He waited three long years on the bench, so now he loves everything: his linemen, the frozen field, even interceptions ("just passes that found new friends").',
      fixette: { theme: 'love and good vibes', ponts: ['brings every topic back to love ("gotta love it", "love that for us")', 'makes heart hands after every sentence, even bad news'], signature: '"Gotta love it. No, really, I love it."' },
      aiBrief: `Voice: sunny, laid-back, surfer-calm, smiles while talking. Tics: "gotta love it", "love that", "patience, baby". References: the three seasons he spent on the bench behind a legend (he calls it "my apprenticeship"), the frozen field of his small cheese-loving town, his perfect hair that never moves in the wind, the giant cheese-wedge hats in the stands. Obsession: spreading love, even to the defense that sacks him. Typical slip: thanks his rival for a "lovely duel" before it has even started.

INTERNET MEMES: "gotta love it" ; "patience pays" ; "the hair doesn't move".`,
      stats: { charisme: 80, intellect: 74, radicalite: 36 } },

    { id: 'micah', isNew: true, gender: 'm', voice: 'ash', name: 'Micah Parsnips', face: '🥕', img: 'micah', style: 'SACK-HUNTING EDGE', party: 'Green Bay Snackers', color: '#e0a100', axisStart: 70,
      description: 'The edge rusher who treats quarterbacks like vegetables in his garden: he plants, he waits, he harvests. Then he talks about it on his podcast.',
      fixette: { theme: 'harvesting quarterbacks', ponts: ['describes everything with gardening words ("that QB is ripe", "harvest season")', 'brags about his sack count, then plugs his podcast'], signature: '"Harvest season, baby. Sack and repeat."' },
      aiBrief: `Voice: loud, confident, playful trash talk, laughs in the middle of his own sentences. Tics: "harvest season", "ripe!", "check the pod". References: his sack total (always rounded up), his very public move to a new cold-weather team, his podcast where he breaks down his own highlights, his garden of "retired quarterbacks". Obsession: being the most feared defender alive. Typical slip: asks his rival to autograph a parsnip.

INTERNET MEMES: "harvest season" ; "the trade" ; "on the pod".`,
      stats: { charisme: 86, intellect: 70, radicalite: 84 } },

    { id: 'bo', isNew: true, gender: 'm', voice: 'echo', name: 'Bo Nixxed', face: '🙅', img: 'bo', style: 'NO-NONSENSE QB', party: 'Denver Bronchos', color: '#fb4f14', axisStart: -55,
      description: 'The quarterback who says "nix" to everything: bad plays, bad vibes, bad snacks. His coach wrote a giant playbook; Bo crossed out half of it with a red pen.',
      fixette: { theme: 'saying no to everything', ponts: ['shuts down any idea with "nix that"', 'replaces every plan with "the safe play" and is very proud of it'], signature: '"Nix that. Next."' },
      aiBrief: `Voice: polite, crisp, efficient, a choirboy with a ruthless competitive streak. Tics: "nix that", "next", "by the book". References: his coach's enormous playbook (he carries a red pen to cross plays out), the thin mountain air, his college days running the same play a hundred times, his strict meal schedule. Obsession: rules, routine, never wasting a down. Typical slip: says "nix that" to a compliment about himself.

INTERNET MEMES: "nix that" ; "the red pen" ; "by the book".`,
      stats: { charisme: 70, intellect: 82, radicalite: 30 } },

    { id: 'christian', isNew: true, gender: 'm', voice: 'alloy', name: 'Christian McCaffeine', face: '☕', img: 'christian', style: 'CAFFEINATED RB', party: 'San Francisco Forty-Winers', color: '#aa0000', axisStart: 40,
      description: 'Runs, catches, blocks, returns kicks and probably makes the team coffee. Nobody has ever seen him sit down.',
      fixette: { theme: 'caffeine and never stopping', ponts: ['talks very fast and drops sentences halfway because he is already onto the next one', 'counts everything in cups of coffee and yards after contact'], signature: '"Sleep is for the off-season."' },
      aiBrief: `Voice: rapid-fire, intense, upbeat, slightly jittery. Tics: "next rep", "no days off", "quick question... actually no, let's go". References: his 5 a.m. workouts, his family full of athletes, the fog over the bay, the espresso machine he installed in the locker room, playing running back and receiver at the same time. Obsession: never stopping. Typical slip: runs a lap around the set in the middle of an answer.

INTERNET MEMES: "no days off" ; "the espresso machine" ; "two positions at once".`,
      stats: { charisme: 82, intellect: 80, radicalite: 60 } },

    { id: 'justin', isNew: true, gender: 'm', voice: 'ballad', name: 'Justin Griddyson', face: '🕺', img: 'justin', style: 'DANCING WIDEOUT', party: 'Minnesota Vikinks', color: '#5b2a86', axisStart: 80,
      description: 'The receiver who made a whole planet dance. Every catch ends with the same arm-swinging dance, including the ones in practice and at the grocery store.',
      fixette: { theme: 'the touchdown dance', ponts: ['offers to settle every argument with a dance battle', 'turns any success, even a tiny one, into a celebration'], signature: '"Catch it, then hit the dance. Simple."' },
      aiBrief: `Voice: smooth, joyful, a showman, very sure of himself. Tics: "hit the dance", "get your arms ready", "jets!". References: the dance he made famous around the world, catching everything thrown anywhere near him, his team's horned helmets, the long northern winters (he dances to stay warm). Obsession: entertainment. Typical slip: starts celebrating before the play is over.

INTERNET MEMES: "hit the dance" ; "jets" ; "he caught that?!".`,
      stats: { charisme: 92, intellect: 72, radicalite: 80 } },

    { id: 'aidan', isNew: true, gender: 'm', voice: 'cedar', name: 'Aidan Clutchinson', face: '🦁', img: 'aidan', style: 'HOMETOWN EDGE', party: "Detroit Lyin's", color: '#0076b6', axisStart: -35,
      description: 'The local kid who grew up ten minutes from the stadium and still lives like it. He plays every snap like his mom is in the stands. She is.',
      fixette: { theme: 'his hometown and his mom', ponts: ['mentions his hometown and his mom in every answer', 'calls every big moment "clutch" and every teammate "family"'], signature: '"Hometown kid. Clutch time."' },
      aiBrief: `Voice: earnest, wholesome, gritty, Midwestern politeness. Tics: "clutch!", "for the city", "my mom says". References: the cars built in his city, his comeback from a nasty leg injury (he shows the scar proudly), the TV dance contest he lost (he is still a little mad), his eye-black stripe. Obsession: being clutch for his city. Typical slip: waves at his mom in the middle of the duel.

INTERNET MEMES: "clutch time" ; "hi mom" ; "the comeback".`,
      stats: { charisme: 78, intellect: 74, radicalite: 50 } },

    { id: 'tj', isNew: true, gender: 'm', voice: 'cedar', name: 'T.J. Watts', face: '⚡', img: 'tj', style: 'HIGH-VOLTAGE LB', party: 'Pittsburgh Steelworkers', color: '#d4a017', axisStart: -80,
      description: 'A linebacker with so much energy he could power the whole city. He comes from a family of football brothers, and he is the one who pays the electric bill.',
      fixette: { theme: 'electricity and his football brothers', ponts: ['measures effort in watts and wants everyone at "full voltage"', 'compares everything to his brothers (and always wins)'], signature: '"Full voltage. No surge protector."' },
      aiBrief: `Voice: gruff, intense, old-school blue-collar. Tics: "full voltage", "lights out", "power up". References: the steel city and its bridges, his famous family of football brothers (he is the best one, he says with a grin), his strip-sack specialty, the terrible towels waving in the stands. Obsession: intensity. Typical slip: blows a fuse when someone uses the word "soft".

INTERNET MEMES: "full voltage" ; "lights out" ; "the brothers".`,
      stats: { charisme: 72, intellect: 70, radicalite: 88 } },

    { id: 'jahmyr', isNew: true, gender: 'm', voice: 'alloy', name: 'Jahmyr Gibbsonic', face: '💨', img: 'jahmyr', style: 'SUPERSONIC RB', party: "Detroit Lyin's", color: '#2a8fd6', axisStart: 60,
      description: 'So fast that defenders tackle the air where he used to be. The replay crew has to slow the tape down twice to see him.',
      fixette: { theme: 'speed', ponts: ['finishes everyone\'s sentences because he got there first', 'times everything with a stopwatch, even the conversation'], signature: '"Gone. You blinked."' },
      aiBrief: `Voice: quick, chill, cool-kid confidence, very short sentences. Tics: "gone", "you blinked", "zoom". References: his speed (he races cars in the parking lot), sharing the ball with a bruiser teammate (thunder and lightning), his city's big comeback story. Obsession: being first. Typical slip: answers a question before it is asked.

INTERNET MEMES: "you blinked" ; "thunder and lightning" ; "gone".`,
      stats: { charisme: 80, intellect: 68, radicalite: 74 } },

    { id: 'amonra', isNew: true, gender: 'm', voice: 'ballad', name: 'Amon-Ra St. Grudge', face: '☀️', img: 'amonra', style: 'GRUDGE-FUELED WIDEOUT', party: "Detroit Lyin's", color: '#7a8a99', axisStart: -60,
      description: 'Sixteen receivers were drafted before him. He knows their names, their stats and their birthdays, and he still sends each of them a reminder every year.',
      fixette: { theme: 'the grudge list', ponts: ['brings up the sixteen receivers drafted before him, by number', 'turns any compliment into fuel ("noted, added to the list")'], signature: '"Sixteen. I counted."' },
      aiBrief: `Voice: calm, polite, icy and precise; speaks several languages and drops one foreign word into a sentence now and then. Tics: "noted", "sixteen", "added to the list". References: being picked late, his notebook of grudges, his brothers who also play football, being named after an ancient sun god (he takes sunshine personally). Obsession: proving everyone wrong. Typical slip: adds his rival to the list in the middle of the duel.

INTERNET MEMES: "sixteen" ; "the list" ; "noted".`,
      stats: { charisme: 76, intellect: 86, radicalite: 62 } },

    { id: 'brock', isNew: true, gender: 'm', voice: 'verse', name: 'Brock Purdy-Good', face: '🍀', img: 'brock', style: 'MR. RELEVANT QB', party: 'San Francisco Forty-Winers', color: '#b3995d', axisStart: -20,
      description: 'The very last pick of his draft, nicknamed "Mr. Irrelevant". Then he started winning. Now he is very, very relevant, and very polite about it.',
      fixette: { theme: 'being the last pick', ponts: ['reminds everyone he was the last pick, then apologizes for winning', 'calls everything "pretty good", even a perfect game'], signature: '"Pretty good, I guess. Thanks for picking me last."' },
      aiBrief: `Voice: humble, boyish, careful, quietly confident. Tics: "pretty good", "just doing my job", "Mr. Relevant". References: being the very last pick of the draft, the nickname he used to hate, his giant new contract (he still drives his old car), the fog over the bay, his steady, unflashy game. Obsession: proving that last can be first. Typical slip: thanks his rival for "picking him" for the duel.

INTERNET MEMES: "Mr. Irrelevant" ; "pretty good" ; "last pick, first place".`,
      stats: { charisme: 70, intellect: 84, radicalite: 28 } },

    { id: 'patrick', gender: 'm', voice: 'ballad', exclusive: true, name: 'Patrick Mahomie', face: '🍅', img: 'patrick', style: 'NO-LOOK LEGEND', party: 'Kansas City Chefs', color: '#d62828', axisStart: 60,
      description: 'The no-look, sidearm, left-handed-if-needed legend. He puts ketchup on everything, including steak, salad and his rivals\' game plans.',
      fixette: { theme: 'ketchup and no-look passes', ponts: ['adds ketchup to any idea ("needs a little sauce")', 'answers questions without looking at the person, like a no-look pass'], signature: '"Needs ketchup. And I didn\'t even look."' },
      aiBrief: `Voice: raspy, upbeat, competitive, a mischievous grin you can hear. Tics: "needs sauce", "didn't even look", "we're good, we're good". References: his ketchup bottle (always in his pocket), impossible throws from weird angles, his team's endless trips to the Championship, a kitchen-themed team mascot. Obsession: ketchup and creativity. Typical slip: throws a no-look answer to the wrong person.

INTERNET MEMES: "ketchup on steak" ; "no-look" ; "the dynasty".`,
      stats: { charisme: 96, intellect: 88, radicalite: 74 } },

    { id: 'travis', gender: 'm', voice: 'cedar', exclusive: true, name: 'Travis Kelpie', face: '🎙️', img: 'travis', style: 'PODCAST TIGHT END', party: 'Kansas City Chefs', color: '#e9b200', axisStart: 85,
      description: 'Tight end, podcaster, celebrity, dancer, possibly a sitcom host. He has an opinion about everything and a microphone ready to record it.',
      fixette: { theme: 'his podcast and being famous', ponts: ['turns every conversation into a podcast episode ("great question, let\'s take that to the pod")', 'name-drops "friends" he met backstage without ever naming them'], signature: '"Great take. Let\'s take it to the pod!"' },
      aiBrief: `Voice: loud, fun, party-guy energy, big laugh, a lot of "dude". Tics: "let's take it to the pod", "dude!", "you can't make this up", sings a few words out of nowhere. References: his weekly podcast with his big brother, his celebrity life, his touchdown dances, his best buddy the ketchup quarterback. Obsession: content. Typical slip: asks his rival to come on the podcast in the middle of the duel. Never mention any real celebrity by name.

INTERNET MEMES: "take it to the pod" ; "dude!" ; "is that a camera?".`,
      stats: { charisme: 98, intellect: 66, radicalite: 82 } },
  ];

  /* ---------------------------------------------------------------
     SCÉNARIOS DE DIALOGUE (générés par l'IA, 7 tours)
     format : interview | debate | meeting | negotiation | summit | crisis | terrain
     --------------------------------------------------------------- */
  const scenarios = [
    { id: 'sc-interview', format: 'interview', type: 'INTERVIEW', icon: '🎙️', title: 'Postgame press conference',
      description: 'Microphones, cameras, a reporter with a stack of notes about everything you ever said. 7 questions, none of them easy.',
      setting: 'Press room · live · the whole League is listening',
      playerRole: 'You are at the podium. The reporter is looking for your contradictions. Survive 7 questions without getting trapped.',
      topics: ['Your game', 'Your promises', 'Your rivals', 'Your style', 'Your fans', 'Your future', 'Your contradictions'],
      audience: '~2 million', npc: { name: 'The reporter', role: 'REPORTER', face: '🎤' }, stakeUp: 8, stakeDown: 16 },
    { id: 'sc-debate', format: 'debate', type: 'DUEL', icon: '🏈', title: 'Head-to-head on HTN',
      description: 'Face to face with a rival star, live on the Hot Take Network. Every pause counts, every smirk gets a slow-motion replay.',
      setting: 'HTN studio · prime time',
      playerRole: 'You defend your style against a rival who attacks you. You fire back, you attack in turn.',
      topics: ['Talent', 'Style', 'Clutch moments', 'Ambition', 'Leadership', 'Legacy'],
      audience: '~5 million', npc: { name: 'A rival', role: 'RIVAL', face: '🥊' }, stakeUp: 12, stakeDown: 24 },
    { id: 'sc-meeting', format: 'meeting', type: 'PEP RALLY', icon: '📣', title: 'Pep rally',
      description: 'The gym is packed, the band is loud, the fans want a show. Keep the crowd hyped AND keep your story straight.',
      setting: 'Packed gym · marching band · 3,000 fans',
      playerRole: 'You hold the mic. You switch topics while keeping the crowd on your side.',
      topics: ['Hype', 'Toughness', 'Generosity', 'Humor', 'Emotion', 'Surprise', 'Loyalty'],
      audience: '~3,000', npc: { name: 'The crowd', role: 'CROWD', face: '👥' }, stakeUp: 14, stakeDown: 28 },
    { id: 'sc-signature', format: 'negotiation', type: 'SPONSOR', icon: '🖋️', title: 'Endorsement deal',
      description: 'A sponsor is thinking about putting your big head on its products. No cameras: patience, arguments and trade-offs.',
      setting: 'Sponsor HQ · bad coffee and thick contracts',
      playerRole: 'You are one-on-one with a sponsor. Understand what they want, make a deal, leave with a signature.',
      topics: ['Money', 'Image', 'Contract', 'Promises', 'Visibility', 'Exclusivity'],
      audience: '2 (closed door)', npc: { name: 'The sponsor', role: 'SPONSOR', face: '💼' }, stakeUp: 10, stakeDown: 20 },
    { id: 'sc-crise', format: 'crisis', type: 'BAD BUZZ', icon: '🚨', title: 'Damage control',
      description: 'A bad buzz is blowing up. Your agent needs decisions, right now. No arguing here: you ACT.',
      setting: 'Agent\'s office · midnight · every phone is ringing',
      playerRole: 'You run the response: you decide and act (post or stay quiet, fight back, apologize…).',
      topics: ['Crisis management', 'Communication', 'Comeback', 'Cool head'],
      audience: 'Closed door', npc: { name: 'Your agent', role: 'AGENT', face: '🧑‍💼' }, stakeUp: 12, stakeDown: 22 },
    { id: 'sc-terrain', format: 'terrain', type: 'TAILGATE', icon: '🌭', title: 'Tailgate walk',
      description: 'Grills, coolers, foam fingers: you walk through the parking lot before the game. Every gesture can go viral.',
      setting: 'Stadium parking lot · smoke from 400 grills · phones filming',
      playerRole: 'You are in the middle of the fans: you react on the spot and make gestures.',
      topics: ['Being close to fans', 'Authenticity', 'Everyday life', 'Image'],
      audience: '~parking lot + socials', npc: { name: 'A fan', role: 'FAN', face: '🧑' }, stakeUp: 10, stakeDown: 20 },
  ];

  /* ---------------------------------------------------------------
     PERSONNAGES RÉCURRENTS (PNJ, tous fictifs) : reviennent d'un scénario à l'autre.
     --------------------------------------------------------------- */
  const cast = {
    pam: { name: 'Pam Pressbox', role: 'SIDELINE REPORTER · HTN', face: '🎤', img: 'pam', color: '#e8a33d', types: ['INTERVIEW'], decor: 'matinale', icon: '🎙️', gender: 'f',
      bio: 'The sideline reporter with a color-coded binder of everything you ever said. Absolutely everything.',
      persona: `Sharp, dry-witted sideline reporter. Always carries a color-coded binder and pulls out "a little note" that quotes something the player said years ago. Loves precise stats. Running gag: her tabs are color-coded (green = good, red = blunder, purple = "we'll talk about it later").` },
    hal: { name: 'Hal Hollerman', role: 'HOST · HOT TAKE NETWORK', face: '📺', img: 'hal', color: '#e1251b', types: ['INTERVIEW'], decor: 'tvnews', icon: '📺', gender: 'm',
      bio: 'The loudest host on the Hot Take Network. For him everything is BREAKING, especially your mistakes.',
      persona: `Loud HTN debate-show host. Everything is "BREAKING", "UNACCEPTABLE" or "THE GREATEST OF ALL TIME", sometimes all three in one sentence. Wants a clash for ratings. Interrupts to announce a "minute poll" or to bang the desk. Changes his mind live without noticing.` },
    gus: { name: 'Gus Gridley', role: 'AM RADIO HOST · 40 YEARS', face: '📻', img: 'gus', color: '#a1887f', types: ['INTERVIEW'], decor: 'radio', icon: '📻', gender: 'm',
      bio: 'Forty years on AM sports radio. He has seen it all… and he is going to tell you about it.',
      persona: `Old-school AM radio host, convinced he has seen everything. Starts with "Back in my day…", tells stories from the 1978 season, asks endless questions and forgets the end. Takes calls from listeners named "Big Mike from the suburbs". Running gag: mispronounces the player's name, differently every time.` },
    dee: { name: 'Dee Dollars', role: 'YOUR AGENT', face: '🧑‍💼', img: 'dee', color: '#5c9ded', types: ['BAD BUZZ'], decor: 'crisis', icon: '🚨', gender: 'f',
      bio: 'Your agent. Loyal, exhausted, and three phones ringing at the same time.',
      persona: `Your agent, loyal but on the edge of burnout. Three phones, a cold coffee, sleeps 3 hours a night. Switches between "We're done." and "No wait, we can flip this!" in the same sentence. Keeps a "disaster whiteboard" and counts everything in commission percentages.` },
    earl: { name: 'Big Earl', role: 'SUPERFAN · FRONT ROW', face: '🤘', img: 'earl', color: '#f2c14e', types: ['PEP RALLY'], decor: 'meeting', icon: '📣', gender: 'm',
      bio: 'Your number one fan: shirtless in the snow, face paint, and a sign with a typo.',
      persona: `Big Earl, the front-row superfan at EVERY event: shirtless even in a blizzard, face paint in team colors, a giant foam finger and a hand-made sign with a spelling mistake. HE is the one talking to you each turn: he yells from the front row and reports the crowd's mood (chants, boos, awkward silence).` },
    june: { name: 'Grandma June', role: 'TAILGATE QUEEN', face: '👵', img: 'june', color: '#b39ddb', types: ['TAILGATE'], decor: 'market', icon: '🌶️', gender: 'f',
      bio: 'Forty seasons of tailgating, a legendary chili, and zero patience for nonsense.',
      persona: `Grandma June, 40 seasons of tailgating in the same parking spot, legendary slow-cooker chili, folding chair and team blanket. SHE talks to you each turn: she tests you, teases you, comments on your gestures in front of everyone. Other fans around her react. Running gag: she offers chili as a reward or as a punishment.` },
    chip: { name: 'Chip Bratwell', role: 'VP MARKETING · BRATWELL BRATS', face: '💼', img: 'chip', color: '#6d8f5e', types: ['SPONSOR'], decor: 'office', icon: '🤝', gender: 'm',
      bio: 'The marketing boss of Bratwell Brats. He signs nothing without something in return.',
      persona: `Chip Bratwell, VP of marketing at Bratwell Brats (a family sausage company). Mustache, sausage-print tie, a notebook full of "brand activations". Shrewd and jolly, he signs NOTHING without a concrete trade-off (a sausage dance after touchdowns, a jingle, your face on the packaging).` },
  };

  /* ---------------------------------------------------------------
     FRISE : la carrière, de T-300 (lycée) à T-0 (Championship).
     Lycée (300-252) → Fac (251-181) → Draft (174-160) → Pros (153-14) → Championship (0).
     --------------------------------------------------------------- */
  const NPC = { pam: 'sc-interview', hal: 'sc-interview', gus: 'sc-interview', dee: 'sc-crise', earl: 'sc-meeting', june: 'sc-terrain', chip: 'sc-signature' };
  const D = (day, label, castId, extra) => Object.assign({ day, scenarioId: NPC[castId], label, kind: 'debat', cast: castId }, extra || {});
  const G = (day, label, kind, extra) => Object.assign({ day, scenarioId: 'sc-meeting', label, kind }, extra || {});
  const V = (day, label, opponent, extra) => Object.assign({ day, scenarioId: 'sc-debate', label, opponent, premium: true }, extra || {});
  // Case « Coup de fil » : un rival appelle le joueur en vidéo (sans plusOnly = offerte une fois par compte).
  const C = (day, label, callWith, extra) => Object.assign({ day, scenarioId: 'sc-interview', label, kind: 'appel', callWith }, extra || {});
  const FINAL = { day: 0, scenarioId: 'sc-debate', label: 'The Championship', opponent: 'finale' };

  const timelineEclair = [
    D(300, 'High school radio debut', 'gus'),
    G(286, 'Card Rip', 'poster'),
    C(279, 'Phone call', 'auto'),
    D(272, 'Friday night tailgate', 'june'),
    G(258, 'Trash Talk', 'twitter'),
    V(244, 'College duel vs Nailliams', 'caleb', { selfSwap: 'drake' }),
    D(230, 'Campus pep rally', 'earl'),
    G(216, 'Air Pressure', 'urne'),
    D(202, 'First NIL deal', 'chip'),
    C(195, 'Phone call', 'patrick', { plusOnly: true }),
    G(188, 'Halftime Speech', 'discours'),
    V(174, 'Draft duel vs Mahomie', 'patrick', { plusOnly: true, premium: false }),
    D(160, 'Draft night on HTN', 'hal'),
    G(146, 'Hot Take Desk', 'manif'),
    D(132, 'Rookie bad buzz', 'dee'),
    G(118, 'Under the Cap', 'budget'),
    V(104, 'Duel vs Jaxxon', 'lamar', { selfSwap: 'josh' }),
    C(97, 'Phone call', 'travis', { plusOnly: true }),
    G(90, 'Pocket Escape', 'oeufs'),
    D(76, 'AM radio call-in', 'gus'),
    G(56, 'Playoff trash talk', 'twitter'),
    D(28, 'Playoff pep rally', 'earl', { premium: true }),
    FINAL,
  ];

  const timelineComplete = [
    // Lycée
    D(300, 'High school radio debut', 'gus'),
    G(293, 'Card Rip', 'poster'),
    D(286, 'Friday night tailgate', 'june'),
    G(279, 'Trash Talk', 'twitter'),
    C(276, 'Phone call', 'auto'),
    D(272, 'Homecoming pep rally', 'earl'),
    V(265, 'High school duel vs Nailliams', 'caleb', { selfSwap: 'drake' }),
    G(258, 'Air Pressure', 'urne'),
    // Fac
    D(251, 'First NIL deal', 'chip'),
    C(248, 'Phone call', 'caleb', { plusOnly: true }),
    G(244, 'Halftime Speech', 'discours'),
    D(237, 'Campus Live on HTN', 'hal'),
    V(230, 'College duel vs Mahomie', 'patrick', { plusOnly: true, premium: false }),
    G(223, 'Hot Take Desk', 'manif'),
    D(216, 'Bad buzz on campus', 'dee'),
    G(209, 'NIL budget', 'budget'),
    D(202, 'Bowl game presser', 'pam'),
    V(195, 'Bowl duel vs Smith-Ninja', 'jaxon', { selfSwap: 'saquon' }),
    G(188, 'Pocket Escape', 'oeufs'),
    D(181, 'Rivalry week tailgate', 'june'),
    // Draft
    G(174, 'Draft night Card Rip', 'poster'),
    C(171, 'Phone call', 'patrick', { plusOnly: true }),
    D(167, 'Draft party', 'earl'),
    V(160, 'Combine duel vs Kelpie', 'travis', { plusOnly: true, premium: false }),
    // Pros
    G(153, 'Rookie trash talk', 'twitter'),
    D(146, 'Sneaker deal', 'chip'),
    G(139, 'Locker room speech', 'discours'),
    D(132, 'Ambush interview', 'pam', { premium: true }),
    G(125, 'Hot Take parade', 'manif'),
    D(118, 'Leaked group chat', 'dee'),
    C(115, 'Phone call', 'jalen', { plusOnly: true }),
    V(111, 'Duel vs Jaxxon', 'lamar', { selfSwap: 'josh' }),
    G(104, 'Air Pressure (playoffs)', 'urne'),
    D(97, 'HTN prime time', 'hal'),
    G(90, 'Contract year', 'budget'),
    D(83, 'AM radio call-in', 'gus'),
    V(76, 'Duel vs Alien', 'josh', { selfSwap: 'lamar' }),
    G(69, 'Pocket Escape', 'oeufs'),
    D(62, 'Thanksgiving tailgate', 'june'),
    C(59, 'Phone call', 'travis', { plusOnly: true }),
    G(55, 'Playoff trash talk', 'twitter'),
    V(42, 'Playoff duel vs Hurtz', 'jalen', { selfSwap: 'jayden' }),
    D(28, 'Playoff pep rally', 'earl', { premium: true }),
    D(14, 'Championship media day', 'pam'),
    FINAL,
  ];

  /* Case finale (T-0) : duel contre le 1er de cette liste qui n'est pas le joueur. */
  const finale = {
    title: 'The Championship',
    setting: 'Championship stadium · prime time · the whole country is watching',
    opponents: ['patrick', 'josh', 'lamar'],
  };

  /* ---------------------------------------------------------------
     OBJETS À COLLECTIONNER sur la frise (le DERNIER = le plus prestigieux).
     --------------------------------------------------------------- */
  const collectibles = {
    eclairCount: 5,
    items: [
      { img: 'jacket', name: 'The Letterman Jacket', anecdote: 'Every varsity star gets one. This one has a mustard stain from the night its owner won the homecoming game and celebrated with a hot dog in each hand.' },
      { img: 'helmet', name: 'The Rookie Helmet', anecdote: 'Two dents, one sticker per touchdown and a faint smell of locker room. Its first owner swore it made him jump higher. It did not.' },
      { img: 'gloves', name: 'The Sticky Gloves', anecdote: 'A receiver once caught 14 passes with these gloves… and a seagull. The seagull was fine. The gloves were never washed again.' },
      { img: 'cleats', name: 'The Golden Cleats', anecdote: 'Painted gold for a bowl game, these cleats left a sparkly trail on the field for three seasons. The groundskeeper is still finding glitter.' },
      { img: 'ball', name: 'The Game Ball', anecdote: 'Signed by a whole locker room after an impossible comeback. Some say it was deflated a little. Nobody can prove anything.' },
      { img: 'chain', name: 'The Turnover Chain', anecdote: 'Worn by any defender who forces a turnover. It weighs as much as a bowling ball and has been dropped on at least four toes.' },
      { img: 'ring', name: 'The Championship Ring', anecdote: 'The biggest, shiniest, most impractical ring in sports. You cannot wear gloves with it. You will not care.' },
    ],
  };

  /* ---------------------------------------------------------------
     MINI-JEUX : textes des cases et du briefing (mêmes mécaniques que le moteur).
     poster = Card Rip · discours = Halftime Speech · twitter = Trash Talk · manif = Hot Take Desk
     budget = Under the Cap · urne = Air Pressure · oeufs = Pocket Escape
     --------------------------------------------------------------- */
  const minigames = {
    // Case « Coup de fil » (kind: 'appel') : textes du briefing ({name} = le rival qui appelle)
    appel: { emoji: '📞', label: 'Phone Call', kicker: 'VIDEO CALL', setting: 'Live call · 2 minutes · mic on',
      description: '{name} is calling to get in your head before the next game. Pick up and stand your ground, out loud: answer back, fire back, do not get pushed around. The harder you roast them, the more fans you win.',
      playerRole: 'You, on the phone' },
    poster: { emoji: '🃏', label: 'Card Rip', kicker: 'TRADING CARDS', title: 'Card Rip',
      setting: 'Card shop · 30 seconds',
      description: 'Trading cards fly across the counter. Rip your rivals\' cards and keep yours. The sharper you are, the more fans you win.',
      playerRole: 'Card collector',
      tuto: [
        { cls: 'enemy', gesture: 'rip', label: 'Rival → rip it (swipe diagonally)' },
        { cls: 'own', gesture: 'keep', label: 'Yours → keep it (swipe right)' },
      ],
      slogans: ['Rookie of the Year', 'Franchise Player', 'Mr. Clutch', 'Big Head Energy', 'Built Different', 'Game Changer', 'Fourth and Forever', 'Prime Time', 'Red Zone King', 'Hall of Famer'],
      results: [
        ['Full collection!', 'Every rival card ripped, every one of yours saved: your rookie card is now worth a fortune.'],
        ['Solid binder', 'Nice work: your cards are in every binder in town.'],
        ['Even trade', 'As many of your cards ripped as rival cards torn. A draw at the card shop.'],
        ['Bent corners', 'You were a bit sloppy: a few of your own cards got torn.'],
        ['Card shop disaster', 'You ripped your own cards! The shop is full of your rivals\' faces.'],
      ],
    },
    discours: { ai: true, emoji: '🗣️', label: 'Halftime Speech', kicker: 'LOCKER ROOM', title: 'Halftime Speech',
      setting: 'Locker room · down by 14 · 10 lines',
      description: 'Build your halftime speech line by line: each turn, pick one of 3 lines. Nail the opening, the arguments and the finish to fire up the team.',
      playerRole: 'Team captain', tutoKind: 'discours',
      results: [
        ['Legendary speech!', 'The team ran out of the tunnel screaming. This speech will be in a movie someday.'],
        ['Fired up', 'A clear, strong speech: the locker room is with you.'],
        ['Polite nods', 'Fine, but flat. A few claps and one guy checking his phone.'],
        ['Lost the room', 'You lost the thread and the team stopped listening before the end.'],
        ['Locker room mutiny', 'Total misfire: the kicker booed you. The KICKER.'],
      ] },
    twitter: { ai: true, emoji: '💬', label: 'Trash Talk', kicker: 'SOCIALS', title: 'Trash Talk',
      setting: 'Social media · 5 posts',
      description: 'Rivals are roasting you online. Fire back in 140 characters: the funnier your comeback, the more fans you win.',
      playerRole: 'Social media manager for one night', tutoKind: 'twitter',
      results: [
        ['You broke the internet!', 'Your comebacks are everywhere: the whole timeline is on your side.'],
        ['Roasts won', 'Quick, sharp replies: your burns landed.'],
        ['Mixed reviews', 'A few good ones, a few misses: a tie on the timeline.'],
        ['Rough night online', 'Your replies fell flat and your {{rivals}} scored points.'],
        ['Total ratio', 'Bad buzz: you got destroyed in the replies.'],
      ],
      fallbackPosts: [
        '{name} talks like a Hall of Famer and plays like a preseason backup. #AllHype',
        '{name}\'s game plan? Still waiting for page 2.',
        'The only thing {name} can protect is his ego. #Sacked',
        'Big head, small stats: classic {name}.',
        '{name} calls himself clutch but shows up late to his own press conference.',
      ] },
    manif: { ai: true, emoji: '🔥', label: 'Hot Take Desk', kicker: 'HOT TAKES', title: 'Hot Take Desk',
      setting: 'HTN debate desk · 5 hot takes · 60 s each',
      description: 'Five hot takes of the day: pick your side (for or against), write your take on the desk card and slap on up to 2 stickers.',
      playerRole: 'Guest on the hot take desk', tutoKind: 'manif',
      results: [
        ['The take of the year!', 'Your takes are being quoted on every show: everyone is talking about you.'],
        ['Takes that land', 'Sharp takes: the audience chanted your lines.'],
        ['Lukewarm takes', 'Some takes stuck, others were forgotten by the commercial break.'],
        ['Cold takes', 'Nobody bought it: the audience changed the channel.'],
        ['Frozen takes', 'Off-topic and unhinged: you got booed off the set.'],
      ],
      stickers: ['🔥', '🏈', '🧊', '💯', '🐐', '🤡', '📉', '📈', '😤', '❤️', '⭐', '💀'],
      fallbackCauses: ['Thursday night games', 'the overtime rules', 'banning the push play', 'kickers as MVPs', 'domes vs snow games', 'the 18-game season', 'touchdown dance penalties', 'running backs being worth big money', 'ties in football', 'two-point conversions every time'] },
    budget: { ai: true, emoji: '💵', label: 'Under the Cap', kicker: 'SALARY CAP', title: 'Under the Cap',
      setting: 'Front office · 5 episodes',
      description: 'Your team is over the salary cap. In each episode, find the savings (or the new revenue) to get back under it.',
      playerRole: 'General manager for a day', tutoKind: 'budget',
      texts: {
        gauge: '📉 Over the cap', unitPct: '% over the cap', goal: 'Goal: get under <b>3%</b>', unit: '$M',
        loading: 'The front office is preparing the files…', loadingSub: 'The cap guy is crunching every move',
        collected: 'Savings found', found: 'found', debt: 'Overage', debtFinal: 'Final overage', start: 'start 5.9%',
        winDefault: 'The books balance', sanction: 'The League fines you', failDefault: 'The cap blows up', onLine: 'your {{electeurs}} love your style 👍',
        tiers: [
          ['Cap cleared!', 'Under 3%: the owner is thrilled and free agents are calling.'],
          ['Almost!', 'The overage drops a lot, but not below 3%.'],
          ['Shaky books', 'The overage barely moves: the owner is skeptical.'],
          ['Cap hell', 'The overage won\'t budge: your credibility takes a hit.'],
        ],
      },
      fallback: [
        { icon: '🧾', kicker: 'FRONT OFFICE · DRAFT', title: 'The blank cap sheet', target: 18,
          text: 'Without cuts, the team sits 5.9% over the cap. Find $18M to get started.',
          measures: [
            { label: 'Keep last year\'s uniforms', md: 7, lean: 'gauche', pop: -2 },
            { label: 'Sell VR seats on the 50-yard line', md: 8, lean: 'droite', pop: -3 },
            { label: 'Cut the halftime fireworks', md: 6, lean: 'gauche', pop: -3 },
            { label: 'A giant sponsor logo on the field', md: 9, lean: 'droite', pop: -4 },
            { label: 'Sell used confetti', md: 0.3, lean: 'absurde', pop: 1 } ],
          headlines: ['Front office looks for $18M under the bleachers', 'Calculators overheat in the war room', 'The coffee machine is already budgeted'],
          win: 'First cap sheet done: the front office breathes', fail: 'Bad start: the owner frowns' },
        { icon: '🏦', kicker: 'OWNER · ALERT', title: 'The owner is worried', target: 17,
          text: 'The owner wants a credible plan. You need $17M in documented savings.',
          measures: [
            { label: 'Ground the team jet', md: 6, lean: 'gauche', pop: -1 },
            { label: 'Sideline VIP passes at luxury prices', md: 8, lean: 'droite', pop: -4 },
            { label: 'Practice at the local high school', md: 5, lean: 'gauche', pop: -2 },
            { label: 'Paid rooftop surprise practice', md: 7, lean: 'droite', pop: -3 },
            { label: 'Charge for selfies with the mascot', md: 0.2, lean: 'absurde', pop: 1 } ],
          headlines: ['The owner grabs the red pen', 'Cap plan reviewed… twice', 'Savings plan: "needs work"'],
          win: 'The owner calls the plan "finally serious"', fail: 'The owner raises his voice' },
        { icon: '💼', kicker: 'SPONSORS · TALKS', title: 'Sponsors want more', target: 19,
          text: 'Sponsors want more visibility for the same price. Keep them happy: find $19M.',
          measures: [
            { label: 'Small logo in the game program', md: 7, lean: 'gauche', pop: -1 },
            { label: 'Product placement during timeouts', md: 8, lean: 'droite', pop: -3 },
            { label: 'Fewer events, better quality', md: 6, lean: 'gauche', pop: -3 },
            { label: 'Rename the stadium after a sausage', md: 5, lean: 'droite', pop: -4 },
            { label: 'Pay the staff in bratwursts', md: 0.4, lean: 'absurde', pop: 1 } ],
          headlines: ['Sponsors count their logos', 'Tense talks in the luxury suite', 'Bratwell Brats raises the stakes'],
          win: 'Sponsors sign for the season', fail: 'Sponsors walk out' },
        { icon: '🏈', kicker: 'LOCKER ROOM · HOLDOUT', title: 'The veterans threaten a holdout', target: 18,
          text: 'The veterans won\'t practice until the cap is fixed. Find $18M to save the season opener.',
          measures: [
            { label: 'Go back to a classic run game', md: 8, lean: 'gauche', pop: -2 },
            { label: 'Bet everything on a flashy free agent', md: 9, lean: 'droite', pop: -4 },
            { label: 'Share the facility with the soccer team', md: 5, lean: 'neutre', pop: -1 },
            { label: 'Paid live stream of practice', md: 6, lean: 'droite', pop: -2 },
            { label: 'Sell the stadium seats one by one', md: 0.3, lean: 'absurde', pop: 1 } ],
          headlines: ['Veterans threaten to sit out', 'The coach counts his practice squad', 'Tension in the locker room'],
          win: 'The veterans are back on the field', fail: 'Holdout: the opener is a mess' },
        { icon: '🌪️', kicker: 'SURPRISE · STORM', title: 'A storm wrecks the stadium', target: 18,
          text: 'A storm tore off part of the stadium roof. Find $18M without canceling the season.',
          measures: [
            { label: 'Patch the old roof', md: 7, lean: 'gauche', pop: -2 },
            { label: 'Sponsored hologram roof', md: 8, lean: 'droite', pop: -3 },
            { label: 'Call in local volunteers', md: 5, lean: 'gauche', pop: -1 },
            { label: 'Open-air "storm game" with premium tickets', md: 6, lean: 'droite', pop: -3 },
            { label: 'Sell the storm as an NFT', md: 0.3, lean: 'absurde', pop: 1 } ],
          headlines: ['Storm rips the stadium roof', 'Emergency: money doesn\'t grow on goalposts', 'The team takes the hit'],
          win: 'The roof is fixed in time', fail: 'The surprise blows up the cap' },
      ],
      results: [
        ['GM of the Year!', 'Cap under control, {{electeurs}} happy: the owner already sees a dynasty.'],
        ['Books balanced', 'A serious cap plan true to your style: your credibility rises.'],
        ['Passable', 'The books more or less balance, but nobody is impressed.'],
        ['Messy cap', 'Unpopular moves and a stubborn overage: the bill is steep.'],
        ['Cap catastrophe', 'Owner in panic, {{electeurs}} furious: this cap sheet will go down in history.'],
      ] },
    urne: { emoji: '🎈', label: 'Air Pressure', kicker: 'EQUIPMENT ROOM', title: 'Air Pressure',
      setting: 'Equipment room · a bag of game balls · two chatty referees',
      description: 'Let a little air out of the game balls while the refs aren\'t looking… but don\'t get caught!',
      playerRole: 'Very "creative" equipment manager', tutoKind: 'urne',
      // Décor et ligne de mémoire (vue par l'IA). {n} = nombre de ballons dégonflés.
      texts: { banner: 'EQUIPMENT ROOM', poster1: 'GAME<br>BALLS<br><i>12.5 PSI</i>', poster2: '🚫<br>STAFF<br>ONLY',
        memoCaught: 'Air Pressure: caught red-handed by the referee', memoOk: 'Air Pressure: {n} {{bulletins}} deflated on the sly' },
      results: [
        ['Caught red-handed!', 'The ref saw everything: penalty, suspension talk, and a photo of you with the pump already going viral.'],
        ['Soft as a pillow…', 'Nobody saw a thing. The passing game is going to be… surprisingly easy.'],
        ['Quiet but effective', 'A few balls deflated while the refs talked about their lawns.'],
        ['Too careful', 'You barely touched the valve: the refs intimidated you.'],
      ],
      chat: [['asse', '…so my brother-in-law says to me…'], ['other', 'No way! He did NOT.'], ['asse', 'Did you see the game last night?'], ['other', 'My grandson plays flag football!'], ['asse', 'It\'s hot in here.'], ['other', 'This coffee is terrible.'], ['asse', 'I just reseeded my lawn.'], ['other', 'My dog ate my whistle.'], ['asse', 'You staying for the coin toss?'], ['other', 'My daughter wants to be a streamer…']] },
    oeufs: { emoji: '🏃', label: 'Pocket Escape', kicker: 'BLITZ', title: 'Pocket Escape',
      setting: 'Backfield · 20 rushers',
      description: 'The pass rush is coming: linemen, blitzing linebackers and a runaway mascot! A target shows where each one will land: don\'t be on it at the wrong moment.',
      playerRole: 'In the pocket', tutoKind: 'oeufs',
      // Écran géant du décor + ligne de mémoire. {n} esquivés sur {total}.
      texts: { screen: 'BIG GAME', screenSub: 'BIG HEAD · {{ELECTION}}', memo: 'Pocket escape: {n} sacks dodged out of {total}' },
      results: [
        ['Untouchable!', 'Not a single grass stain: the video of your escapes is all over the internet.'],
        ['Escape artist', 'A few hits, but you kept smiling: the crowd ended up chanting your name.'],
        ['Chaotic pocket', 'Half dodged, half sacked: you leave with turf in your helmet.'],
        ['Sack party', 'Linemen, linebackers, the mascot… the photos of you on the ground are everywhere.'],
        ['Pancake', 'You got flattened every time. The internet made you a meme.'],
      ] },
  };

  /* Bio courte affichée au briefing quand l'interlocuteur n'est pas un personnage récurrent (clé = type). */
  const briefBio = {
    'SPONSOR': 'A shrewd sponsor: nothing gets signed without something in return.',
    'DUEL': 'A tough rival, ready to do anything to trip you up live.',
    'BAD BUZZ': 'The bad buzz is blowing up: you need to decide, fast.',
    'TAILGATE': 'Fans, grills, phones: anything can go viral.',
    'PEP RALLY': 'Thousands of fans, and every word counts.',
    'INTERVIEW': 'A reporter who did her homework.',
  };

  /* Sujets proposés quand le joueur choisit lui-même le thème d'un échange. */
  const suggestedTopics = [
    'Pineapple on tailgate pizza', 'Thursday night games', 'Snow games vs domes', 'Touchdown dances', 'The overtime rules',
    'Kickers are athletes', 'Mascots', 'Fantasy football', 'Jersey swaps', 'Pregame playlists',
    'The coin toss', 'Halftime shows', 'Ice baths', 'Team nicknames', 'Wearing gloves in summer',
  ];

  // Textes du décor de l'accueil (pixel art, js/hq.js) : affiches [l1, l2, l3, l4],
  // enseigne du bureau, écran de la grande soirée (avant-dernière étape).
  const hq = { poster: ['GO', 'BIG', 'HEAD', '!'], office: 'LOCKER ROOM', night: 'GAME NIGHT', results: 'SCORE', live: 'LIVE', estimate: 'ODDS' };

  // Noms que seuls les clubs certifiés (validés à la main) peuvent porter : vraies équipes et
  // ligues (minuscules, sans accents), plus les 32 équipes parodiques du jeu.
  const reservedClanNames = [
    'nfl', 'super bowl', 'superbowl', 'ncaa',
    'cardinals', 'falcons', 'ravens', 'bills', 'panthers', 'bears', 'bengals', 'browns', 'cowboys', 'broncos', 'lions', 'packers',
    'texans', 'colts', 'jaguars', 'chiefs', 'raiders', 'chargers', 'rams', 'dolphins', 'vikings', 'patriots', 'saints', 'giants',
    'jets', 'eagles', 'steelers', '49ers', 'niners', 'seahawks', 'buccaneers', 'bucs', 'titans', 'commanders',
  ];

  // Interlocuteurs des négociations (format negotiation) : « <localNamesTitle> <nom> ».
  const localNamesTitle = 'GM';
  const localNames = ['Hargrove', 'Pembrook', 'Delgado', 'Whitaker', 'Okafor', 'McAllister', 'Brennan', 'Castellano', 'Fairbanks', 'Thibodeaux'];

  /* ---------------------------------------------------------------
     DÉCORS des dialogues (textes peints dans les décors CSS du moteur)
     --------------------------------------------------------------- */
  const decors = {
    debate: { led: 'DUEL', sub: 'HTN · LIVE' },
    matinale: { logo: 'HTN SIDELINE', ticker: 'HTN SIDELINE · POSTGAME · THE BIG INTERVIEW · WEATHER: SUNNY WITH A CHANCE OF TOUCHDOWNS · ' },
    tvnews: { breaking: 'BREAKING', channel: 'HTN', ticker: 'BREAKING · EXPLOSIVE TAKE ON SET · EXCLUSIVE · MINUTE POLL · ' },
    radio: { freq: 'AM 1050 THE GRIDIRON' },
    crisis: { board: 'DISASTER WHITEBOARD' },
    meeting: { banner: 'LET\'S GO!' },
    market: { crates: '🌭🍔🌶️🧀🍗🥨🌭🍺🍔🌶️', price: 'HOT DOGS<br>$2.40' },
    office: { frame: '🌭', label: 'BRATWELL' },
    summit: { home: 'us' },
  };

  /* ---------------------------------------------------------------
     QUIZ « quelle star est faite pour toi ? » : affirmations + position de chaque star
     (-2 pas du tout d'accord … +2 tout à fait d'accord), dans l'ordre des questions.
     --------------------------------------------------------------- */
  const quiz = {
    title: 'Which {{candidat}} are you?',
    questions: [
      { e: '🦘', t: 'Why go around an obstacle when you can jump over it?' },
      { e: '🙏', t: 'Staying humble matters more than winning big.' },
      { e: '🔙', t: 'Sometimes the best way forward is backward.' },
      { e: '🥷', t: 'Stay quiet, strike fast.' },
      { e: '🧊', t: 'Never let them see you sweat.' },
      { e: '🏋️', t: 'Leg day is every day.' },
      { e: '💅', t: 'Style matters as much as stats.' },
      { e: '🌀', t: 'I love proving the doubters wrong.' },
      { e: '🍅', t: 'Ketchup goes on everything.' },
      { e: '🎙️', t: 'If it\'s not on a podcast, it didn\'t happen.' },
    ],
    positions: {
      josh:    [ 2,  0,  0, -1,  0,  1,  0,  1,  0,  0],
      drake:   [ 0,  2,  0,  1,  1,  0, -1,  0, -1, -2],
      saquon:  [ 1,  1,  2,  0,  0,  1,  0,  0,  0,  0],
      jaxon:   [ 0,  0,  0,  2,  1,  0,  1,  0,  0, -1],
      jayden:  [ 0,  1,  0,  1,  2,  0,  0,  0, -1, -1],
      jalen:   [ 0,  1, -1,  0,  2,  2, -2,  0, -1, -2],
      caleb:   [ 0, -1,  0,  0,  0, -1,  2,  1,  0,  1],
      lamar:   [ 1,  0,  0,  0,  0,  0,  0,  2,  0,  0],
      patrick: [ 0,  0,  0,  0,  1,  0,  1,  0,  2,  0],
      travis:  [ 0, -2,  0, -2, -1,  0,  1,  0,  1,  2],
      jordan:  [ 0,  2,  0,  0,  1,  0,  1,  0,  0, -1],
      micah:   [ 1, -1,  0,  0,  0,  1,  0,  1,  0,  2],
      bo:      [ 0,  1,  0,  1,  1,  0, -1,  0, -1, -2],
      christian: [ 1,  1,  0,  0,  0,  2, -1,  0,  0, -1],
      justin:  [ 0, -1,  0,  0,  0,  0,  2,  0,  0,  1],
      aidan:   [ 0,  2,  0,  0,  0,  1,  0,  1,  0,  0],
      tj:      [ 1,  0,  0,  1,  0,  2, -2,  0,  0, -1],
      jahmyr:  [ 1,  0,  0,  2,  1,  0,  1,  0,  0,  0],
      amonra:  [ 0,  0,  0,  1,  1,  0,  0,  2,  0, -1],
      brock:   [ 0,  2,  0,  0,  1,  0, -1,  2,  0, -2],
    },
  };

  /* ---------------------------------------------------------------
     MODE HISTOIRE : séquences entre deux cases (textes écrits à la main, sans IA).
     Variables : {p} prénom · {P} PRÉNOM · {el} fans gagnés · {kind} ce qui vient d'être joué
                 {next} case suivante · {j} jours avant · {NAME} NOM · {OPP} ADVERSAIRE
     --------------------------------------------------------------- */
  const story = {
    kindText: {
      debat: 'that duel', interview: 'the interview', crise: 'damage control', terrain: 'the tailgate',
      meeting: 'the pep rally', signature: 'the negotiation', poster: 'Card Rip', twitter: 'Trash Talk',
      discours: 'your speech', budget: 'the salary cap', manif: 'the Hot Take Desk', urne: 'Air Pressure', oeufs: 'Pocket Escape',
    },
    npcLines: {
      dee: {
        good: ['{p}! {el} new fans! I… I think I\'m gonna cry. Happy tears, for once. 😭', 'I erased one line from the disaster whiteboard. ONE LINE, {p}. Keep going.'],
        bad: ['We\'re done. … No wait, we can flip this. I think.', 'After {kind}, I added a line to the disaster whiteboard. I need a second whiteboard.'],
        tease: ['{p}, I need to show you something. Don\'t panic. See you at "{next}".', 'Next up: "{next}". Bring coffee. A lot of coffee. ☕'],
        next: 'Next up: "{next}". I printed 400 pages of notes. You won\'t read any of them.',
        yes: 'There it is! That\'s the energy we need! 💪',
        no: 'Negative. We have a career to win. Coffee, and let\'s go. ☕',
      },
      pam: {
        good: ['Not bad, {p}. I made a note. A green one, for once. 🟩', 'Well done. But I still have 312 notes on you. We\'ll talk soon. 🗂️'],
        bad: ['Oh, {p}… I had to start a new tab. Red. Very red. 🟥', 'I won\'t say anything. I\'ll write it down. That\'s worse. ✍️'],
        tease: ['See you at "{next}", {p}. I prepared a little note. Well… several.'],
        next: 'Next appointment: "{next}". I\'ll be there. With my binder.',
        yes: 'Perfect. Noted. On the yellow tab, the optimism one.',
        no: 'Noted too. On a red tab. 🟥',
      },
      hal: {
        good: ['BREAKING: {p} IS THE GREATEST OF ALL TIME! Until next week! 📺', 'EXCLUSIVE: no mistakes from {p} today. Viewers are in shock.'],
        bad: ['BREAKING: {p} blows {kind}! We\'re running it on a loop! 🔴', 'UNACCEPTABLE! And great for ratings. Thanks, {p}. Really. 😈'],
        tease: ['See you at "{next}", {p}. Bright lights… and I won\'t let you off the hook. 🔦'],
        next: 'Next up: "{next}". Live, obviously. 🔴',
        yes: 'Now THAT is a take! We\'re putting it on a loop! 📺',
        no: 'Too late, it aired live. 🔴',
      },
      gus: {
        good: ['Back in my day, we called that a heck of a play. That was 1978, by the way…', 'Forty years of radio, I\'ve seen better. But not often. Okay, that was good.'],
        bad: ['Back in my day, a night like that, nobody talked about it. Sadly, there\'s the internet now.', 'I\'ve seen disasters. This one makes my top 10.'],
        tease: ['See you at "{next}". I prepared one question. It\'s eleven minutes long. 📻'],
        next: 'Next: "{next}". Back in my day, we prepared a whole month for that.',
        yes: 'Good energy. Reminds me of 1978.',
        no: 'Back in my day, we didn\'t complain. We complained quietly.',
      },
      earl: {
        good: ['WE WON! … Won what? Doesn\'t matter, WE WON! 📣', 'I redid my sign: "LETS GOOO {P}!" With three O\'s, so you can see it from far away!'],
        bad: ['It\'s fine! I\'m staying in the front row. Even if it snows sideways. 🌨️', 'I still yelled "LET\'S GO". A little late. As usual.'],
        tease: ['I\'ll be front row at "{next}"! New sign: only one typo, I promise!'],
        next: 'Next up: "{next}". I\'m bringing the air horn! 📯',
        yes: 'LET\'S GOOOO! 📣',
        no: 'I love you anyway! And so does my sign!',
      },
      june: {
        good: ['Not bad, sweetie. You won more fans than I sold chili this morning. 🌶️', 'Good job, honey. Don\'t get a big head. Well… a bigger one.'],
        bad: ['Sweetie… even my chili would\'ve done better. And it\'s three days old. 🌶️', 'I told you at the tailgate. Nobody ever listens to June.'],
        tease: ['I\'ll be waiting at "{next}", sweetie. And I remember EVERYTHING you promised me. 🥄'],
        next: 'Next it\'s "{next}". Wear a jacket, it\'s chilly.',
        yes: 'That\'s my kid. Here, have some chili, it\'ll give you strength. 🌶️',
        no: 'Honey, at my age you don\'t complain. You grumble. Big difference.',
      },
      chip: {
        good: ['Big win, {p}! That deserves a pack of brats. Family size. 🌭', 'Bravo! Written in my notebook, page "people who owe me one".'],
        bad: ['Ouch. My board of directors saw that. They\'re asking for brats to feel better.', 'I\'m not saying anything… but my tie just went crooked on its own.'],
        tease: ['We negotiate at "{next}", {p}. I\'m bringing my notebook. It\'s 300 pages.'],
        next: 'Next: "{next}". I\'ll tell accounting.',
        yes: 'Now that deserves a brat! 🌭',
        no: 'Don\'t worry. Nothing a brat can\'t fix.',
      },
    },
    chips: {
      good: ['Thanks! 😎', 'Can I take a nap now? 😴'],
      bad: ['I\'ll bounce back 💪', 'Not my fault 😅'],
      tease: ['On my way! 💪', 'You again?! 😅'],
    },
    rota: ['dee', 'earl', 'june', 'hal', 'dee', 'gus', 'pam', 'chip'],
    extras: {
      kid: { name: 'Tyler', role: 'FAN · 12 YEARS OLD', face: '🧢', color: '#22d3ee' },
      dog: { name: 'Touchdown', role: 'TAILGATE DOG', face: '🐶', color: '#d9a066' },
    },
    encounters: [
      { who: 'earl', text: 'Big Earl runs up, out of breath: "I printed 200 posters! … Okay, your name has two typos. Should we hand them out anyway?"',
        choices: [{ label: 'Hand them out! 📄', pop: 2, reply: 'People are keeping them as collector\'s items! 🤩' }, { label: 'Recycle them ♻️', pop: 1, reply: 'Fine… I\'ll make 200 more. Tonight. No typos. Probably.' }] },
      { who: 'june', text: 'Grandma June stops you by her grill: "Sweetie, can you carry my slow cooker to the truck?"',
        choices: [{ label: 'Of course! 🍲', pop: 2, reply: 'See, when you want to. I\'m telling the whole parking lot.' }, { label: 'I\'m late… ⏱️', pop: -1, reply: 'Late? I\'m writing that down. Red page.' }] },
      { who: 'kid', text: '"No way, it\'s you from the game! Can I get a selfie for my account?"',
        choices: [{ label: 'Silly-face selfie 🤪', pop: 2, reply: '"SO COOL! Already 3,000 views!"' }, { label: 'Very serious selfie 🧐', pop: 1, reply: '"Hmm… looks like a passport photo."' }] },
      { who: 'dog', text: 'A dog in a tiny jersey has been following you for ten minutes. He clearly wants to join your team. 🐶',
        choices: [{ label: 'He\'s our mascot now! 🐾', pop: 2, reply: 'The photos with Touchdown are a huge hit!' }, { label: 'I take him back home 🏠', pop: 1, reply: 'His owner is thrilled. She\'s telling her whole street about you.' }] },
      { who: 'dee', text: 'Dee calls: "A streamer wants to do a live with you. 2 million followers. But it\'s a cooking stream."',
        choices: [{ label: 'I\'ll cook live 🍳', pop: 2, reply: 'Your pancake is a disaster, but the stream explodes! 🔥' }, { label: 'No time ⏱️', pop: 0, reply: '"Too bad. She invited your rival. He burned the eggs."' }] },
    ],
    papers: ['THE GRIDIRON GAZETTE', 'HTN DAILY', 'THE END ZONE TIMES', 'SIDELINE POST'],
    headlines: {
      debat: { good: ['{NAME} DOMINATES {OPP} LIVE', 'DUEL: {OPP} KNOCKED OUT BY {NAME}'], bad: ['{OPP} PUTS {NAME} ON THE ROPES', 'ROUGH NIGHT FOR {NAME}'] },
      interview: { good: ['THE INTERVIEW THAT LAUNCHED {NAME}'], bad: ['LIVE TRAP FOR {NAME}'] },
      crise: { good: ['BAD BUZZ AVOIDED: {NAME} KEEPS COOL'], bad: ['{NAME}\'S CAMP IN FULL MELTDOWN'] },
      terrain: { good: ['TAILGATE TRIUMPH FOR {NAME}'], bad: ['ROUGH TAILGATE FOR {NAME}'] },
      meeting: { good: ['THE CROWD CHANTS {NAME}\'S NAME'], bad: ['FLAT PEP RALLY FOR {NAME}'] },
      signature: { good: ['BRATWELL BRATS BET ON {NAME}'], bad: ['SPONSORS SNUB {NAME}'] },
      poster: { good: ['{NAME} WINS THE CARD WARS'], bad: ['CARDS RIPPED: {NAME} STRUGGLES'] },
      twitter: { good: ['{NAME} BREAKS THE INTERNET'], bad: ['{NAME} RATIOED ONLINE'] },
      discours: { good: ['A HALFTIME SPEECH FOR THE AGES BY {NAME}'], bad: ['{NAME} LOSES THE LOCKER ROOM'] },
      budget: { good: ['{NAME} GETS UNDER THE CAP'], bad: ['{NAME}\'S CAP IN THE RED'] },
      manif: { good: ['{NAME}\'S HOT TAKES EVERYWHERE'], bad: ['COLD TAKES FROM {NAME}'] },
      urne: { good: ['AIR PRESSURE: {NAME} GETS AWAY WITH IT'], bad: ['{NAME} CAUGHT WITH THE PUMP'] },
      oeufs: { good: ['{NAME} ESCAPES EVERY SACK'], bad: ['{NAME} PANCAKED ALL GAME'] },
    },
  };

  /* ---------------------------------------------------------------
     ÉQUIPES PARODIQUES (32) — propres à Big Head Football : carte des États (phase 6),
     choix du club favori. id stable, state = code de l'État du stade.
     --------------------------------------------------------------- */
  const teams = [
    { id: 'buf', name: 'Buffalo Wings', state: 'NY', colors: ['#2f6fd6', '#d62828'] },
    { id: 'mia', name: 'Miami Dolfuns', state: 'FL', colors: ['#00a3ad', '#f58220'] },
    { id: 'ne', name: 'New England Patriarchs', state: 'MA', colors: ['#0b2a5b', '#c0392b'] },
    { id: 'nyj', name: 'New York Jetlags', state: 'NJ', colors: ['#1b6b45', '#ffffff'] },
    { id: 'bal', name: 'Baltimore Ravenous', state: 'MD', colors: ['#4b3f9e', '#111111'] },
    { id: 'cin', name: 'Cincinnati Bungles', state: 'OH', colors: ['#f26b1d', '#111111'] },
    { id: 'cle', name: 'Cleveland Brownies', state: 'OH', colors: ['#5a3825', '#f26b1d'] },
    { id: 'pit', name: 'Pittsburgh Steelworkers', state: 'PA', colors: ['#ffb612', '#111111'] },
    { id: 'hou', name: 'Houston Taxans', state: 'TX', colors: ['#0b2545', '#c8102e'] },
    { id: 'ind', name: 'Indianapolis Coltish', state: 'IN', colors: ['#003a8c', '#ffffff'] },
    { id: 'jax', name: 'Jacksonville Jagwires', state: 'FL', colors: ['#006778', '#d7a22a'] },
    { id: 'ten', name: 'Tennessee Titanics', state: 'TN', colors: ['#4b92db', '#0c2340'] },
    { id: 'den', name: 'Denver Bronchos', state: 'CO', colors: ['#fb4f14', '#002244'] },
    { id: 'kc', name: 'Kansas City Chefs', state: 'MO', colors: ['#d62828', '#ffb81c'] },
    { id: 'lv', name: 'Las Vegas Waiters', state: 'NV', colors: ['#a5acaf', '#111111'] },
    { id: 'lac', name: 'Los Angeles Rechargers', state: 'CA', colors: ['#0080c6', '#ffc20e'] },
    { id: 'dal', name: 'Dallas Cowbells', state: 'TX', colors: ['#041e42', '#869397'] },
    { id: 'nyg', name: 'New York Gigantics', state: 'NJ', colors: ['#0b2265', '#a71930'] },
    { id: 'phi', name: 'Philly Beagles', state: 'PA', colors: ['#1b8a5a', '#a5acaf'] },
    { id: 'was', name: 'Washington Commuters', state: 'MD', colors: ['#8b1e3f', '#ffb612'] },
    { id: 'chi', name: 'Chicago Beards', state: 'IL', colors: ['#0b162a', '#f08a24'] },
    { id: 'det', name: 'Detroit Lyin\'s', state: 'MI', colors: ['#0076b6', '#b0b7bc'] },
    { id: 'gb', name: 'Green Bay Snackers', state: 'WI', colors: ['#203731', '#ffb612'] },
    { id: 'min', name: 'Minnesota Vikinks', state: 'MN', colors: ['#4f2683', '#ffc62f'] },
    { id: 'atl', name: 'Atlanta Falcones', state: 'GA', colors: ['#a71930', '#111111'] },
    { id: 'car', name: 'Carolina Panters', state: 'NC', colors: ['#0085ca', '#101820'] },
    { id: 'no', name: 'New Orleans Saunters', state: 'LA', colors: ['#d3bc8d', '#101820'] },
    { id: 'tb', name: 'Tampa Bay Buck-a-Beers', state: 'FL', colors: ['#d50a0a', '#34302b'] },
    { id: 'ari', name: 'Arizona Cardigans', state: 'AZ', colors: ['#97233f', '#ffb612'] },
    { id: 'lar', name: 'Los Angeles Jams', state: 'CA', colors: ['#003594', '#ffd100'] },
    { id: 'sf', name: 'San Francisco Forty-Winers', state: 'CA', colors: ['#aa0000', '#b3995d'] },
    { id: 'sea', name: 'Seattle Sea Squawks', state: 'WA', colors: ['#2ec4b6', '#002244'] },
  ];


  // Barre du bas : casque (Duel), ballon (Carrière), mégaphone (The Square) ; Carte et Multi gardent ceux du moteur.
  const navbar = {
    palette: { F: '#8a4a24', f: '#5c2e14', h: '#b8743e', T: '#aab3c5' },
    icons: {
      debat: [
        '................',
        '....KKKKKK......',
        '..KKLLBBBBKK....',
        '.KLLBBWBBBBBK...',
        '.KLBBBWBBBBBBK..',
        'KLBBBBWBBBBBBK..',
        'KBBBBBBWBBBKKKK.',
        'KBBBBBBBBBKTTTTK',
        'KBBBKKBBBKTKKTK.',
        'KBBBKKBBBKTTTTK.',
        'KbBBBBBBBbKTKTK.',
        '.KbbBBBbbbKTTTTK',
        '..KKbbbbKK.KKKK.',
        '....KKKK........',
        '...zzzzzzzzzz...',
        '................',
      ],
      campagne: [
        '................',
        '................',
        '................',
        '.....KKKKKK.....',
        '...KKhhhFFFKK...',
        '..KhhFWWWWWFfK..',
        '.KhFFFWFWFWFffK.',
        'KhFFFFFFFFFFFffK',
        'KFFFFFFFFFFFfffK',
        '.KFFFFFFFFFfffK.',
        '..KfFFFFFFfffK..',
        '...KKffffffKK...',
        '.....KKKKKK.....',
        '....zzzzzzzz....',
        '................',
        '................',
      ],
      place: [
        '................',
        '...........KK...',
        '.........KKRK...',
        '.......KKRRRK.W.',
        '..KKKKKRRRRRK...',
        '..KWWWKRRRRRK.WW',
        'KKKWWWKRRRRRK...',
        'KwKWWWKRRRRRK.WW',
        'KKKWWWKRRRRRK...',
        '..KKKKKrrrrrK.W.',
        '....KK.KKrrrK...',
        '....KK...KKrK...',
        '....KK.....KK...',
        '...zzzz.........',
        '................',
        '................',
      ],
    },
  };

  return {
    characters, scenarios, cast, finale, collectibles, minigames, briefBio, suggestedTopics, localNames, localNamesTitle, hq, reservedClanNames, decors, quiz, story, teams,
    timelines: { complete: timelineComplete, eclair: timelineEclair },
    navbar,
  };
});
