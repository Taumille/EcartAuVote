/* Écart au vote national — Présidentielle 2022 (1er tour)
 * Choroplèthe par commune de France métropolitaine.
 * Données : Ministère de l'Intérieur (data.gouv.fr) ; contours : france-geojson (INSEE).
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- metadata
  // Ordre identique à celui du tableau `s` de chaque commune.
  var CANDIDATES = [
    { nom: 'ARTHAUD',        prenom: 'Nathalie',  label: 'Arthaud',        color: '#6E0E12' },
    { nom: 'ROUSSEL',        prenom: 'Fabien',    label: 'Roussel',        color: '#C1121F' },
    { nom: 'MACRON',         prenom: 'Emmanuel',  label: 'Macron',         color: '#EFC000' },
    { nom: 'LASSALLE',       prenom: 'Jean',      label: 'Lassalle',       color: '#E8801A' },
    { nom: 'LE PEN',         prenom: 'Marine',    label: 'Le Pen',         color: '#1B3A6B' },
    { nom: 'ZEMMOUR',        prenom: 'Éric',      label: 'Zemmour',        color: '#4A4A4A' },
    { nom: 'MÉLENCHON',      prenom: 'Jean-Luc',  label: 'Mélenchon',      color: '#C9462C' },
    { nom: 'HIDALGO',        prenom: 'Anne',      label: 'Hidalgo',        color: '#E5679B' },
    { nom: 'JADOT',          prenom: 'Yannick',   label: 'Jadot',          color: '#2E8B57' },
    { nom: 'PÉCRESSE',       prenom: 'Valérie',   label: 'Pécresse',       color: '#3C8DBC' },
    { nom: 'POUTOU',         prenom: 'Philippe',  label: 'Poutou',         color: '#B0261E' },
    { nom: 'DUPONT-AIGNAN',  prenom: 'Nicolas',   label: 'Dupont-Aignan',  color: '#5C6B7A' }
  ];

  // Résultats nationaux officiels (France entière) — Conseil constitutionnel, 13/04/2022.
  var NAT_OFFICIAL = [0.56, 2.28, 27.85, 3.13, 23.15, 7.07, 21.95, 1.74, 4.63, 4.78, 0.76, 2.06];
  // Agrégat du jeu de données (métropole + outre-mer, hors Français de l'étranger).
  var NAT_DATASET  = [0.57, 2.31, 27.60, 3.16, 23.41, 7.05, 21.95, 1.74, 4.58, 4.79, 0.77, 2.07];

  var ABS_PALETTE    = ['#fff7ec', '#fee8c8', '#fdd49e', '#fdbb84', '#fc8d59', '#ef6548', '#d7301f', '#990000'];
  var SIGNED_PALETTE = ['#0570b0', '#3690c0', '#74a9cf', '#bdc9e1', '#f7f7f7', '#fddbc7', '#f4a582', '#d6604d', '#b2182b'];

  var FRANCE_BOUNDS = [[-5.4, 41.2], [9.9, 51.3]];

  // ---------------------------------------------------------------- state
  // candidate : indice du candidat, ou null = « aucun candidat » (vue globale, tous les candidats).
  var state = { candidate: null, metric: 'global', reference: 'official' }; // défaut : « Aucun candidat » (vue globale)
  var lastCandidate = 2;      // dernier candidat choisi, restauré quand on quitte la vue globale
  var selectedCode = null;    // commune épinglée (fiche) jusqu'à fermeture explicite
  var selectedBBox = null;    // emprise [[minX,minY],[maxX,maxY]] de la commune épinglée
  var cardAnchor = null;      // point d'ancrage de la fiche : lieu du clic, ou centre de la commune
  var cardSide = 'right';     // côté de la commune où la fiche est posée (conservé pour éviter les sauts)
  var payload = null;
  var map = null;
  var stats = null;      // stats par candidat pour la référence courante
  var hoveredId = null;
  var labelByCode = null;
  var featureByCode = null;

  // ---------------------------------------------------------------- helpers
  function $(id) { return document.getElementById(id); }

  function natTenths() {
    var nat = state.reference === 'official' ? NAT_OFFICIAL : NAT_DATASET;
    return nat.map(function (v) { return v * 10; });
  }

  function fmt(v, d) { return v.toFixed(d === undefined ? 1 : d).replace('.', ','); }

  function percentile(sorted, p) {
    if (!sorted.length) return 0;
    var i = (p / 100) * (sorted.length - 1);
    var lo = Math.floor(i), hi = Math.ceil(i);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }

  function hexToRgb(h) {
    h = h.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function paletteColor(palette, t) {
    t = Math.max(0, Math.min(1, t));
    var x = t * (palette.length - 1);
    var i = Math.min(palette.length - 2, Math.floor(x));
    var f = x - i;
    var a = hexToRgb(palette[i]), b = hexToRgb(palette[i + 1]);
    return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * f) + ',' +
                    Math.round(a[1] + (b[1] - a[1]) * f) + ',' +
                    Math.round(a[2] + (b[2] - a[2]) * f) + ')';
  }

  // ---------------------------------------------------------------- data loading
  function b64ToBytes(b64) {
    var bin = atob(b64), len = bin.length, bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function gunzipToString(bytes) {
    var ds = new DecompressionStream('gzip');
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Response(stream).text();
  }

  // ---------------------------------------------------------------- stats
  function computeStats() {
    var feats = payload.communes.features;
    var n = feats.length, nc = CANDIDATES.length;
    var nt = natTenths();
    var signed = [];
    for (var c = 0; c < nc; c++) signed.push(new Float32Array(n));

    for (var i = 0; i < n; i++) {
      var s = feats[i].properties.s;
      for (var c2 = 0; c2 < nc; c2++) signed[c2][i] = s[c2] - nt[c2];
    }

    var out = [];
    for (var c3 = 0; c3 < nc; c3++) {
      var arr = signed[c3];
      var abs = new Float32Array(n), sum = 0, mx = 0, near = 0;
      for (var k = 0; k < n; k++) {
        var v = Math.abs(arr[k]);
        abs[k] = v; sum += v;
        if (v > mx) mx = v;
        if (v <= 20) near++;
      }
      var absSorted = Array.prototype.slice.call(abs).sort(function (a, b) { return a - b; });
      var signedSorted = Array.prototype.slice.call(arr).sort(function (a, b) { return a - b; });
      out.push({
        median: percentile(absSorted, 50),
        mean: sum / n,
        max: mx,
        near: near / n * 100,
        p99abs: percentile(absSorted, 99),
        p1s: percentile(signedSorted, 1),
        p99s: percentile(signedSorted, 99),
        absSorted: absSorted
      });
    }

    // ---- écart global : distance euclidienne du profil des 12 candidats ----
    // sqrt( somme_c (score_commune_c - score_national_c)^2 ), en points de %.
    var g = new Float32Array(n), gsum = 0, gmx = 0, gnear = 0, rank = [];
    for (var j = 0; j < n; j++) {
      var ss = feats[j].properties.s, acc = 0;
      for (var c4 = 0; c4 < nc; c4++) {
        var dd = (ss[c4] - nt[c4]) / 10;
        acc += dd * dd;
      }
      var gv = Math.sqrt(acc);
      g[j] = gv; gsum += gv;
      if (gv > gmx) gmx = gv;
      if (gv <= 5) gnear++;
      if (feats[j].properties.e >= 1000) {
        rank.push({ code: feats[j].properties.c, nom: feats[j].properties.n,
                    dept: feats[j].properties.c.slice(0, 2), v: gv });
      }
    }
    var gSorted = Array.prototype.slice.call(g).sort(function (a, b) { return a - b; });
    rank.sort(function (a, b) { return a.v - b.v; });

    return {
      cand: out,
      global: {
        median: percentile(gSorted, 50),
        mean: gsum / n,
        max: gmx,
        near: gnear / n * 100,
        p99: percentile(gSorted, 99),
        sorted: gSorted,
        ranking: rank
      }
    };
  }

  // Domaine de l'échelle, exprimé dans l'unité de l'expression de couleur
  // (dixièmes de point pour abs/signé, points pour l'écart global).
  function domain() {
    if (state.metric === 'global') return Math.max(5, Math.ceil(stats.global.p99));
    var st = stats.cand[state.candidate];
    if (state.metric === 'abs') return Math.max(10, Math.ceil(st.p99abs / 5) * 5);
    var h = Math.max(Math.abs(st.p1s), Math.abs(st.p99s));
    return Math.max(10, Math.ceil(h / 5) * 5);
  }
  function unitDivisor() { return state.metric === 'global' ? 1 : 10; }

  // ---------------------------------------------------------------- colour expression
  function baseScoreExpr(idx) {
    return ['number', ['at', idx, ['array', 'number', ['get', 's']]]];
  }
  function globalExpr() {
    var nt = natTenths();
    var terms = [];
    for (var i = 0; i < CANDIDATES.length; i++) {
      var d = ['-', baseScoreExpr(i), nt[i]];
      terms.push(['*', d, d]);
    }
    return ['/', ['sqrt', ['+'].concat(terms)], 10];
  }
  function fillColorExpr() {
    var nt = natTenths();
    var dom = domain();
    var pal, lo, hi, expr;
    if (state.metric === 'global') {
      pal = ABS_PALETTE; lo = 0; hi = dom; expr = globalExpr();
    } else if (state.metric === 'abs') {
      pal = ABS_PALETTE; lo = 0; hi = dom;
      expr = ['abs', ['-', baseScoreExpr(state.candidate), nt[state.candidate]]];
    } else {
      pal = SIGNED_PALETTE; lo = -dom; hi = dom;
      expr = ['-', baseScoreExpr(state.candidate), nt[state.candidate]];
    }
    var stops = [];
    for (var i = 0; i < pal.length; i++) {
      stops.push(lo + (hi - lo) * i / (pal.length - 1));
      stops.push(pal[i]);
    }
    return ['interpolate', ['linear'], expr].concat(stops);
  }

  // ---------------------------------------------------------------- legend
  function renderLegend() {
    var div = unitDivisor();
    var dom = domain() / div; // en points
    var pal = state.metric === 'signed' ? SIGNED_PALETTE : ABS_PALETTE;
    $('legendBar').style.background = 'linear-gradient(90deg,' + pal.join(',') + ')';

    if (state.metric === 'global') {
      $('legendTitle').textContent = 'Écart global';
      $('legendMin').textContent = '0';
      $('legendMid').textContent = fmt(dom / 2) + ' pts';
      $('legendMax').textContent = '≥ ' + fmt(dom, 0) + ' pts';
      $('legendCap').innerHTML = 'Distance euclidienne entre le profil des 12 candidats dans la commune et le profil national : ' +
        '<b>√(Σ (score commune − score national)²)</b>. Valeur faible = commune proche de la moyenne nationale ; valeur élevée = commune atypique.';
    } else if (state.metric === 'abs') {
      $('legendTitle').textContent = 'Écart absolu';
      $('legendMin').textContent = '0';
      $('legendMid').textContent = fmt(dom / 2) + ' pts';
      $('legendMax').textContent = '≥ ' + fmt(dom) + ' pts';
      $('legendCap').innerHTML = 'Écart absolu entre le score de <b>' + CANDIDATES[state.candidate].label +
        '</b> dans la commune et son score national (' + fmt(state.reference === 'official' ? NAT_OFFICIAL[state.candidate] : NAT_DATASET[state.candidate], 2) +
        ' %). Couleur foncée = écart élevé.';
    } else {
      $('legendTitle').textContent = 'Écart signé';
      $('legendMin').textContent = '≤ −' + fmt(dom) + ' pts';
      $('legendMid').textContent = '0';
      $('legendMax').textContent = '≥ +' + fmt(dom) + ' pts';
      $('legendCap').innerHTML = 'Écart signé : <b>bleu</b> = score communal inférieur au score national, ' +
        '<b>rouge</b> = supérieur. Candidat : <b>' + CANDIDATES[state.candidate].label + '</b>.';
    }
    if (state.metric !== 'global') {
      $('legendTitle').textContent += ' — ' + CANDIDATES[state.candidate].label;
    }
  }

  // ---------------------------------------------------------------- panneaux rétractables
  // Trois modes, pilotés par la largeur de l'écran :
  //  - large   (≥ 1100 px) : menu (gauche) et statistiques (droite) ouverts ensemble ;
  //  - moyen   (821–1099)  : menu ouvert, statistiques repliées, un seul panneau à la fois
  //                          (deux panneaux couvriraient plus de la moitié de la carte) ;
  //  - mobile  (≤ 820 px)  : « bottom sheets » fermées par défaut, une seule à la fois.
  var mqMobile  = window.matchMedia('(max-width: 820px), (max-height: 480px) and (pointer: coarse)');
  var mqCompact = window.matchMedia('(max-width: 1099px)');
  // Écran bas en paysage : les panneaux restent latéraux (une sheet couvrirait presque toute la hauteur).
  var mqSide    = window.matchMedia('(orientation: landscape) and (max-height: 480px)');
  function sheetMode() { return mqMobile.matches && !mqSide.matches; }
  var userMoved = false;   // l'utilisateur a déplacé / zoomé la carte : on ne la recadre plus d'office

  function setPanel(name, open) { // name : 'col' | 'info'
    document.body.classList.toggle(name + '-closed', !open);
    var opener = $(name === 'col' ? 'openCol' : 'openInfo');
    if (opener) opener.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open && mqCompact.matches) setPanel(name === 'col' ? 'info' : 'col', false);
    updateLayout();
  }
  function isOpen(name) { return !document.body.classList.contains(name + '-closed'); }

  function initPanels() {
    document.body.classList.toggle('col-closed', mqMobile.matches);
    document.body.classList.toggle('info-closed', mqCompact.matches);
    $('openCol').setAttribute('aria-expanded', mqMobile.matches ? 'false' : 'true');
    $('openInfo').setAttribute('aria-expanded', mqCompact.matches ? 'false' : 'true');
    updateLayout();
  }

  // Marges occupées par les panneaux ouverts (en px), pour la légende et le cadrage de la carte.
  function insets(base, withCard) {
    var sheet = sheetMode();
    var gap = sheet ? 10 : 14;
    var l = base, r = base, t = base, b = base;
    var card = (withCard && selectedCode) ? $('commune') : null;
    if (sheet) {
      // sheet ouverte : la France se replace dans la partie visible au-dessus ; sinon on laisse la place
      // à la légende et aux boutons flottants (et à la fiche de commune si elle est affichée).
      var open = isOpen('col') ? $('col') : (isOpen('info') ? $('info') : null);
      if (open) b += open.offsetHeight;
      else if (card) b += card.offsetHeight + 72;
      else b += 120;
    } else {
      if (isOpen('col'))  l += $('col').offsetWidth  + gap;
      if (isOpen('info')) r += $('info').offsetWidth + gap;
      b += mqMobile.matches ? 64 : 80;  // légende
      if (card) {
        // la fiche sera posée à côté de la commune : à droite s'il y a la largeur, sinon en dessous
        var cw = card.offsetWidth, ch = card.offsetHeight, gc = 16;
        var W = $('map').clientWidth, H = $('map').clientHeight, freeW = W - l - r;
        if (freeW >= cw + gc + 300) r += cw + gc;                    // large : fiche à droite
        else if (H - t - b - ch - gc >= 240) b += ch + gc;           // sinon dessous, si assez haut
        else if (freeW >= cw + gc + 90) r += cw + gc;                // sinon à droite, commune dézoomée
      }
    }
    return { top: t, bottom: b, left: l, right: r };
  }

  function updateLayout() {
    var sheet = sheetMode();
    var gap = 14;
    var root = document.documentElement.style;
    root.setProperty('--ins-l', (!sheet && isOpen('col')  ? $('col').offsetWidth  + gap : 0) + 'px');
    root.setProperty('--ins-r', (!sheet && isOpen('info') ? $('info').offsetWidth + gap : 0) + 'px');
    if (map && !userMoved) fitFrance(true);
    placeCard();
  }

  function fitFrance(animate) {
    if (!map) return;
    map.fitBounds(FRANCE_BOUNDS, { padding: insets(16), animate: !!animate, duration: 350 });
    userMoved = false;
  }

  function bindPanels() {
    $('closeCol').addEventListener('click', function () { setPanel('col', false); });
    $('closeInfo').addEventListener('click', function () { setPanel('info', false); });
    $('openCol').addEventListener('click', function () { setPanel('col', true); });
    $('openInfo').addEventListener('click', function () { setPanel('info', true); });
    $('closeCommune').addEventListener('click', closeCommune);
    $('zoomCommune').addEventListener('click', function () { if (selectedCode) flyToCommune(selectedCode); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || (document.activeElement === $('cSearch') && listIsOpen())) return;
      // 1) une sheet ouverte (mobile), 2) la fiche de commune, 3) les panneaux (écran moyen)
      if (sheetMode() && (isOpen('col') || isOpen('info'))) {
        if (isOpen('col')) setPanel('col', false);
        if (isOpen('info')) setPanel('info', false);
        return;
      }
      if (selectedCode) { closeCommune(); return; }
      if (mqCompact.matches) {
        if (isOpen('col')) setPanel('col', false);
        if (isOpen('info')) setPanel('info', false);
      }
    });

    // Geste « glisser vers le bas » sur l'en-tête d'une sheet pour la refermer (mobile).
    Array.prototype.forEach.call(document.querySelectorAll('.panel-head'), function (head) {
      var y0 = null;
      head.addEventListener('touchstart', function (e) { y0 = e.touches[0].clientY; }, { passive: true });
      head.addEventListener('touchend', function (e) {
        if (y0 === null || !sheetMode()) return;
        if (e.changedTouches[0].clientY - y0 > 50) {
          var which = head.getAttribute('data-sheet');
          if (which === 'commune') closeCommune(); else setPanel(which, false);
        }
        y0 = null;
      });
    });

    // Changement de taille d'écran (rotation, redimensionnement) : valeurs par défaut du nouveau mode.
    function onMode() { initPanels(); }
    [mqMobile, mqCompact, mqSide].forEach(function (mq) {
      if (mq.addEventListener) mq.addEventListener('change', onMode);
      else if (mq.addListener) mq.addListener(onMode);
    });
    var rt = null;
    window.addEventListener('resize', function () {
      clearTimeout(rt);
      rt = setTimeout(updateLayout, 120);
    });

    // Active les transitions seulement après le premier rendu.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { document.body.classList.add('ready'); });
    });
  }

  // ---------------------------------------------------------------- info panel
  function renderInfo() {
    if (state.metric === 'global') {
      var g = stats.global;
      $('infoDot').style.background = '#334155';
      $('infoWho').textContent = 'Profil global — 12 candidats';
      $('infoNat').innerHTML = 'Distance euclidienne à la moyenne nationale';
      $('kMed').textContent = fmt(g.median, 1);
      $('kMean').textContent = fmt(g.mean, 1);
      $('kMax').textContent = fmt(g.max, 1);
      $('kNearLabel').textContent = '≤ 5 pts';
      $('kNear').textContent = fmt(g.near, 0);
      $('histCap').innerHTML = 'Répartition des communes selon l\'écart global au profil national, tronquée au 99<sup>e</sup> centile (' +
        fmt(g.p99, 1) + ' pts). Barre foncée = communes au-delà.';
      drawHist(g.sorted, domain(), 1);
    } else {
      var idx = state.candidate;
      var c = CANDIDATES[idx];
      var st = stats.cand[idx];
      var nat = state.reference === 'official' ? NAT_OFFICIAL[idx] : NAT_DATASET[idx];

      $('infoDot').style.background = c.color;
      $('infoWho').textContent = c.prenom + ' ' + c.nom;
      $('infoNat').innerHTML = 'Score national : <b>' + fmt(nat, 2) + ' %</b> des exprimés';

      $('kMed').textContent = fmt(st.median / 10);
      $('kMean').textContent = fmt(st.mean / 10);
      $('kMax').textContent = fmt(st.max / 10);
      $('kNearLabel').textContent = '≤ 2 pts';
      $('kNear').textContent = fmt(st.near, 0);
      $('histCap').innerHTML = 'Répartition des communes selon l\'écart au score national, tronquée au 99<sup>e</sup> centile (' +
        fmt(st.p99abs / 10) + ' pts). Barre foncée = communes au-delà.';
      drawHist(st.absSorted, domain(), 10);
    }
    renderRanking();
  }

  function renderRanking() {
    var block = $('rankBlock');
    if (state.metric !== 'global') { block.style.display = 'none'; return; }
    block.style.display = '';
    var r = stats.global.ranking;
    var k = Math.min(6, r.length);
    fillRank($('rankMost'), r.slice(0, k));
    fillRank($('rankLeast'), r.slice(r.length - k).reverse());
  }
  function fillRank(el, list) {
    el.innerHTML = list.map(function (o) {
      return '<button type="button" class="item" data-code="' + o.code + '">' +
        '<span class="nm">' + o.nom + '</span>' +
        '<span class="d">' + o.dept + '</span>' +
        '<span class="v">' + fmt(o.v, 1) + '</span></button>';
    }).join('');
    Array.prototype.forEach.call(el.querySelectorAll('.item'), function (it) {
      it.addEventListener('click', function () {
        goToCommune(it.getAttribute('data-code'));
      });
    });
  }

  function drawHist(sorted, dmax, div) {
    var cv = $('hist'), ctx = cv.getContext('2d');
    var W = cv.width, H = cv.height, pad = 6;
    var base = H - 28; // les barres s'arrêtent au-dessus de la ligne des étiquettes
    ctx.clearRect(0, 0, W, H);
    var nb = 40, bins = new Array(nb).fill(0), over = 0;
    for (var i = 0; i < sorted.length; i++) {
      var v = sorted[i];
      if (v >= dmax) { over++; continue; }
      var b = Math.floor(v / dmax * nb);
      if (b >= nb) b = nb - 1;
      bins[b]++;
    }
    bins[nb - 1] += over;
    var mx = Math.max.apply(null, bins) || 1;
    var bw = (W - pad * 2) / nb;
    for (var j = 0; j < nb; j++) {
      var h = (bins[j] / mx) * (base - pad);
      var x = pad + j * bw, y = base - h;
      ctx.fillStyle = paletteColor(ABS_PALETTE, (j + 0.5) / nb);
      ctx.fillRect(x + 0.6, y, bw - 1.2, h);
    }
    // axe
    ctx.fillStyle = 'rgba(90,102,117,.9)';
    ctx.font = '600 17px -apple-system,Segoe UI,Roboto,sans-serif';
    ctx.fillText('0', pad, H - 2);
    var lab = fmt(dmax / div, 1) + ' pts';
    ctx.textAlign = 'right';
    ctx.fillText(lab, W - pad, H - 2);
    ctx.textAlign = 'left';
  }

  // ---------------------------------------------------------------- apply styles
  function applyPaint() {
    if (!map || !map.getLayer('communes-fill')) return;
    map.setPaintProperty('communes-fill', 'fill-color', fillColorExpr());
  }

  // « Aucun candidat » et « Écart global » sont la même vue : la carte est colorée selon le profil des
  // 12 candidats, et les infobulles / la fiche détaillent tous les candidats.
  function pickCandidate(i) {
    state.candidate = i; lastCandidate = i;
    if (state.metric === 'global') state.metric = 'abs';
    render();
  }
  function pickNone() { state.candidate = null; state.metric = 'global'; render(); }
  function pickMetric(m) {
    state.metric = m;
    if (m === 'global') state.candidate = null;
    else if (state.candidate === null) state.candidate = lastCandidate;
    render();
  }

  function render() {
    renderLegend();
    renderInfo();
    applyPaint();
    $('candCard').classList.toggle('none-on', state.candidate === null);
    renderCommune();
    // état actif + accessibilité (aria-pressed)
    var cur = state.candidate === null ? -1 : state.candidate;
    var chips = document.querySelectorAll('.chip');
    for (var i = 0; i < chips.length; i++) setActive(chips[i], +chips[i].dataset.i === cur);
    document.querySelectorAll('#metricSeg button').forEach(function (b) { setActive(b, b.dataset.metric === state.metric); });
    document.querySelectorAll('#refSeg button').forEach(function (b) { setActive(b, b.dataset.ref === state.reference); });
  }
  function setActive(el, on) {
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  // ---------------------------------------------------------------- build UI
  function buildUI() {
    // candidate chips
    var wrap = $('candButtons');
    var none = document.createElement('button');
    none.type = 'button';
    none.className = 'chip none';
    none.dataset.i = '-1';
    none.style.setProperty('--c', '#1c2430');
    none.title = 'Ne sélectionner aucun candidat : vue globale, tous les candidats à la fois';
    none.innerHTML = '<span class="dot ring"></span><span class="nm">Aucun candidat (vue globale)</span>';
    none.addEventListener('click', pickNone);
    wrap.appendChild(none);
    CANDIDATES.forEach(function (c, i) {
      var b = document.createElement('button');
      b.className = 'chip' + (i === state.candidate ? ' active' : '');
      b.dataset.i = i;
      b.type = 'button';
      b.style.setProperty('--c', c.color);
      b.title = c.prenom + ' ' + c.nom;
      b.innerHTML = '<span class="dot" style="background:' + c.color + '"></span>' +
                    '<span class="nm">' + c.label + '</span>' +
                    '<span class="pct" data-pct="' + i + '"></span>';
      b.addEventListener('click', function () { pickCandidate(i); });
      wrap.appendChild(b);
    });

    document.querySelectorAll('#metricSeg button').forEach(function (b) {
      b.addEventListener('click', function () { pickMetric(b.dataset.metric); });
    });
    document.querySelectorAll('#refSeg button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.reference = b.dataset.ref;
        stats = computeStats();
        updateChipPct();
        render();
      });
    });

    updateChipPct();

    $('sourceNote').innerHTML =
      'Source : Ministère de l\'Intérieur — résultats définitifs du 1<sup>er</sup> tour (data.gouv.fr). ' +
      'Contours communaux : france-geojson (INSEE). ' +
      'Périmètre : France métropolitaine (' + payload.communes.features.length.toLocaleString('fr-FR') +
      ' communes). Les communes d\'outre-mer et les Français de l\'étranger ne sont pas représentés. ' +
      'Référence nationale par défaut : résultats officiels France entière (Conseil constitutionnel).';
  }

  function updateChipPct() {
    var nat = state.reference === 'official' ? NAT_OFFICIAL : NAT_DATASET;
    CANDIDATES.forEach(function (c, i) {
      var el = document.querySelector('[data-pct="' + i + '"]');
      if (el) el.textContent = fmt(nat[i], 1) + '%';
    });
  }

  // ---------------------------------------------------------------- map
  function initMap() {
    map = new maplibregl.Map({
      container: 'map',
      style: {
        version: 8,
        sources: {
          communes: { type: 'geojson', data: payload.communes, promoteId: 'c' },
          deps: { type: 'geojson', data: payload.departements }
        },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#e9edf2' } },
          { id: 'communes-fill', type: 'fill', source: 'communes',
            paint: { 'fill-color': '#dfe4ea', 'fill-opacity': 1 } },
          { id: 'communes-line', type: 'line', source: 'communes',
            paint: {
              'line-color': 'rgba(255,255,255,.55)',
              'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0, 8, 0.5, 12, 1],
              'line-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0, 6.5, 0.6]
            } },
          { id: 'deps-line', type: 'line', source: 'deps',
            paint: {
              'line-color': 'rgba(28,36,48,.6)',
              'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 10, 1.3]
            } },
          { id: 'hover-line', type: 'line', source: 'communes',
            paint: {
              'line-color': '#101820',
              'line-width': 1.8,
              'line-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 1, 0]
            } },
          // commune épinglée (fiche ouverte)
          { id: 'selected-line', type: 'line', source: 'communes',
            paint: {
              'line-color': '#2f6feb',
              'line-width': 2.8,
              'line-opacity': ['case', ['boolean', ['feature-state', 'selected'], false], 1, 0]
            } }
        ]
      },
      bounds: FRANCE_BOUNDS,
      fitBoundsOptions: { padding: insets(16) },
      // Pas de maxBounds : pour replacer la France dans la partie visible (au-dessus d'une sheet, à côté
      // d'un panneau), la caméra doit pouvoir « déborder » ; le bouton « recentrer » ramène sur la France.
      minZoom: 3.5,
      maxZoom: 13,
      attributionControl: false
    });

    // Zoom et « recentrer » toujours dans le coin gauche (quelle que soit la largeur de l'écran) ;
    // l'attribution reste à droite.
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-left');
    map.addControl(new maplibregl.AttributionControl({
      compact: true,
      customAttribution: 'Données : Ministère de l\'Intérieur · Contours : france-geojson'
    }), 'bottom-right');

    // Bouton « recentrer »
    var HomeControl = function () {};
    HomeControl.prototype.onAdd = function () {
      var c = document.createElement('div');
      c.className = 'maplibregl-ctrl maplibregl-ctrl-group';
      var b = document.createElement('button');
      b.type = 'button';
      b.title = 'Recentrer sur la France';
      b.setAttribute('aria-label', 'Recentrer sur la France');
      b.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#333" stroke-width="2" stroke-linejoin="round"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></svg>';
      b.addEventListener('click', function () { fitFrance(true); });
      c.appendChild(b);
      return c;
    };
    HomeControl.prototype.onRemove = function () {};
    map.addControl(new HomeControl(), 'bottom-left');

    // Tout mouvement venant de l'utilisateur (glisser, zoom, molette, pincement) fige le cadrage automatique.
    map.on('movestart', function (e) { if (e.originalEvent) userMoved = true; });
    // La fiche accompagne la commune quand on déplace ou zoome la carte.
    map.on('move', schedulePlaceCard);
    map.on('moveend', function () {
      placeCard();
      // fiche rangée dans l'angle (aucun côté libre) : on dégage la commune de dessous
      if (cardSide === 'dock' && selectedCode && !sheetMode()) clearOfCard();
    });

    map.on('load', function () {
      fitFrance(false);
      // Attribution repliée par défaut (la source reste lisible via le bouton « i » et « Sources et périmètre »).
      var at = document.querySelector('.maplibregl-ctrl-attrib');
      if (at) { at.removeAttribute('open'); at.classList.remove('maplibregl-compact-show'); }
      applyPaint();
      var el = $('loading');
      el.classList.add('hidden');
      setTimeout(function () { el.style.display = 'none'; }, 500);
    });

    function clearHover() {
      if (hoveredId !== null) {
        map.setFeatureState({ source: 'communes', id: hoveredId }, { hover: false });
        hoveredId = null;
      }
      $('tooltip').style.opacity = 0;
    }
    function hoverFeature(e) {
      if (!e.features.length) return;
      var f = e.features[0];
      var id = f.id;
      if (hoveredId !== null && hoveredId !== id) {
        map.setFeatureState({ source: 'communes', id: hoveredId }, { hover: false });
      }
      hoveredId = id;
      map.setFeatureState({ source: 'communes', id: id }, { hover: true });
      // la commune épinglée est déjà détaillée dans la fiche : pas de doublon en infobulle
      if (f.properties.c === selectedCode) { $('tooltip').style.opacity = 0; return; }
      showTooltip(e, f.properties);
    }

    // Survol (souris uniquement : sur écran tactile, un appui épingle la fiche).
    var canHover = window.matchMedia('(hover: hover)');
    map.on('mousemove', 'communes-fill', function (e) {
      if (!canHover.matches) return;
      map.getCanvas().style.cursor = 'pointer';
      hoverFeature(e);
    });
    map.on('mouseleave', 'communes-fill', function () {
      map.getCanvas().style.cursor = '';
      clearHover();
    });
    // Clic / appui : épingle la commune dans une fiche, qui reste affichée jusqu'à sa fermeture.
    // Sur mobile, si une sheet est ouverte, le premier appui sert seulement à la refermer.
    map.on('click', function (e) {
      if (sheetMode() && (isOpen('col') || isOpen('info'))) {
        if (isOpen('col')) setPanel('col', false);
        if (isOpen('info')) setPanel('info', false);
        return;
      }
      var hit = map.queryRenderedFeatures(e.point, { layers: ['communes-fill'] });
      if (hit.length) selectCommune(hit[0].properties.c, e.lngLat);
    });
    map.on('movestart', function () { if (!canHover.matches) clearHover(); });
  }

  // ---------------------------------------------------------------- détail d'une commune
  function getScores(p) {
    // MapLibre renvoie les propriétés de type tableau sérialisées en chaîne JSON.
    var s = p.s;
    if (typeof s === 'string') { try { s = JSON.parse(s); } catch (err) { s = []; } }
    return s || [];
  }
  function deptOf(p) { return (labelByCode && labelByCode[p.c.slice(0, 2)]) || p.c.slice(0, 2); }
  function signed(d, dec) { return (d >= 0 ? '+' : '−') + fmt(Math.abs(d), dec); }

  // Contenu détaillé d'une commune : un candidat, ou — sans candidat sélectionné — les 12 d'un coup.
  function communeBody(p) {
    var s = getScores(p);
    var nat = state.reference === 'official' ? NAT_OFFICIAL : NAT_DATASET;

    if (state.candidate === null) {
      var rows = CANDIDATES.map(function (c, i) {
        var sc = (s[i] != null ? s[i] : 0) / 10;
        return { i: i, sc: sc, d: sc - nat[i] };
      });
      var acc = 0;
      rows.forEach(function (r) { acc += r.d * r.d; });
      rows.sort(function (x, y) { return y.sc - x.sc; });
      return '<div class="cmn">' +
        '<div class="row"><span class="lbl">Écart global</span><span class="val">' + fmt(Math.sqrt(acc), 1) + ' pts</span></div>' +
        '<table class="ct"><thead><tr><th scope="col">Candidat</th><th scope="col">Commune %</th>' +
        '<th scope="col">National %</th><th scope="col">Écart pt</th></tr></thead><tbody>' +
        rows.map(function (r) {
          var c = CANDIDATES[r.i];
          return '<tr><th scope="row"><span class="dot" style="background:' + c.color + '"></span>' + c.label + '</th>' +
            '<td>' + fmt(r.sc, 1) + '</td><td>' + fmt(nat[r.i], 2) + '</td>' +
            '<td class="' + (r.d >= 0 ? 'pos' : 'neg') + '">' + signed(r.d, 1) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }

    var idx = state.candidate, c = CANDIDATES[idx];
    var score = (s[idx] != null ? s[idx] : 0) / 10;
    var diff = score - nat[idx];
    return '<div class="cmn">' +
      '<div class="row"><span class="lbl">' + c.label + ' (commune)</span><span class="val">' + fmt(score, 1) + ' %</span></div>' +
      '<div class="row"><span class="lbl">' + c.label + ' (national)</span><span class="val">' + fmt(nat[idx], 2) + ' %</span></div>' +
      '<div class="row diff"><span class="lbl">Écart</span><span class="val">' + signed(diff, 1) + ' pt' +
      (Math.abs(diff) >= 2 ? 's' : '') + '</span></div></div>';
  }

  function renderCommune() {
    if (!selectedCode) return;
    var p = featureByCode[selectedCode].properties;
    $('cName').textContent = p.n;
    $('cSub').textContent = deptOf(p) + ' · ' + (+p.e).toLocaleString('fr-FR') + ' exprimés';
    $('cBody').innerHTML = communeBody(p);
    placeCard();
  }

  function selectCommune(code, lngLat) {
    var f = featureByCode && featureByCode[code];
    if (!f || !map) return;
    if (selectedCode && selectedCode !== code) map.setFeatureState({ source: 'communes', id: selectedCode }, { selected: false });
    selectedCode = code;
    map.setFeatureState({ source: 'communes', id: code }, { selected: true });
    document.body.classList.add('has-commune');
    $('tooltip').style.opacity = 0;
    setSearchValue(f.properties.n);
    selectedBBox = bbox(f.geometry);
    cardAnchor = lngLat || { lng: (selectedBBox[0][0] + selectedBBox[1][0]) / 2, lat: (selectedBBox[0][1] + selectedBBox[1][1]) / 2 };
    renderCommune();
    $('commune').scrollTop = 0;
    placeCard();
    if (lngLat && sheetMode()) keepVisible(lngLat);
  }

  function closeCommune() {
    if (!selectedCode) return;
    if (map) map.setFeatureState({ source: 'communes', id: selectedCode }, { selected: false });
    selectedCode = null;
    selectedBBox = cardAnchor = null;
    document.body.classList.remove('has-commune');
    setSearchValue('');
  }

  // Pose la fiche à côté de la commune sélectionnée (écran large et moyen). Ordre d'essai : le côté
  // précédent, puis droite, gauche, dessous, dessus ; on retient le premier où la fiche tient entièrement
  // dans la zone libre (hors panneaux ouverts et légende) sans recouvrir la commune. Si aucun ne convient
  // (commune très zoomée, écran étroit), la fiche se range dans l'angle haut-droit de la zone libre et
  // la carte est décalée pour dégager la commune.
  function placeCard() {
    var card = $('commune');
    if (!map || !selectedCode || !selectedBBox) return;
    if (sheetMode()) { card.style.left = card.style.top = card.style.maxHeight = ''; return; }

    var W = $('map').clientWidth, H = $('map').clientHeight, g = 16, edge = 14;
    var Lmin = isOpen('col') ? $('col').offsetWidth + 2 * edge : edge;
    var Rmax = W - (isOpen('info') ? $('info').offsetWidth + 2 * edge : edge);
    var pills = document.body.classList.contains('col-closed') || document.body.classList.contains('info-closed');
    var Tmin = pills ? 64 : edge, Bmax = H - 92;      // 92 px : légende en bas
    card.style.maxHeight = Math.max(160, Bmax - Tmin) + 'px';
    var cw = card.offsetWidth, ch = card.offsetHeight;

    var a = map.project(cardAnchor), p1 = map.project(selectedBBox[0]), p2 = map.project(selectedBBox[1]);
    var ob = { l: Math.min(p1.x, p2.x), r: Math.max(p1.x, p2.x), t: Math.min(p1.y, p2.y), b: Math.max(p1.y, p2.y) };
    // commune plus grande que la zone libre : on ne contourne plus que le point d'ancrage
    if (ob.r - ob.l > (Rmax - Lmin) * 0.6 || ob.b - ob.t > (Bmax - Tmin) * 0.8) {
      ob = { l: a.x - 24, r: a.x + 24, t: a.y - 24, b: a.y + 24 };
    }
    var cx = (ob.l + ob.r) / 2, cy = (ob.t + ob.b) / 2;
    function cX(x) { return Math.max(Lmin, Math.min(Rmax - cw, x)); }
    function cY(y) { return Math.max(Tmin, Math.min(Bmax - ch, y)); }
    var opts = {
      right: ob.r + g + cw <= Rmax ? { x: ob.r + g, y: cY(cy - ch / 2) } : null,
      left:  ob.l - g - cw >= Lmin ? { x: ob.l - g - cw, y: cY(cy - ch / 2) } : null,
      below: ob.b + g + ch <= Bmax ? { x: cX(cx - cw / 2), y: ob.b + g } : null,
      above: ob.t - g - ch >= Tmin ? { x: cX(cx - cw / 2), y: ob.t - g - ch } : null
    };
    var order = [cardSide, 'right', 'left', 'below', 'above'], pos = null;
    for (var i = 0; i < order.length; i++) {
      if (opts[order[i]]) { pos = opts[order[i]]; cardSide = order[i]; break; }
    }
    if (!pos) { pos = { x: Math.max(Lmin, Rmax - cw), y: Tmin }; cardSide = 'dock'; }
    card.style.left = Math.round(pos.x) + 'px';
    card.style.top = Math.round(pos.y) + 'px';
  }
  var placeQueued = false;
  function schedulePlaceCard() {
    if (placeQueued || !selectedCode) return;
    placeQueued = true;
    requestAnimationFrame(function () { placeQueued = false; placeCard(); });
  }

  // Fiche rangée dans l'angle : décale la carte vers la gauche jusqu'à ce que l'emprise de la commune
  // ne soit plus sous la fiche.
  function clearOfCard() {
    var r = $('commune').getBoundingClientRect();
    var p1 = map.project(selectedBBox[0]), p2 = map.project(selectedBBox[1]);
    var l = Math.min(p1.x, p2.x), rr = Math.max(p1.x, p2.x), t = Math.min(p1.y, p2.y), b = Math.max(p1.y, p2.y);
    if (rr > r.left - 12 && l < r.right && b > r.top && t < r.bottom) {
      userMoved = true;
      map.panBy([rr - (r.left - 24), 0], { duration: 300 });
    }
  }

  // Si la fiche vient recouvrir la commune cliquée, on décale la carte pour qu'elle reste visible.
  function keepVisible(lngLat) {
    var r = $('commune').getBoundingClientRect(), pt = map.project(lngLat), m = 28;
    var dx = 0, dy = 0;
    if (sheetMode()) {
      if (pt.y > r.top - m) dy = pt.y - Math.max(80, (r.top - m) / 2);
    } else if (pt.x > r.left - m && pt.x < r.right + m && pt.y > r.top - m && pt.y < r.bottom + m) {
      dx = pt.x - (r.left - 3 * m);
    }
    if (dx || dy) { userMoved = true; map.panBy([dx, dy], { duration: 300 }); }
  }

  // ---------------------------------------------------------------- recherche de commune
  var searchIndex = null;      // [{c, n, e, q}] : code, nom, exprimés, nom normalisé
  var suggestions = [];        // résultats affichés dans la liste déroulante
  var activeOpt = -1;          // option survolée au clavier

  // Minuscules sans accents ; tirets et apostrophes deviennent des espaces. Longueur préservée
  // caractère par caractère, ce qui permet de surligner la correspondance dans le nom d'origine.
  function normStr(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var d = s.charAt(i).normalize('NFD').charAt(0).toLowerCase().charAt(0);
      out += (d === '-' || d === '\'' || d === '\u2019' || d === '.') ? ' ' : d;
    }
    return out;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; });
  }
  function buildSearchIndex() {
    searchIndex = payload.communes.features.map(function (f) {
      return { c: f.properties.c, n: f.properties.n, e: +f.properties.e || 0, q: normStr(f.properties.n) };
    });
  }

  // Renvoie null si la saisie est trop courte (< 3 caractères), sinon {list, total, q}.
  function searchCommunes(raw) {
    var q = normStr(raw).replace(/\s+/g, ' ').trim();
    if (q.length < 3 || !searchIndex) return null;
    var res = [];
    for (var i = 0; i < searchIndex.length; i++) {
      var en = searchIndex[i], idx = en.q.indexOf(q);
      if (idx < 0) continue;
      res.push({ en: en, idx: idx, rank: idx === 0 ? 0 : (en.q.charAt(idx - 1) === ' ' ? 1 : 2) });
    }
    // début du nom d'abord, puis début de mot, puis le reste ; à rang égal, les plus peuplées en premier
    res.sort(function (x, y) { return x.rank - y.rank || y.en.e - x.en.e || (x.en.n < y.en.n ? -1 : 1); });
    return { q: q, list: res.slice(0, 10), total: res.length };
  }

  function setSearchValue(v) {
    $('cSearch').value = v;
    $('cSearchClear').hidden = !v;
  }
  function listIsOpen() { return !$('cList').hidden; }
  function hideList() {
    $('cList').hidden = true;
    $('cSearch').setAttribute('aria-expanded', 'false');
    $('cSearch').removeAttribute('aria-activedescendant');
    activeOpt = -1;
  }

  // La liste est en position fixe (pour ne pas être rognée par le défilement du panneau) ;
  // elle s'ouvre au-dessus du champ s'il n'y a pas assez de place en dessous.
  function positionList() {
    var ul = $('cList'), r = $('cSearchRow').getBoundingClientRect();
    var vv = window.visualViewport, vh = vv ? vv.height : window.innerHeight;
    var below = vh - r.bottom - 12, above = r.top - 12;
    ul.style.left = r.left + 'px';
    ul.style.width = r.width + 'px';
    if (below >= 220 || below >= above) {
      ul.style.top = (r.bottom + 4) + 'px'; ul.style.bottom = 'auto';
      ul.style.maxHeight = Math.max(120, Math.min(320, below)) + 'px';
    } else {
      ul.style.bottom = (window.innerHeight - r.top + 4) + 'px'; ul.style.top = 'auto';
      ul.style.maxHeight = Math.max(120, Math.min(320, above)) + 'px';
    }
  }

  function renderSuggest() {
    var raw = $('cSearch').value, q = raw.trim(), ul = $('cList'), html;
    suggestions = [];
    activeOpt = -1;
    $('cSearch').removeAttribute('aria-activedescendant');
    if (!q) { hideList(); return; }
    var r = searchCommunes(raw);
    if (!r) {
      html = '<li class="s-msg" role="presentation">Saisissez au moins 3 lettres…</li>';
    } else if (!r.list.length) {
      html = '<li class="s-msg" role="presentation">Aucune commune trouvée pour « ' + esc(q) + ' »</li>';
    } else {
      suggestions = r.list;
      html = r.list.map(function (o, i) {
        var n = o.en.n, name = esc(n.slice(0, o.idx)) + '<mark>' + esc(n.slice(o.idx, o.idx + r.q.length)) + '</mark>' + esc(n.slice(o.idx + r.q.length));
        var dep = (labelByCode && labelByCode[o.en.c.slice(0, 2)]) || '';
        return '<li role="option" id="opt-' + i + '" data-i="' + i + '" aria-selected="false">' +
          '<div class="s-name">' + name + '</div>' +
          '<div class="s-sub">' + esc(dep) + ' (' + o.en.c.slice(0, 2) + ') · ' + o.en.e.toLocaleString('fr-FR') + ' exprimés</div></li>';
      }).join('');
      if (r.total > r.list.length) {
        html += '<li class="s-msg" role="presentation">' + (r.total - r.list.length).toLocaleString('fr-FR') + ' autres résultats : précisez la recherche</li>';
      }
    }
    ul.innerHTML = html;
    positionList();
    ul.hidden = false;
    $('cSearch').setAttribute('aria-expanded', 'true');
  }

  function setOption(i) {
    var opts = $('cList').querySelectorAll('[role=option]');
    if (!opts.length) return;
    activeOpt = (i + opts.length) % opts.length;
    Array.prototype.forEach.call(opts, function (o, k) { o.setAttribute('aria-selected', k === activeOpt ? 'true' : 'false'); });
    $('cSearch').setAttribute('aria-activedescendant', opts[activeOpt].id);
    opts[activeOpt].scrollIntoView({ block: 'nearest' });
  }

  function chooseSuggestion(i) {
    var o = suggestions[i];
    if (!o) return;
    hideList();
    if (mqMobile.matches) $('cSearch').blur();   // ferme le clavier virtuel
    goToCommune(o.en.c);
  }

  // Sélectionne la commune (fiche) puis centre la carte dessus, en réservant la place de la fiche
  // et des panneaux ouverts pour que rien ne soit rogné.
  function goToCommune(code) {
    if (!featureByCode || !featureByCode[code]) return;
    userMoved = true;                       // évite que la fermeture d'un panneau recadre la France
    if (mqMobile.matches) {                 // sheet ou panneaux latéraux étroits : on dégage la carte
      if (isOpen('col')) setPanel('col', false);
      if (isOpen('info')) setPanel('info', false);
    }
    selectCommune(code);
    flyToCommune(code);
  }

  // Bouton « localiser » à côté du champ : recentre la commune choisie, ou prend le 1er résultat.
  function locateFromSearch() {
    if (selectedCode) { goToCommune(selectedCode); return; }
    var r = searchCommunes($('cSearch').value);
    if (r && r.list.length) goToCommune(r.list[0].en.c); else $('cSearch').focus();
  }

  // Remet tous les filtres à zéro : « Aucun candidat (vue globale) », référence officielle,
  // pas de commune sélectionnée, France entière à l'écran.
  function resetAll() {
    closeCommune();
    setSearchValue('');
    hideList();
    $('tooltip').style.opacity = 0;
    state.candidate = null; state.metric = 'global'; lastCandidate = 2;
    if (state.reference !== 'official') {
      state.reference = 'official';
      stats = computeStats();
      updateChipPct();
    }
    render();
    fitFrance(true);
  }

  function bindSearch() {
    var input = $('cSearch');
    input.addEventListener('input', function () {
      $('cSearchClear').hidden = !input.value;
      renderSuggest();
    });
    input.addEventListener('focus', function () { if (input.value) input.select(); });
    input.addEventListener('blur', function () { setTimeout(hideList, 120); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!listIsOpen()) renderSuggest(); setOption(activeOpt + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (listIsOpen()) setOption(activeOpt - 1); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (listIsOpen() && suggestions.length) chooseSuggestion(activeOpt >= 0 ? activeOpt : 0);
        else locateFromSearch();
      }
      else if (e.key === 'Escape' && listIsOpen()) { e.stopPropagation(); hideList(); }
      else if (e.key === 'Tab') hideList();
    });
    // mousedown : on garde le focus dans le champ ; la sélection se fait au clic
    $('cList').addEventListener('mousedown', function (e) { e.preventDefault(); });
    $('cList').addEventListener('click', function (e) {
      var li = e.target.closest ? e.target.closest('[role=option]') : null;
      if (li) chooseSuggestion(+li.getAttribute('data-i'));
    });
    $('cList').addEventListener('mousemove', function (e) {
      var li = e.target.closest ? e.target.closest('[role=option]') : null;
      if (li && +li.getAttribute('data-i') !== activeOpt) setOption(+li.getAttribute('data-i'));
    });
    // ✕ du champ : efface la commune (et ferme la fiche sur la carte)
    $('cSearchClear').addEventListener('click', function () {
      setSearchValue('');
      hideList();
      closeCommune();
      if (!mqMobile.matches) input.focus();
    });
    $('cLocate').addEventListener('click', locateFromSearch);
    $('resetAll').addEventListener('click', resetAll);
    $('col').addEventListener('scroll', hideList, { passive: true });
    window.addEventListener('resize', function () { if (listIsOpen()) positionList(); });
  }

  function showTooltip(e, p) {
    var tip = $('tooltip');
    tip.innerHTML = '<div class="tt-name">' + p.n + '</div>' +
      '<div class="tt-dept">' + deptOf(p) + ' · ' + (+p.e).toLocaleString('fr-FR') + ' exprimés</div>' +
      communeBody(p);
    // Positionnement : centré sur le pointeur, borné aux bords de la carte ;
    // bascule sous le pointeur s'il n'y a pas la place au-dessus.
    var W = $('map').clientWidth, m = 8;
    var tw = tip.offsetWidth, th = tip.offsetHeight;
    var x = Math.max(tw / 2 + m, Math.min(W - tw / 2 - m, e.point.x));
    var H = $('map').clientHeight;
    var above = e.point.y - 12 - th >= m;
    var below = e.point.y + 18 + th <= H - m;
    tip.style.left = x + 'px';
    if (above || !below && e.point.y > H / 2) {
      tip.style.top = Math.max(th + m, e.point.y - 12) + 'px';
      tip.style.transform = 'translate(-50%,-100%)';
    } else {
      tip.style.top = Math.min(e.point.y + 18, Math.max(m, H - th - m)) + 'px';
      tip.style.transform = 'translate(-50%,0)';
    }
    tip.style.opacity = 1;
  }

  // ---------------------------------------------------------------- localisation
  function bbox(geom) {
    var minX = 180, minY = 90, maxX = -180, maxY = -90;
    (function walk(c) {
      if (typeof c[0] === 'number') {
        if (c[0] < minX) minX = c[0];
        if (c[0] > maxX) maxX = c[0];
        if (c[1] < minY) minY = c[1];
        if (c[1] > maxY) maxY = c[1];
      } else { for (var i = 0; i < c.length; i++) walk(c[i]); }
    })(geom.coordinates);
    return [[minX, minY], [maxX, maxY]];
  }
  function flyToCommune(code) {
    var f = featureByCode && featureByCode[code];
    if (!f || !map) return;
    userMoved = true; // l'utilisateur a choisi une commune : on ne recadre plus sur la France
    map.fitBounds(bbox(f.geometry), { padding: insets(60, true), maxZoom: 11, duration: 900 });
  }

  // ---------------------------------------------------------------- boot
  async function boot() {
    initPanels();   // avant tout : évite que les panneaux couvrent la carte au chargement sur mobile
    bindPanels();
    try {
      if (typeof DecompressionStream === 'undefined') {
        $('loadingText').innerHTML = 'Navigateur non compatible (DecompressionStream requis).<br>Utilisez une version récente de Chrome, Firefox, Edge ou Safari.';
        return;
      }
      var bytes = b64ToBytes(window.ECART_GEO_B64);
      var text = await gunzipToString(bytes);
      payload = JSON.parse(text);
      window.ECART_GEO_B64 = null;

      labelByCode = {};
      payload.departements.features.forEach(function (f) { labelByCode[f.properties.code] = f.properties.nom; });

      featureByCode = {};
      payload.communes.features.forEach(function (f) { featureByCode[f.properties.c] = f; });

      stats = computeStats();
      buildSearchIndex();
      buildUI();
      bindSearch();
      initMap();
      render();
    } catch (err) {
      console.error(err);
      $('loadingText').innerHTML = 'Erreur au chargement : ' + err.message;
    }
  }

  boot();
})();
