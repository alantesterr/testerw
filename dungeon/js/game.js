/* =====================================================================
   ИГРА: сцены (домик → холл → путь → тема/этаж → комната), ходьба,
   бой, сердечки, комбо, IQ, огонёк. Этап 1.
   ===================================================================== */
(function () {
  'use strict';
  var D = window.DG, A = window.DA, esc = D.esc;
  var $ = function (id) { return document.getElementById(id); };
  var cv = $('scene'), c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
  var panel = $('panel'), screenEl = $('screen'), stageEl = $('stage');
  var S = D.save;

  /* ---------- общее состояние ---------- */
  var G = { scene: 'house', t0: performance.now(), hero: { x: 240, anim: 'idle', f: 0, flash: 0, target: null, onArrive: null }, room: null };
  var now = function () { return performance.now(); };

  /* ---------- HUD ---------- */
  function hud() {
    $('hud').hidden = false; updBack();
    var h = '';
    for (var i = 0; i < S.maxHp; i++) h += '<i style="background-image:url(' + (i < S.hp ? A.heartUrl.ui_heart_full : A.heartUrl.ui_heart_empty) + ')"></i>';
    $('hudHearts').innerHTML = h;
    $('hudIq').textContent = S.iq;
    var r = G.room;
    $('hudCombo').hidden = true; $('hudIq').parentNode.hidden = !!r;   /* в бою — только сердечки и уровень; IQ и комбо всплывают цифрами */
  }
  function where(t) { $('hudWhere').textContent = t || ''; }
  function floater(text, x, y, color) {
    var el = document.createElement('div'); el.className = 'floater'; el.textContent = text; el.style.color = color || '#FFD25A';
    el.style.left = (x / A.W * 100) + '%'; el.style.top = (y / A.H * 100) + '%'; $('floaters').appendChild(el);
    setTimeout(function () { el.remove(); }, 3700);
  }
  function labels(list) {
    $('floaters').querySelectorAll('.lbl').forEach(function (e) { e.remove(); });
    (list || []).forEach(function (l) {
      var el = document.createElement('div'); el.className = 'lbl'; el.textContent = l.text;
      el.style.cssText = 'position:absolute;transform:translate(-50%,-100%);left:' + (l.x / A.W * 100) + '%;top:' + (l.y / A.H * 100) + '%;background:rgba(10,8,16,.8);color:' + (l.color || '#e8e4f8') + ';font-weight:700;font-size:clamp(11px,1.5vw,15px);padding:2px 8px;border-radius:6px;white-space:nowrap';
      $('floaters').appendChild(el);
    });
  }

  /* ---------- переходы ---------- */
  function show(stage) { stageEl.hidden = !stage; screenEl.hidden = !!stage; }
  function go(scene, arg) {
    if (scene !== 'exam' && G.exTimer) { clearInterval(G.exTimer); G.exTimer = null; }
    autoStop(); G.prevScene = G.scene; G.scene = scene; labels([]); if ($('libTip')) $('libTip').hidden = true; G.hero.onArrive = null; G.hero.target = null;
    clearTimeout(G.idleT); document.querySelectorAll('.door-hint').forEach(function (e) { e.remove(); });
    if (scene !== 'room') G.room = null;
    G.intruder = null;
    clearTimeout(G.watchT); $('app').classList.remove('watch'); hideBubble();
    ({ house: enterHouse, subject: enterSubject, exam: enterExam, hall: enterHall, path: enterLib, event: enterEvent, lake: enterLake, floor: enterFloor, room: enterRoom })[scene](arg);
    hud(); window.scrollTo(0, 0);
  }
  /* «Тема 3» у предметов по силлабусу, «Этаж 3» у C++ */
  function fname(f) { return f.practice ? 'Практика' : f.rep || f.drill || f.arena ? f.title : f.lab ? 'Лабы: EWB' : f.syll ? 'Тема ' + f.n : f.final ? 'Финальный этаж' : 'Этаж ' + f.n; }
  /* тема по номеру (у лаб EWB номер 16, поэтому не по индексу) */
  function floorBy(n) { if (n === 'arena' && G.arena) return G.arena; if (n === 'rep' && G.rep) return G.rep; if (n === 'exam' && G.exf) return G.exf; return D.floors.filter(function (f) { return f.n === +n; })[0] || D.floors[0]; }
  /* ---------- ПЕЩЕРА ТЕМЫ («Тропа знаний») ----------
     Тема = пещера вниз: комнаты по порядку, внизу босс. Комнату не выбираешь — входишь в ту, где остановился.
     Все вопросы темы при каждом проходе случайно раскиданы по комнатам (за проход попадутся все).
     Пройденные комнаты горят золотом; можно вернуться в любую открытую; «Возродить монстров» — проход заново
     (тогда монстры спрашивают и «наоборот»). Состояние прохода: S.runs[f.id]. */
  function caveOn(f) { return !!f && !f.practice && !f.drill && !f.rep && !f.exam && !f.arena && typeof f.n === 'number'; }
  function caveN(f) { return f.rooms.filter(function (r) { return !r.boss; }).length; }
  function caveRun(f, reset) {
    S.runs = S.runs || {};
    var run = S.runs[f.id], ids = poolIds(f);
    if (!run || reset || run.size !== ids.length) {
      var order = ids.slice(); for (var i = order.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }
      run = S.runs[f.id] = { order: order, size: ids.length, at: 0, cleared: [], seed: Math.floor(Math.random() * 1e6), revived: run ? (run.revived || 0) + (reset ? 1 : 0) : 0 };
      G.cavePrev = {}; D.persist();
    }
    return run;
  }
  function runQs(f, k) { var run = caveRun(f), n = caveN(f), L = run.order.length; return run.order.slice(Math.floor(k * L / n), Math.floor((k + 1) * L / n)); }
  function caveOpen(f, k) { var run = caveRun(f); return k <= run.at || run.cleared[k] || (k > 0 && run.cleared[k - 1]); }
  /* какие монстры сидят в комнате (для картинки пещеры) — тот же расчёт, что при входе в комнату */
  function cavePreview(f, k) {
    var run = caveRun(f), key = f.id + ':' + run.seed + ':' + k; G.cavePrev = G.cavePrev || {};
    if (!G.cavePrev[key]) {
      var boss = k >= caveN(f), items = boss ? orderIds(poolIds(f)).slice(0, 10 + tierOf(f)).map(qi) : runQs(f, k).map(qi);
      G.cavePrev[key] = makeMons(f, items, boss, run.seed + k * 17).map(function (m) { return m.key; });
    }
    return G.cavePrev[key];
  }
  /* рисунок пещеры: комнаты-диорамы зигзагом вниз, монстры в каждой, внизу логово босса в лаве */
  function drawCave(c, W, H, f, t, hero) {
    /* комнаты идут зигзагом в две колонки и по высоте заходят друг на друга — так они крупнее и монстров видно */
    var run = caveRun(f), n = caveN(f), top = 26, bossH = Math.min(64, H * 0.22), step = (H - top - bossH - 14) / Math.max(1, n - 1 + 1.75), roomH = Math.min(step * 1.75, 70), rowH = step, bw = W * 0.45, rects = [];
    c.fillStyle = '#100c16'; c.fillRect(0, 0, W, H);
    var th = A.THEMES[themeOf(f)] || {};
    c.fillStyle = '#FAC775'; c.font = 'bold 11px system-ui, sans-serif'; c.textBaseline = 'middle';
    c.fillText(fname(f) + ' · ' + (th.name || ''), 10, 13);
    c.textAlign = 'right'; c.fillText(run.cleared[n] ? 'тема пройдена ✓' : 'до босса: ' + Math.max(0, n - run.cleared.slice(0, n).filter(Boolean).length) + ' ' + plural(Math.max(0, n - run.cleared.slice(0, n).filter(Boolean).length), 'комната', 'комнаты', 'комнат'), W - 10, 13); c.textAlign = 'left';
    for (var k = 0; k <= n; k++) {
      var boss = k === n, x = boss ? W * 0.06 : (k % 2 ? W * 0.51 : W * 0.04), y = boss ? H - bossH - 6 : top + k * rowH, w = boss ? W * 0.88 : bw, h = boss ? bossH : roomH;
      rects.push({ k: k, x: x, y: y, w: w, h: h });
    }
    /* коридоры */
    c.strokeStyle = '#2e2638'; c.lineWidth = 6;
    for (var k2 = 0; k2 < n; k2++) { var a = rects[k2], b = rects[k2 + 1]; c.beginPath(); c.moveTo(a.x + a.w / 2, a.y + a.h); c.lineTo(b.x + b.w / 2, b.y); c.stroke(); }
    rects.forEach(function (r) {
      var boss = r.k === n, done = !!run.cleared[r.k], cur = hero && hero.k === r.k, open = caveOpen(f, r.k);
      /* комната: кирпичная стена, пол, факелы */
      c.fillStyle = boss ? '#2a0a10' : '#2a2236'; c.fillRect(r.x, r.y, r.w, r.h);
      if (!boss) { c.fillStyle = '#3a3048'; for (var by = r.y + 2; by < r.y + r.h - 7; by += 6) for (var bx = r.x + ((by - r.y) % 12 ? 0 : 6); bx < r.x + r.w - 4; bx += 12) c.fillRect(bx, by, 10, 4); }
      c.fillStyle = boss ? '#3a1014' : '#4a3d32'; c.fillRect(r.x, r.y + r.h - 6, r.w, 6);
      if (boss) { var la = 0.6 + 0.3 * Math.sin(t / 250); c.fillStyle = 'rgba(255,90,26,' + la.toFixed(2) + ')'; c.fillRect(r.x, r.y + r.h - 5, r.w, 5); }
      if (!boss) { var fa = 0.7 + 0.3 * Math.sin(t / 180 + r.k); c.fillStyle = 'rgba(255,184,74,' + (done ? fa : 0.35).toFixed(2) + ')'; c.fillRect(r.x + 4, r.y + 3, 3, 5); c.fillRect(r.x + r.w - 7, r.y + 3, 3, 5); }
      /* монстры этой комнаты */
      var keys = cavePreview(f, r.k), mh = boss ? r.h * 0.95 : r.h * 0.62, step = (r.w - 16) / Math.max(1, keys.length);
      keys.forEach(function (key, i) {
        var M = A.MON[key]; if (!M) return;
        var big = mh / Math.max(8, A.monHeight(key) * (M.boss ? 1 : 1)), mx = boss ? r.x + r.w * 0.62 + (i - keys.length + 1) * 24 : r.x + 12 + step * (i + 0.5) + (cur ? 10 : 0), my = r.y + r.h - 4;
        A.drawMonster(c, key, 'idle', t + i * 200, mx, my, done ? 0.3 : open || boss ? 1 : 0.8, Math.min(1, big));
      });
      if (boss) { c.fillStyle = '#F09595'; c.font = 'bold 10px system-ui, sans-serif'; c.fillText('БОСС: ' + (A.MON[keys[keys.length - 1]] || {}).name, r.x + 8, r.y + 10); }
      /* рамка: пройдено — золото с ✓, ты здесь — бирюза */
      c.lineWidth = 2; c.strokeStyle = done ? '#FAC775' : cur ? '#5DCAA5' : boss ? '#E24B4A' : '#4a3d5c'; c.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
      if (done) { c.fillStyle = 'rgba(250,199,117,.14)'; c.fillRect(r.x, r.y, r.w, r.h); c.fillStyle = '#FAC775'; c.font = 'bold 11px system-ui, sans-serif'; c.fillText('✓', r.x + r.w - 14, r.y + 10); }
      if (!open && !boss && !done) { c.fillStyle = 'rgba(8,6,12,.12)'; c.fillRect(r.x, r.y, r.w, r.h); }
      if (hero && hero.glow && hero.glowK === r.k) { c.fillStyle = 'rgba(250,199,117,' + (0.4 * hero.glow).toFixed(2) + ')'; c.fillRect(r.x, r.y, r.w, r.h); c.lineWidth = 3; c.strokeStyle = 'rgba(255,230,160,' + hero.glow.toFixed(2) + ')'; c.strokeRect(r.x, r.y, r.w, r.h); }
    });
    /* герой */
    if (hero) {
      var ra = rects[hero.from != null ? hero.from : hero.k], rb = rects[hero.k], p = hero.p == null ? 1 : hero.p;
      var hx = (ra.x + 16) + ((rb.x + 16) - (ra.x + 16)) * p, hy = (ra.y + ra.h - 4) + ((rb.y + rb.h - 4) - (ra.y + ra.h - 4)) * p;
      A.drawHero(c, p < 1 ? 'walk' : 'idle', Math.floor(t / (p < 1 ? 110 : 450)), hx, hy, Math.max(0.35, (roomH * 0.55) / 42));
    }
    return rects;
  }
  /* переход: на весь экран сцены пещера, герой идёт из комнаты from в комнату to; клик/Enter — пропустить */
  /* Камера как в кино: вся пещера → герой идёт → плавный зум в комнату → комната «проявляется».
     Вход в тему: сначала общий план (чтобы рассмотреть пещеру), потом зум к комнате, где ты остановился.
     Из комнаты в комнату: отъезд от пройденной комнаты (она загорается золотом), проход, наезд на новую. */
  function caveTransition(f, from, to, done, intro) {
    var cn = caveN(f), nm = function (k) { return k >= cn ? 'логово босса' : 'комнату ' + (k + 1); };
    show(true); setPanel('<p class="msg cave-msg">' + (intro ? 'Спускаемся в пещеру… Ты в ' + (to >= cn ? 'логове босса' : 'комнате ' + (to + 1)) + '.' : 'Комната пройдена ✓ Идём в ' + nm(to) + '…') + ' <span class="hint">(нажми на картинку, чтобы пропустить)</span></p>');
    var sw = $('sceneWrap'), cv = document.createElement('canvas'), W = 480, H = 270, Q = 2, t0 = performance.now(), fin = false;
    cv.width = W * Q; cv.height = H * Q; cv.className = 'cave-ov'; sw.appendChild(cv); var c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
    /* где комнаты (нужно для камеры) — считаем один раз на запасном холсте */
    var tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; var rects = drawCave(tmp.getContext('2d'), W, H, f, t0, null);
    var camOf = function (r) { var s = Math.min(W / r.w, H / r.h) * 0.9; return { x: r.x + r.w / 2, y: r.y + r.h / 2, s: Math.max(1, s) }; };
    var full = { x: W / 2, y: H / 2, s: 1 }, cFrom = camOf(rects[from] || rects[0]), cTo = camOf(rects[to] || rects[0]);
    var ease = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
    var mix = function (a, b, k) { k = ease(Math.max(0, Math.min(1, k))); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, s: a.s + (b.s - a.s) * k }; };
    /* фазы (мс): [отъезд/осмотр, проход героя, пауза, наезд, задержка в комнате] */
    var sp = fast() ? 0.4 : 1, walk = from === to ? 0 : 1500;
    var ph = intro ? [1300, walk, 350, 1500, 450] : [1100, walk, 450, 1500, 450];
    ph = ph.map(function (x) { return x * sp; });
    var at = [0]; ph.forEach(function (x, i) { at.push(at[i] + x); }); var dur = at[5];
    var end = function () { if (fin) return; fin = true; G.caveSkip = null; done(); cv.classList.add('out'); setTimeout(function () { cv.remove(); }, 900); };
    G.caveSkip = end; cv.onclick = end;
    (function frame(t) {
      if (fin) return;
      var e = t - t0, cam, p = 0, glow = null;
      if (e < at[1]) cam = intro ? mix({ x: W / 2, y: H * 0.42, s: 1.12 }, full, e / ph[0]) : mix(cFrom, full, e / ph[0]);   /* вход: лёгкий «спуск» камеры; иначе отъезд от комнаты */
      else if (e < at[2]) { cam = full; p = ease((e - at[1]) / ph[1]); }
      else if (e < at[3]) { cam = full; p = 1; }
      else { cam = mix(full, cTo, (e - at[3]) / ph[3]); p = 1; }
      if (!intro && from !== to) glow = Math.max(0, 1 - Math.abs(e - ph[0] * 0.7) / (ph[0] * 0.7));   /* пройденная комната вспыхивает золотом */
      c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#100c16'; c.fillRect(0, 0, cv.width, cv.height);
      c.setTransform(Q * cam.s, 0, 0, Q * cam.s, Q * (W / 2 - cam.x * cam.s), Q * (H / 2 - cam.y * cam.s));
      drawCave(c, W, H, f, t, { k: to, from: from, p: from === to ? 1 : p, glowK: from, glow: glow });
      if (e >= dur) return end();
      requestAnimationFrame(frame);
    })(performance.now());
  }
  /* карта пещеры: нажми на открытую комнату — герой пойдёт туда; «Возродить монстров» — проход заново */
  function openCaveMap() {
    var R = G.room, f = R && R.f; if (!f || !caveOn(f)) return;
    var run = caveRun(f);
    var h = '<header class="md-top"><b>🗺 Пещера · ' + esc(fname(f)) + '</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body">' +
      '<canvas id="caveMap" width="480" height="300" class="cave-map"></canvas><p class="hint">Нажми на открытую комнату, чтобы перейти. Пройденные горят золотом.</p>' +
      '<div class="row"><button class="btn ghost" data-revive>⟲ Возродить монстров</button><button class="btn primary" data-close>Назад в бой</button></div></div>';
    modal(h, function (el) {
      var cv = el.querySelector('#caveMap'), c = cv.getContext('2d'), rects = [], alive = true; c.imageSmoothingEnabled = false;
      (function frame(t) { if (!alive || !document.body.contains(cv)) return; rects = drawCave(c, 480, 300, f, t, { k: R.k }); requestAnimationFrame(frame); })(performance.now());
      cv.onclick = function (e) {
        var b = cv.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 480, y = (e.clientY - b.top) / b.height * 300;
        var r = rects.filter(function (q) { return x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h; })[0];
        if (!r || r.k === R.k) return; if (!caveOpen(f, r.k)) return toast('Сначала пройди комнаты выше', '#F09595');
        alive = false; closeModal(); caveTransition(f, R.k, r.k, function () { go('room', { f: f.n, k: r.k }); });
      };
      el.querySelector('[data-revive]').onclick = function () { alive = false; closeModal(); reviveCave(f); };
      el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = function () { alive = false; closeModal(); }; });
    });
  }
  function reviveCave(f) {
    caveRun(f, true); toast('Монстры возродились! Пройди тему ещё раз — закрепляем.', '#FAC775');
    caveTransition(f, 0, 0, function () { go('room', { f: f.n, k: 0 }); }, true);
  }
  /* выход на высокой ноте: после 25+ минут — после победы предлагаем закончить с итогом «сегодня выучено +N» */
  function learnedAll() { var seen = {}, n = 0; Object.keys(D.SUBJ).forEach(function (s) { D.SUBJ[s].floors.forEach(function (f) { f.pool.forEach(function (q) { if (!seen[q.id]) { seen[q.id] = 1; if (D.learned(q.id)) n++; } }); }); }); return n; }
  function highNote() {
    if (!G.sessStart) return '';
    var min = Math.round((Date.now() - G.sessStart) / 60000); if (min < 25) return '';
    var plus = Math.max(0, learnedAll() - (G.sessL0 || 0));
    return '<div class="wave-msg ok high-note">⭐ Ты учишься уже ' + min + ' мин и выучил +' + plus + ' ' + plural(plus, 'вопрос', 'вопроса', 'вопросов') + '. Отличный момент закончить на высокой ноте — завтра продолжишь с этого места. <button class="btn ghost" data-rest>Закончить на сегодня</button></div>';
  }
  function wireHighNote(root) { var b = (root || document).querySelector('[data-rest]'); if (b) b.onclick = function () { G.arenaTok = 0; go('house'); toast('До завтра! Прогресс сохранён.', '#9FE1CB'); }; }
  /* тема пройдена: праздник и выбор — возродить монстров, следующая тема или карта */
  function caveDone(f) {
    show(false); where(fname(f) + ' · пройдено');
    var st = D.stats(poolIds(f)), m = floorMastery(f), next = D.floors.filter(function (x) { return x.n > f.n; })[0];
    screenEl.innerHTML = '<div class="cave-done"><div class="confetti"></div><h1>🏆 ' + esc(fname(f)) + ' пройдена!</h1><p class="msg">' + esc(f.title) + '</p>' +
      '<p class="msg">Освоено <b>' + m + '%</b> · вопросов увидено ' + st.seen + ' из ' + st.total + (st.bad ? ' · ошибок к повтору: <b class="bad">' + st.bad + '</b>' : '') + '</p>' +
      highNote() + '<div class="row" style="margin-top:14px">' + (next ? '<button class="btn primary" data-next>▶ ' + esc(fname(next)) + '<kbd>Enter</kbd></button>' : '') +
      '<button class="btn ' + (next ? 'ghost' : 'primary') + '" data-revive>⟲ Возродить монстров (закрепить)</button><button class="btn ghost" data-map>К карте тем</button></div></div>';
    var nb = screenEl.querySelector('[data-next]'); if (nb) nb.onclick = function () { go('floor', next.n); };
    screenEl.querySelector('[data-revive]').onclick = function () { reviveCave(f); };
    screenEl.querySelector('[data-map]').onclick = function () { go('path'); }; wireHighNote(screenEl);
    G.buttons = [btn('Дальше', 'primary', 'Enter', next ? function () { go('floor', next.n); } : function () { reviveCave(f); })];
  }
  /* ---------- АРЕНА ПОДГОТОВКИ: без карты и комнат — монстры идут сами, по 10 вопросов ----------
     Вопросы — «зубрёжкой» (как у ИКТ): новые часто, ошибки чаще всего (не сразу), выученные почти не попадаются.
     Набор: предмет и РК1 / РК2 / всё (у ИКТ — уровни). Каждые 10 вопросов — итог и «Ещё 10» (сам через 3 с). */
  function arenaScopes(sj) {
    if (sj.drill) return [{ id: 'all', label: 'Всё подряд (все вопросы)', floors: sj.floors.slice(-1) }, { id: 'exam', label: '🎓 Как на экзамене (40 вопросов, 50 мин)', floors: sj.floors.slice(-1), exam: true }];   /* ИКТ: без деления на РК1 / РК2 / экзамен */
    /* РК1 / РК2 больше не выбираем: только «всё подряд» (все темы) и «как на экзамене» */
    var all = sj.floors.filter(function (f) { return f.pool.length; });
    return [{ id: 'all', label: 'Всё подряд (все темы)', floors: all }, { id: 'exam', label: '🎓 Как на экзамене (40 вопросов, 50 мин)', floors: all, exam: true }];
  }
  function openArena(fixed) {
    var subs = fixed ? [D.SUBJ[fixed]] : subjList(), cur = fixed || D.subjId, last = S.arenaLast || {};
    /* какой предмет отмечен: у двери — всегда этот предмет; иначе последний выбранный (если он есть в списке) */
    var selS = fixed || (subs.some(function (sj) { return sj.id === last.s; }) ? last.s : cur);
    if (!subs.some(function (sj) { return sj.id === selS; })) selS = subs[0].id;
    if (last.s !== selS) last = { s: selS };   /* «что учим» помним только для того же предмета */
    var h = '<header class="md-top"><b>🌀 Хаос-забег</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body">' +
      '<p class="hint">Монстры идут сами, по 10 случайных вопросов. Иногда приходит босс — и злится, если ты слишком хорошо отвечаешь. Новые — часто, ошибки — чаще всего, выученное (3 раза подряд верно) почти не попадается.</p>' +
      '<h4' + (fixed ? ' hidden' : '') + '>Предмет</h4><div class="seg" id="arS"' + (fixed ? ' hidden' : '') + '>' + subs.map(function (sj) { return '<label><input type="radio" name="arS" value="' + sj.id + '"' + (sj.id === selS ? ' checked' : '') + '><span>' + esc(sj.title) + '</span></label>'; }).join('') + '</div>' +
      '<h4>Что учим</h4><div class="seg" id="arC"></div><p class="msg" id="arInfo"></p>' +
      '<div class="row"><button class="btn primary" data-start>Начать<kbd>Enter</kbd></button><button class="btn ghost" data-close>Назад</button></div></div>';
    modal(h, function (el) {
      var val = function (n) { var r = el.querySelector('input[name="' + n + '"]:checked'); return r ? r.value : ''; };
      var fill = function () {
        var sj = D.SUBJ[val('arS') || selS], sc = arenaScopes(sj), pick = sc.filter(function (x) { return x.id === last.c; })[0] ? last.c : sc[0].id;
        el.querySelector('#arC').innerHTML = sc.map(function (x) { return '<label><input type="radio" name="arC" value="' + x.id + '"' + (x.id === pick ? ' checked' : '') + '><span>' + esc(x.label) + '</span></label>'; }).join('');
        el.querySelectorAll('input[name="arC"]').forEach(function (i) { i.onchange = info; }); info();
      };
      var info = function () {
        var sj = D.SUBJ[val('arS') || selS], x = arenaScopes(sj).filter(function (y) { return y.id === val('arC'); })[0]; if (!x) return;
        var ids = arenaIds(x.floors), l = ids.filter(D.learned).length;
        el.querySelector('#arInfo').innerHTML = 'Вопросов: <b>' + ids.length + '</b> · выучено: <b>' + l + '</b> (' + (ids.length ? Math.round(l / ids.length * 100) : 0) + '%)';
      };
      el.querySelectorAll('input[name="arS"]').forEach(function (i) { i.onchange = fill; }); fill();
      var start = function () { var s = val('arS') || selS, c = val('arC'); if (!c) return; closeModal(); S.arenaLast = { s: s, c: c }; D.persist(); if (c === 'exam') { D.useSubject(s); return startExamHall(); } buildArena(s, c); };
      el.querySelector('[data-start]').onclick = start; G.modalEnter = start;
    });
  }
  function arenaIds(floors) { var seen = {}, out = []; floors.forEach(function (f) { f.pool.forEach(function (q) { if (!seen[q.id]) { seen[q.id] = 1; out.push(q.id); } }); }); return out; }
  function buildArena(sid, cid, batch, noRoll) {
    var sj = D.SUBJ[sid]; D.useSubject(sid);
    var x = arenaScopes(sj).filter(function (y) { return y.id === cid; })[0] || arenaScopes(sj)[0];
    var pool = [], byId = {}, texts = [];
    var xfl = x.floors, tsel = cid === 'all' && !sj.drill ? topicSel(sid) : null;   /* выбранные темы («⚙ Темы») */
    if (tsel) { xfl = x.floors.filter(function (f) { return tsel.indexOf(f.n) >= 0; }); if (!xfl.length) xfl = x.floors; }
    xfl.forEach(function (f) { f.pool.forEach(function (q) { if (!byId[q.id]) { byId[q.id] = q; pool.push(q); } }); texts = texts.concat(f.texts); });
    var prev = G.arena && G.arena.subj === sid && G.arena.cid === cid ? G.arena : null;
    G.arena = { n: 'arena', arena: true, cid: cid, id: sid + '-arena-' + cid, label: 'Всё подряд', title: 'Всё подряд · ' + sj.short + (tsel ? ' · темы ' + rangesText(tsel) : ''), texts: texts, pool: pool, byId: byId, tasks: [], taskById: {},
      rooms: [{ k: 0, sec: null, secs: [], boss: false, tasks: [], label: 'Арена', qs: [] }], final: false, subj: sid, syll: !!sj.syll,
      batch: batch != null ? batch : prev ? prev.batch + 1 : 0, l0: prev ? prev.l0 : pool.filter(function (q) { return D.learned(q.id); }).length };
    /* умная рулетка: иногда вместо монстров — особая комната (не в самой первой десятке забега) */
    if (!noRoll && (G.arena.batch > 0 || EV_BOOST > 1)) { var ek = G.evForce || evRoll(); G.evForce = null; if (ek) return startEvent(ek, sid, cid); }
    go('room', { f: 'arena', k: 0, again: 1 });
  }
  function arenaLine(f) { var l = f.pool.filter(function (q) { return D.learned(q.id); }).length; return f.title + ' · выучено ' + l + ' из ' + f.pool.length; }
  /* ---------- ПОВТОРЕНИЕ РК: одна комната из самых слабых вопросов всего РК ----------
     Сначала ошибки, потом едва знакомые, потом ещё не увиденные. Ответы идут в прогресс своих тем. */
  var REP_N = 15;
  function repRank(id) { var r = D.save.srs[id]; if (D.isBad(id)) return 0; if (!r) return 2; return r.l <= 1 ? 1 : 3 + r.l; }
  function repFloors(rk) { return D.floors.filter(function (f) { return !rk || rkOf(f) === rk; }); }
  function repWeak(rk) { return repFloors(rk).reduce(function (n, f) { return n + D.badIds(f).length; }, 0); }
  function buildRep(rk) {
    var fl = repFloors(rk), pool = [], byId = {}, texts = [];
    fl.forEach(function (f) { f.pool.forEach(function (q) { if (!byId[q.id]) { byId[q.id] = q; pool.push(q); } }); texts = texts.concat(f.texts); });
    var ids = pool.map(function (q) { return q.id; }).sort(function (a, b) { return (repRank(a) - repRank(b)) || (Math.random() - 0.5); }).slice(0, REP_N);
    var title = 'Повторение ' + (rk ? 'РК' + rk : 'всех тем');
    G.rep = { n: 'rep', rep: true, rk: rk, id: D.subjId + '-rep' + rk, label: 'Повторение', title: title, texts: texts, pool: pool, byId: byId, tasks: [], taskById: {},
      rooms: [{ k: 0, sec: null, secs: [], boss: false, tasks: [], label: title, qs: ids }], final: false, subj: D.subjId, syll: !!D.subj.syll };
    go('room', { f: 'rep', k: 0, again: 1 });
  }
  function subjTitle() { return D.subj ? D.subj.title : 'C++'; }
  /* ---------- навигация как в играх ----------
     Слева одна кнопка «назад», на ней всегда написано, КУДА она ведёт (в домике — «StudyPlay»).
     Справа «☰» — меню-пауза (и клавиша Esc): продолжить, карта тем, домик, рюкзак, лавка,
     настройки и отдельно — выйти в StudyPlay. */
  var BACK = { house: null, subject: 'house', exam: 'house', hall: 'house', path: 'hall', event: 'path', lake: 'house', floor: 'path', room: 'floor' };
  function backLabel(to) { return { sp: 'StudyPlay', house: 'Домик', hall: 'Зал', path: 'Библиотека', floor: 'Комнаты', level: 'Уровень' }[to] || 'Назад'; }
  /* быстрый выход: из подземелья — сразу в библиотеку, из библиотеки/зала/озера — домой (рядом с «Назад») */
  function homeTarget() { var sc = G.scene; if ((sc === 'room' && G.room && !G.room.f.exam) || sc === 'floor' || sc === 'event') return D.subj ? 'path' : 'house'; if (sc === 'path' || sc === 'hall' || sc === 'lake' || sc === 'subject') return 'house'; return null; }
  function updHome() {
    var b = $('hudHome'); if (!b) return; var to = homeTarget(), back = BACK[G.scene];
    if (back === 'floor' && G.room && (G.room.f.rep || caveOn(G.room.f) || G.room.f.arena)) back = 'path';
    b.hidden = !to || to === back; if (b.hidden) return;
    b.innerHTML = to === 'path' ? '📚 <span>Библиотека</span>' : '🏠 <span>Домой</span>'; b.title = to === 'path' ? 'Сразу в библиотеку предмета' : 'Домой, в домик';
    b.onclick = function () {
      var goT = function () { G.ev = to === 'path' ? null : G.ev; if (G.scene === 'lake') G.ev = null; go(to); };
      if (G.scene === 'room' && G.room && G.room.mon && !G.room.mon.dead) return confirmBox('Выйти в библиотеку?', 'Ответы уже сохранены. Вернуться можно в любой момент.', 'В библиотеку', goT);
      goT();
    };
  }
  function updBack() {
    updHome();
    var to = BACK[G.scene], b = $('hudBack'); if (to === 'floor' && G.room && (G.room.f.rep || caveOn(G.room.f))) to = 'path'; if (to === 'floor' && G.room && (G.room.f.exam || G.room.f.arena)) to = 'path'; if (to === 'floor' && G.room && G.room.f.drill) to = 'level';
    b.hidden = !to; if (!to) return;
    $('hudBackT').textContent = backLabel(to);
    b.classList.toggle('exit', to === 'sp');
    b.title = to === 'sp' ? 'Выйти в StudyPlay (прогресс сохранён)' : 'Назад: ' + backLabel(to) + ' (Backspace)';
  }
  function exitToSP() { D.persist(); }
  function goFloorBack() { go('floor', G.room ? G.room.floor : S.at && S.at.f); }
  function confirmBox(title, text, yes, onYes) {
    modal('<header class="md-top"><b>' + esc(title) + '</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body"><p class="msg">' + esc(text) + '</p><div class="row"><button class="btn primary" data-yes>' + esc(yes) + '</button><button class="btn ghost" data-close>Остаться</button></div></div>', function (el) {
      el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; });
      el.querySelector('[data-yes]').onclick = function () { closeModal(); onYes(); };
      G.modalEnter = function () { closeModal(); onYes(); };
    });
  }
  function goBack() {
    var to = BACK[G.scene];
    if (!to) return;
    if (G.scene === 'exam' && G.exam && !G.exam.done) return confirmBox('Прервать экзамен?', 'Результат не засчитается. Начать заново можно в любой момент.', 'Прервать', function () { go('house'); });
    if (G.scene === 'room' && G.room && G.room.f.exam) return confirmBox('Прервать экзамен?', 'Результат не засчитается. Начать заново можно кнопкой «🎓 Экзамен» в домике.', 'Прервать', function () { G.exam = null; go('house'); });
    if (G.scene === 'room' && G.room && G.room.mon && !G.room.mon.dead) return confirmBox('Выйти из комнаты?', 'Ответы уже сохранены. Комнату можно пройти ещё раз.', 'Выйти', goFloorBack);
    if (to === 'floor' && G.room && (G.room.f.arena || G.room.f.exam)) go('path'); else if (to === 'floor' && G.room && (G.room.f.rep || caveOn(G.room.f))) go('path'); else if (to === 'floor') goFloorBack(); else if (to) go(to);
  }
  $('hudBack').onclick = goBack;
  function openMenu() {
    var inRoom = G.scene === 'room' && G.room, mapOk = D.subj && G.scene !== 'path', items = [];
    items.push(['play', '▶', 'Продолжить', 'Esc', closeModal]);
    if (inRoom && caveOn(G.room.f)) items.push(['cave', '🗺', 'Карта пещеры', 'перейти в другую комнату, возродить монстров', function () { closeModal(); openCaveMap(); }]);
    if (inRoom) items.push(['room', '↩', 'Выйти из комнаты', 'к комнатам темы', function () { closeModal(); goBack(); }]);
    if (mapOk) items.push(['map', '📚', 'Библиотека', subjTitle() + ': полки тем, ошибки, «Всё подряд»', function () { closeModal(); go('path'); }]);
    if (G.scene !== 'house') items.push(['house', '🏠', 'Домик', 'предметы, экзамен, задания дня', function () { closeModal(); go('house'); }]);
    items.push(['bag', '🎒', 'Рюкзак', 'предметы и оружие', function () { closeModal(); openBag(); }]);
    items.push(['set', '⚙', 'Настройки', 'перевод, звук, крупный вопрос', function () { closeModal(); openSettings(); }]);
    var h = '<header class="md-top"><b>Меню</b><span class="grow"></span><button class="btn ghost" data-close aria-label="Закрыть">✕</button></header><div class="md-body"><div class="menu-list">' +
      items.map(function (it, i) { return '<button class="menu-it' + (i === 0 ? ' first' : '') + '" data-mi="' + i + '"><span class="mi-ic">' + it[1] + '</span><b>' + esc(it[2]) + '</b><span class="mi-sub">' + esc(it[3]) + '</span></button>'; }).join('') +
      '</div></div>';
    modal(h, function (el) {
      el.querySelector('.md-wrap').classList.add('menu-md');
      el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; });
      el.querySelectorAll('[data-mi]').forEach(function (b) { b.onclick = function () { items[+b.getAttribute('data-mi')][4](); }; });

      G.menuOpen = true;
    });
  }
  $('hudMenu').onclick = openMenu;
  function btn(label, cls, key, fn) { return { label: label, cls: cls, key: key, fn: fn }; }
  function setPanel(html, buttons) {
    autoStop();
    panel.innerHTML = html + (buttons && buttons.length ? '<div class="row" style="margin-top:12px">' + buttons.map(function (b, i) { return '<button class="btn ' + (b.cls || '') + '" data-b="' + i + '">' + esc(b.label) + (b.key ? '<kbd>' + b.key + '</kbd>' : '') + '</button>'; }).join('') + '</div>' : '');
    G.buttons = buttons || [];
    panel.querySelectorAll('[data-b]').forEach(function (el) { el.onclick = function () { G.buttons[+el.getAttribute('data-b')].fn(); }; });
  }
  function walkTo(x, cb) { G.hero.target = x; G.hero.onArrive = cb; }

  /* ---------- ДОМИК ---------- */
  /* предметы на главной: открытые и «скоро» */
  var SOON = [];
  function subjList() { return ['arch', 'phil', 'ict', 'cpp'].filter(function (id) { return D.SUBJ[id]; }).map(function (id) { return D.SUBJ[id]; }); }
  function subjCards() {
    return '<div class="subj-list">' + subjList().map(function (sj) {
      var p = D.progress(D.subjIds(sj));
      return '<button class="subj" data-subj="' + sj.id + '"><b>' + esc(sj.title) + '</b><div class="bar"><i style="width:' + p + '%"></i></div><span>решено хотя бы раз: <b>' + p + '%</b></span></button>';
    }).join('') + SOON.map(function (x) { return '<div class="subj soon"><b>' + esc(x[0]) + '</b><span>' + x[1] + '</span></div>'; }).join('') + '</div>';
  }
  function wireSubj(root) { (root || panel).querySelectorAll('[data-subj]').forEach(function (b) { b.onclick = function () { go('subject', b.getAttribute('data-subj')); }; }); }
  /* ДОМИК: всё нажимается прямо на картинке — дверь (в подземелье) и Мудрец (лавка) */
  var SAGE_X = 150;
  /* «▶ Продолжить»: сразу туда, где остановился (предмет · тема · комната) */
  function contBtn() {
    var at = S.at, sj = at && D.SUBJ[at.s || 'cpp'], f = sj && sj.floors.filter(function (x) { return x.n === at.f; })[0];
    if (!f) return null;
    var k = Math.max(0, at.k | 0), where2 = f.drill ? 'тренировка' : f.rooms[k] && f.rooms[k].boss ? 'босс' : 'комната ' + (k + 1);
    return btn('▶ Продолжить: ' + (sj.short || sj.title) + ' · ' + fname(f) + ' · ' + where2, 'primary', 'Enter', function () {
      S.seenIntro = true; D.useSubject(sj.id);
      if (f.drill || !f.rooms[k]) go('floor', f.n); else go('room', { f: f.n, k: k });
    });
  }
  function toDungeon() { S.seenIntro = true; S.mode = null; D.persist(); walkTo(30, function () { go('hall'); }); }
  function enterHouse() {
    show(true); where('Домик героя'); G.hero.x = 240; G.hero.dir = 1;
    var intro = !S.seenIntro;
    labels([{ text: 'Мудрец · лавка', x: SAGE_X, y: 136, color: '#CECBF6' }, { text: '🎣 к озеру →', x: 450, y: 84, color: '#9FE1CB' }]);
    setPanel(
      (intro ? '<div class="qtext">Добро пожаловать в Подземелье знаний!</div>' +
        '<p class="msg">Игра для подготовки к РК и экзамену. В комнатах монстры задают вопросы: верно — монстр теряет сердечко, ошибся — бьёт тебя (−1 ♥) и спросит этот вопрос ещё раз. IQ — награда за ответы, на него Мудрец продаёт предметы.</p>'
        : '<div class="qtext">Домик</div><p class="hint">Выйди на улицу — там холл с дверями предметов. У каждого предмета своя библиотека.</p>') +
        '',
      [btn('🚪 Выйти на улицу', 'primary', 'Enter', toDungeon), btn('🎣 Рыбалка', 'ghost', null, toLake), btn('🎒 Рюкзак', 'ghost', null, openBag)]);   /* «Продолжить» убран — выходим через дверь */
    clearTimeout(G.idleT); G.idleT = setTimeout(doorHint, 120000);   /* стоишь дома 2 минуты — подсказка про дверь */
    if (S.maxHp > 5) { S.maxHp = 5; S.hp = Math.min(S.hp, 5); }   /* уровней больше нет — 5 сердечек у всех */
    if (S.hp < S.maxHp) { S.hp = S.maxHp; D.persist(); }
    if (!G.intruder) setTimeout(function () { if (G.scene === 'house') maybeIntruder(); }, 1500);
  }
  /* ---------- НЕЗВАНЫЙ ГОСТЬ: изредка из подземелья в домик заходит монстр с 1 ♥ и задаёт один вопрос ----------
     Вопрос — из любого предмета, чаще из тем, которые ты уже начинал. Верно — монстр падает, награда.
     Неверно — он смеётся и убегает обратно (сердечки не тратятся). */
  var INTR_EVERY = 30 * 60000, INTR_CHANCE = 0.2;
  function maybeIntruder() {
    if (G.intruder || Date.now() - (S.intrAt || 0) < INTR_EVERY || Math.random() > INTR_CHANCE) return;
    var floors = [];
    Object.keys(D.SUBJ).forEach(function (s) { D.SUBJ[s].floors.forEach(function (f) { floors.push({ s: s, f: f, touched: f.pool.some(function (q) { return D.seen(q.id); }) }); }); });
    var touched = floors.filter(function (x) { return x.touched; }), from = touched.length && Math.random() < 0.8 ? touched : floors;
    var pickF = from[Math.floor(Math.random() * from.length)], choice = pickF.f.pool.filter(function (q) { return q.type === 'choice' && q.opts.length > 1; });
    if (!choice.length) return;
    var q = choice[Math.floor(Math.random() * choice.length)], ros = ROSTER[0].concat(ROSTER[1]);
    S.intrAt = Date.now(); D.persist();
    G.intruder = { type: 'mon', key: ros[Math.floor(Math.random() * ros.length)], x: 20, target: 200, state: 'idle', st: now(), hp: 1, max: 1, items: [{ t: 'q', id: q.id }], q: q, s: pickF.s, f: pickF.f, dir: -1 };
    sfx('guard');
  }
  function intruderArrived() {
    var I = G.intruder; if (!I || G.scene !== 'house') return;
    var order = I.q.opts.map(function (_, i) { return i; }).sort(function () { return Math.random() - 0.5; });
    bubbleAt('<small class="b-twin">Я из подземелья «' + esc(D.SUBJ[I.s].title) + '»! Ответь — или пожалеешь!</small>' + D.md(I.q.q), I, 'q', true);
    setPanel('<div class="row"><span class="tag red">Незваный гость · ' + esc(A.MON[I.key].name) + '</span><span class="tag">' + esc(D.SUBJ[I.s].title) + ' · ' + esc(fname(I.f)) + '</span></div>' +
      '<div class="opts">' + order.map(function (oi, n) { return '<button class="opt" data-io="' + oi + '"><span class="n">' + (n + 1) + '</span><span>' + D.md(I.q.opts[oi].t) + '</span></button>'; }).join('') + '</div>');
    panel.querySelectorAll('[data-io]').forEach(function (b) { b.onclick = function () { intruderAnswer(+b.getAttribute('data-io')); }; });
  }
  function intruderAnswer(oi) {
    var I = G.intruder; if (!I || I.done) return; I.done = true;
    var ok = !!I.q.opts[oi].right; D.record(I.q.id, ok);
    panel.querySelectorAll('[data-io]').forEach(function (b) { var k = +b.getAttribute('data-io'); b.disabled = true; if (I.q.opts[k].right) b.classList.add('right'); else if (k === oi) b.classList.add('wrong'); });
    var msg;
    if (ok) {
      var gain = 15, gift = Math.random() < 0.35 ? ['potion', 'fifty', 'bulb', 'shield'][Math.floor(Math.random() * 4)] : null;
      S.iq += gain; if (gift) X.add(gift);
      G.hero.attackAt = now(); setTimeout(function () { setMon(I, 'death'); I.dead = true; sfx('kill'); floater('+' + gain + ' IQ', I.x, 120, '#CECBF6'); }, 230);
      bubbleAt('<b>' + esc(line(SAY_DIE, RUDE_DIE)) + '</b>', I, 'say die');
      msg = 'Верно! Гость повержен: +' + gain + ' IQ' + (gift ? ' и ' + X.ITEMS[gift].name : '') + '.';
    } else {
      setMon(I, 'attack'); bubbleAt('<b>' + esc(line(['Ха! Не знаешь!', 'Учи лучше!', 'Хе-хе, мимо!'], RUDE_BAD)) + '</b>', I, 'say bad');
      setTimeout(function () { if (G.intruder === I) { I.target = 8; I.dir = 1; } }, 1200);
      msg = 'Неверно — гость хихикает и убегает в подземелье. Этот вопрос попал в повторение.';
    }
    D.persist(); hud();
    panel.insertAdjacentHTML('beforeend', '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + esc(msg) + '</div>');
    setTimeout(function () { if (G.intruder === I) { G.intruder = null; hideBubble(); if (G.scene === 'house') enterHouse(); } }, 6400);
  }
  /* подсказка про дверь: показывается, только если стоишь в домике 2 минуты и никуда не идёшь */
  function doorHint() {
    if (G.scene !== 'house' || G.modal) return;
    labels([{ text: 'Мудрец · лавка', x: SAGE_X, y: 136, color: '#CECBF6' }, { text: '🎣 к озеру →', x: 450, y: 84, color: '#9FE1CB' }]);
    var el = document.createElement('div'); el.className = 'door-hint'; el.innerHTML = '<span class="dh-arrow">⬅</span> Нажми на дверь — спустишься в подземелье';
    el.style.left = (54 / A.W * 100) + '%'; el.style.top = (150 / A.H * 100) + '%'; $('floaters').appendChild(el);
  }
  /* что можно нажать на сцене (в координатах холста 480×270) */
  function hotspots() {
    if (G.scene === 'house') return [{ x0: 4, x1: 52, y0: 126, y1: 216, fn: toDungeon }, { x0: SAGE_X - 22, x1: SAGE_X + 22, y0: 150, y1: 216, fn: openShop }, { x0: 424, x1: 476, y0: 86, y1: 132, fn: toLake }];
    if (G.scene === 'hall') return [{ x0: HS.x - 34, x1: HS.x + 34, y0: HS.y - 6, y1: HS.y + 30, fn: function () { walkTo(HS.x, function () { go('house'); }); } }].concat(DOORS.filter(function (d) { return D.SUBJ[d[0]]; }).map(function (d) {
      var w = d[0] === 'cpp' ? 48 : 39; return { x0: d[1] - w, x1: d[1] + w, y0: A.FLOOR_Y - w * 2 - 8, y1: A.FLOOR_Y + 4, fn: function () { enterDoor(d); } };
    }));
    if (G.scene === 'path') return libSpots();
    if (G.scene === 'event') return evSpots();
    if (G.scene === 'lake') return [{ x0: 8, x1: 62, y0: A.FLOOR_Y - 70, y1: A.FLOOR_Y + 10, fn: function () { G.ev = null; go('house'); } }];
    return [];
  }
  function sceneXY(e) { var r = $('scene').getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * A.W, y: (e.clientY - r.top) / r.height * A.H }; }
  function hotAt(e) { var p = sceneXY(e); return hotspots().filter(function (h) { return p.x >= h.x0 && p.x <= h.x1 && p.y >= h.y0 && p.y <= h.y1; })[0]; }
  $('scene').addEventListener('click', function (e) { if (G.modal || BK || G.hero.target != null) return; var h = hotAt(e); if (h) h.fn(); });
  $('scene').addEventListener('mousemove', function (e) { var h = hotAt(e); $('scene').style.cursor = h ? 'pointer' : ''; if (G.lib) { G.lib.hover = G.scene === 'path' && h && h.hv ? h.hv : null; libTip(G.scene === 'path' && h ? h.tip : null); } if (G.ev) G.ev.hover = h && h.hvBox != null ? h.hvBox : null; });
  $('scene').addEventListener('mouseleave', function () { if (G.lib) G.lib.hover = null; libTip(null); });
  /* подсказка над полкой под курсором: какая тема, сколько собрано */
  function libTip(tp) {
    var el = $('libTip'); if (!tp) { if (el) el.hidden = true; return; }
    if (!el) { el = document.createElement('div'); el.id = 'libTip'; $('floaters').appendChild(el); }
    el.hidden = false; el.innerHTML = '<b>' + esc(tp.text) + '</b><span>' + esc(tp.sub) + '</span>';
    el.style.left = Math.max(12, Math.min(88, tp.x / A.W * 100)) + '%'; el.style.top = (tp.y / A.H * 100) + '%';
  }
  /* ---------- ПРЕДМЕТ: темы силлабуса 1–15 с процентами ---------- */
  function enterSubject(id) {
    D.useSubject(id); show(false); where(subjTitle());
    var sj = D.subj, all = D.subjIds(), p = D.progress(all);
    var topics = sj.topics || sj.floors.map(function (f) { return { n: f.n, title: f.title, file: 1 }; });
    var h = '<div class="path-head"><h1>' + esc(sj.title) + '</h1><span class="tag teal">решено ' + p + '%</span></div>' +
      '<p class="hallnote">Процент темы — сколько её вопросов ты хотя бы раз решил верно (без подсказки). Серые темы ещё без вопросов — они появятся после лекций и лабораторных.</p><div class="topics">';
    topics.forEach(function (t) {
      var f = sj.floors.filter(function (x) { return x.n === t.n; })[0];
      if (!f) { h += '<div class="topic soon"><span class="tn">' + (t.lab ? 'Л' : t.n) + '</span><span class="tt"><b>' + esc(t.title) + '</b><span>скоро</span></span></div>'; return; }
      var tp = D.progress(f.pool.map(function (q) { return q.id; }));
      h += '<button class="topic" data-t="' + f.n + '"><span class="tn">' + (t.lab ? 'Л' : t.n) + '</span><span class="tt"><b>' + esc(t.title) + '</b><div class="bar"><i style="width:' + tp + '%"></i></div><span>' + tp + '% · вопросов: ' + f.pool.length + '</span></span></button>';
    });
    h += '</div><div class="row" style="margin:14px 0"><button class="btn primary" data-go>⚔ В подземелье: ' + esc(sj.short || sj.title) + '</button></div>';
    screenEl.innerHTML = h;
    screenEl.querySelectorAll('[data-t]').forEach(function (b) { b.onclick = function () { go('floor', +b.getAttribute('data-t')); }; });
    screenEl.querySelectorAll('[data-home]').forEach(function (b) { b.onclick = function () { go('house'); }; });
    screenEl.querySelector('[data-go]').onclick = function () { go('path'); };
  }
  /* ---------- РЕЖИМЫ: РК1 / РК2 / все темы; вход сразу в комнату ---------- */
  function rkOf(f) { return f.syll ? f.rk : f.n <= 6 ? 1 : f.n <= 12 ? 2 : 3; }
  function modeRk() { return S.mode && S.mode.s === D.subjId ? S.mode.rk : 0; }
  function modeFloors() { var rk = modeRk(); return D.floors.filter(function (f) { return !rk || rkOf(f) === rk; }); }
  function rangeText(fl) { if (!fl.length) return 'тем пока нет'; var a = fl[0].n, b = fl[fl.length - 1].n, q = fl.reduce(function (s, f) { return s + f.pool.length; }, 0); return (a === b ? 'тема ' + a : 'темы ' + a + '–' + b) + ' · вопросов: ' + q; }
  function openEntry(pre) {
    var subs = subjList(), cur = D.subjId, MODES = [['exam', 'Экзамен']];
    var h = '<header class="md-top"><b>🎓 Экзамен</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body">' +
      '<h4>Предмет</h4><div class="seg">' + subs.map(function (sj) { return '<label><input type="radio" name="eS" value="' + sj.id + '"' + (sj.id === cur ? ' checked' : '') + '><span>' + esc(sj.title) + '</span></label>'; }).join('') + '</div>' +
      '<div class="seg" hidden>' + MODES.map(function (m) { return '<label><input type="radio" name="eM" value="' + m[0] + '"' + (m[0] === (pre || 'all') ? ' checked' : '') + '><span>' + m[1] + '</span></label>'; }).join('') + '</div>' +
      '<p class="msg" id="eInfo"></p><div class="row"><button class="btn primary" data-start>Начать экзамен<kbd>Enter</kbd></button><button class="btn ghost" data-close>Назад</button></div></div>';
    modal(h, function (el) {
      var val = function (n) { var r = el.querySelector('input[name="' + n + '"]:checked'); return r ? r.value : ''; };
      var info = function () {
        var sj = D.SUBJ[val('eS')], m = val('eM'), fl = sj.floors.filter(function (f) { return m === 'all' || m === 'exam' || rkOf(f) === +m; });
        $('eInfo').innerHTML = m === 'exam' ? '<b>' + EXAM_N + ' случайных вопросов</b> из всех тем предмета, таймер <b>' + EXAM_MIN + ' минут</b>. Монстров и стража нет, пояснения — только после финиша.'
          : (m === 'all' ? 'Все темы предмета: ' : 'Только темы ' + (m === '1' ? 'РК1' : 'РК2') + ' по силлабусу: ') + esc(rangeText(fl)) + '. После «Начать» — сразу в следующую непройденную комнату.';
      };
      el.querySelectorAll('input').forEach(function (i) { i.onchange = info; }); info();
      var start = function () {
        var s = val('eS'), m = val('eM'); closeModal(); D.useSubject(s); S.seenIntro = true;
        if (m === 'exam') return startExamHall();
        S.mode = { s: s, rk: m === 'all' ? 0 : +m }; D.persist(); startRun();
      };
      el.querySelector('[data-start]').onclick = start; G.modalEnter = start;
    });
  }
  function startRun() {
    var fl = modeFloors(); if (!fl.length) return go('path');
    for (var i = 0; i < fl.length; i++) { var f = fl[i], k = f.rooms.findIndex(function (r) { return !r.boss && (!roomInfo(f, r.k).done || !D.stats(rq(r)).clean); }); if (k >= 0) return go('room', { f: f.n, k: k }); }
    go('path');
  }

  /* ---------- ЭКЗАМЕН: 40 случайных вопросов предмета, 50 минут ---------- */
  var EXAM_N = 40, EXAM_MIN = 50;
  /* ---------- ЭКЗАМЕНАЦИОННЫЙ ЗАЛ: сверхбосс задаёт 40 вопросов, 50 минут ----------
     После ответа сразу видно ✓/✗ и правильный вариант. Сердечки не тратятся, стража нет, подсказок нет.
     В конце — тот же разбор, что у экзамена (процент, оценка, ошибки с пояснениями). */
  function startExamHall() {
    var all = [], seenQ = {};
    (D.subj.drill ? D.floors.slice(-1) : D.floors).forEach(function (f) { f.pool.forEach(function (q) { if (seenQ[q.id]) return; seenQ[q.id] = 1; all.push({ q: q, f: f }); }); });
    for (var i = all.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = all[i]; all[i] = all[j]; all[j] = t; }
    var qs = all.slice(0, EXAM_N), byId = {};
    qs.forEach(function (x) { byId[x.q.id] = x.q; });
    G.exam = { s: D.subjId, qs: qs, i: 0, ans: [], end: Date.now() + EXAM_MIN * 60000, done: false, hall: true };
    G.exf = { n: 'exam', exam: true, id: D.subjId + '-exam', label: 'Экзамен', title: 'Экзамен · ' + subjTitle(), texts: D.floors.reduce(function (a, f) { return a.concat(f.texts || []); }, []), pool: qs.map(function (x) { return x.q; }), byId: byId, tasks: [], taskById: {},
      rooms: [{ k: 0, sec: null, secs: [], boss: true, tasks: [], qs: qs.map(function (x) { return x.q.id; }) }], final: false, subj: D.subjId, syll: !!D.subj.syll };
    go('room', { f: 'exam', k: 0, again: 1 });
    if (G.exTimer) clearInterval(G.exTimer);
    G.exTimer = setInterval(function () {
      var E = G.exam; if (!E || E.done || !E.hall) return;
      var left = E.end - Date.now(); where('🎓 Экзамен · осталось ' + mmss(left) + ' · вопрос ' + Math.min(E.qs.length, E.ans.length + 1) + ' из ' + E.qs.length);
      $('hudWhere').classList.toggle('low', left < 5 * 60000);
      if (left <= 0) finishExamHall(true);
    }, 1000);
  }
  function examAnswer(q, ok, picked) {
    var E = G.exam; if (!E || E.done || !E.hall) return;
    var x = E.qs.filter(function (y) { return y.q.id === q.id; })[0];
    E.ans.push({ q: q, f: x ? x.f : null, ok: ok, ggl: ok && !!(G.room && G.room.ggl), typed: q.type === 'keyboard' ? picked : null, sel: Array.isArray(picked) ? picked : typeof picked === 'number' ? [picked] : [] }); E.i++;
  }
  function finishExamHall(timeout) {
    var E = G.exam; if (!E || E.done) return;
    $('hudWhere').classList.remove('low');
    finishExam(timeout); go('exam');
  }
  function mmss(ms) { ms = Math.max(0, ms); var s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2); }
  /* экран «exam» теперь только показывает разбор после Экзаменационного зала */
  function enterExam() {
    show(false); where("Экзамен · " + subjTitle());
    if (!G.exam || G.exam.s !== D.subjId || !G.exam.done) return go("house");
    examResult();
  }
  function finishExam(timeout) {
    var E = G.exam; if (!E || E.done) return; E.done = true; E.timeout = timeout;
    if (G.exTimer) { clearInterval(G.exTimer); G.exTimer = null; }
    var right = E.ans.filter(function (a) { return a.ok && !a.ggl; }).length, pct = Math.round(right / E.qs.length * 100);
    E.right = right; E.pct = pct;
    S.exams = S.exams || {}; var prev = S.exams[E.s] || {}; S.exams[E.s] = { pct: pct, at: Date.now(), best: Math.max(pct, prev.best || 0) };
    S.iq += right; D.touchStreak(); D.persist(); hud(); sfx(pct >= 50 ? 'win' : 'ok');
    examResult();
  }
  function ansText(a) { if (a.q.type === 'keyboard') return a.typed ? '<code>' + esc(a.typed) + '</code>' : '—'; return a.sel.length ? a.sel.map(function (oi) { return D.md(a.q.opts[oi].t); }).join(' · ') : '—'; }
  function examResult(review) {
    var E = G.exam, wrong = E.ans.filter(function (a) { return !a.ok; }), skipped = E.qs.length - E.ans.length, gg = E.ans.filter(function (a) { return a.ok && a.ggl; }).length;
    var grade = E.pct >= 90 ? 'отлично' : E.pct >= 75 ? 'хорошо' : E.pct >= 50 ? 'удовлетворительно' : 'пока не сдано';
    var h = '<div class="path-head"><h1>Экзамен завершён</h1><span class="tag ' + (E.pct >= 50 ? 'teal' : 'red') + '">' + E.pct + '% · ' + grade + '</span></div>' +
      '<div class="sum-cards"><div><b>' + E.right + '</b><span>верно</span></div><div><b>' + wrong.length + '</b><span>ошибок</span></div><div><b>' + skipped + '</b><span>без ответа</span></div>' + (gg ? '<div><b>' + gg + '</b><span>верно с Гуглом (не в балле)</span></div>' : '') + '<div class="iq"><b>+' + E.right + '</b><span>IQ</span></div></div>' +
      (E.timeout ? '<p class="wave-msg">Время вышло — экзамен завершён автоматически.</p>' : '') +
      '<p class="hallnote">Лучший результат по предмету «' + esc(subjTitle()) + '»: ' + ((S.exams[E.s] || {}).best || E.pct) + '%. Ошибки попали в повторение — монстры спросят их снова.</p>';
    if (wrong.length) {
      h += '<h3>Ошибки (' + wrong.length + ')</h3><div class="ex-list">' + wrong.map(function (a, i) {
        return '<div class="ex-item"><div class="ex-q"><span class="tag">' + esc(fname(a.f)) + '</span> ' + D.md(a.q.q) + '</div><p><b class="bad">Твой ответ:</b> ' + ansText(a) + '</p><p><b>Правильно:</b> ' + rightText(a.q) + '</p>' +
          (review ? (a.q.ex ? '<div class="ex-text">' + exHtml(a.q.ex) + '</div>' : '<p class="hint">Пояснение скоро.</p>') + '<button class="btn ghost" data-gg="' + i + '">🔎 Google</button>' : '') + '</div>';
      }).join('') + '</div>';
    } else h += '<p class="wave-msg ok">Ни одной ошибки!</p>';
    h += '<div class="row" style="margin:14px 0">' + (wrong.length && !review ? '<button class="btn primary" data-rev>📖 Разобрать ошибки</button>' : '') + '<button class="btn ' + (wrong.length && !review ? 'ghost' : 'primary') + '" data-again>Новый экзамен</button><button class="btn ghost" data-home>⌂ Домой</button></div>';
    screenEl.innerHTML = h; window.scrollTo(0, 0);
    G.buttons = wrong.length && !review ? [btn('Разобрать', 'primary', 'Enter', function () { examResult(true); })] : [];
    screenEl.querySelectorAll('[data-home]').forEach(function (b) { b.onclick = function () { go('house'); }; });
    var rv = screenEl.querySelector('[data-rev]'); if (rv) rv.onclick = function () { examResult(true); };
    screenEl.querySelector('[data-again]').onclick = startExamHall;
    screenEl.querySelectorAll('[data-gg]').forEach(function (b) { b.onclick = function () { var a = wrong[+b.getAttribute('data-gg')]; openGoogle(a.q, a.f); }; });
  }

  /* ---------- ХОЛЛ: три двери — Архитектура, C++, Философия ---------- */
  var DOORS = [['arch', 64, 'Архитектура', '#AFA9EC', 'Архитектура ЭВМ'], ['cpp', 184, 'C++', '#9FE1CB', 'C++'], ['phil', 304, 'Философия', '#FAC775', 'Философия'], ['ict', 420, 'ИКТ', '#85B7EB', 'ИКТ']];
  function enterHall() {
    show(true); where('Холл подземелья'); G.hero.x = 240; A.hallGlow = D.subjId;
    var open = DOORS.filter(function (d) { return D.SUBJ[d[0]]; });
    labels(DOORS.map(function (d) { var sj = D.SUBJ[d[0]]; return { text: d[2] + ' · ' + (sj ? D.progress(D.subjIds(sj)) + '%' : 'скоро'), x: d[1], y: d[0] === 'cpp' ? 92 : 112, color: d[3] }; }));
    /* двери нажимаются прямо на картинке; Enter — дверь последнего предмета */
    setPanel('<div class="qtext">Холл</div><p class="hint">Нажми на <b>дверь</b> предмета — герой войдёт в его подземелье. Процент — сколько вопросов ты хотя бы раз решил верно.</p>');
    var last = DOORS.filter(function (d) { return d[0] === D.subjId && D.SUBJ[d[0]]; })[0] || open[0];
    G.buttons = last ? [btn('Войти', 'primary', 'Enter', function () { enterDoor(last); })] : [];
    panel.insertAdjacentHTML('beforeend', '<div class="row" style="margin-top:8px"><button class="btn ghost sm" data-home>🏠 Домой — табличка над лестницей</button></div>');
    panel.querySelector('[data-home]').onclick = function () { walkTo(HS.x, function () { go('house'); }); };
  }
  function enterDoor(d) { D.useSubject(d[0]); A.hallGlow = d[0]; walkTo(d[1], function () { go('path'); }); }
  /* выбор режима у двери предмета: тропа знаний, всё подряд (у ИКТ — хаос по уровням) и как на экзамене */
  function openModes(sid) {
    var sj = D.SUBJ[sid]; D.useSubject(sid);
    var h = '<header class="md-top"><b>' + esc(sj.title) + '</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body"><div class="modes">' +
      '<button class="mode-card" data-mode="trail"><span class="mi">🧭</span><b>Тропа знаний</b><span>Темы по порядку. Каждая тема — пещера вниз: комнаты с монстрами, в самом низу босс. Для того, чтобы учить тему за темой.</span></button>' +
      (sj.drill
        ? '<button class="mode-card" data-mode="chaos"><span class="mi">🌀</span><b>Хаос-забег</b><span>Случайные вопросы уровня. Выученное почти не попадается, ошибки — чаще.</span></button>'
        : '<button class="mode-card" data-mode="all"><span class="mi">🌀</span><b>Всё подряд</b><span>Случайные вопросы из всех тем сразу, по 10. Выученное почти не попадается, ошибки — чаще. Иногда приходит босс.</span></button>') +
      '<button class="mode-card" data-mode="exam"><span class="mi">🎓</span><b>Как на экзамене</b><span>' + EXAM_N + ' случайных вопросов из всех тем, ' + EXAM_MIN + ' минут. Без подсказок и сердечек; в конце — оценка и разбор ошибок с пояснениями.</span></button>' +
      '</div></div>';
    modal(h, function (el) {
      el.querySelector('.md-wrap') && el.querySelector('.md-wrap').classList.add('menu-md');
      el.querySelector('[data-mode="trail"]').onclick = function () { closeModal(); go('path'); };
      var ch = el.querySelector('[data-mode="chaos"]'); if (ch) ch.onclick = function () { closeModal(); openArena(sid); };
      var al = el.querySelector('[data-mode="all"]'); if (al) al.onclick = function () { closeModal(); S.arenaLast = { s: sid, c: 'all' }; D.persist(); buildArena(sid, 'all', 0); };
      el.querySelector('[data-mode="exam"]').onclick = function () { closeModal(); D.useSubject(sid); startExamHall(); };
      G.modalEnter = function () { closeModal(); go('path'); };
    });
  }

  /* ---------- БИБЛИОТЕКА ПРЕДМЕТА (ноябрь 2026) ----------
     Вход в подземелье предмета. Каждая тема — полка: книг на ней столько, сколько вопросов темы ты решил
     верно без подсказки (где угодно: тема, «Всё подряд», экзамен…). Ошибся или «Не знаю» — книга улетает
     на полку ошибок в углу и возвращается только по «✓ Знаю». Давно не видел выученный вопрос — книга пыльная.
     Внизу всегда большая кнопка «▶ Всё подряд» — сразу в забег по всем темам. */
  var PER_ROW = A.LIB.PER_ROW;
  function libFloors() { var fl = D.floors.filter(function (f) { return poolIds(f).length; }); return D.subj && D.subj.drill ? fl.slice(-1) : fl; }   /* ИКТ — одна полка «Все вопросы» */
  function shelfStat(f) {
    var ids = poolIds(f), books = ids.filter(D.onShelf).length, err = ids.filter(D.isErr).length, dust = ids.filter(D.dusty).length;
    return { ids: ids, total: ids.length, books: books, err: err, dust: dust, pct: ids.length ? Math.round(books / ids.length * 100) : 0 };
  }
  /* сколько книжных «мест» на полке занято (на полке 9 мест; хоть одна книга — видна) */
  function slotsOf(n, total) { return !n ? 0 : Math.max(1, Math.round(n / Math.max(1, total) * PER_ROW)); }
  function shelfLabel(f) { return f.drill ? 'Все вопросы' : f.practice ? 'Практика' : f.lab ? 'Лабы' : 'Тема ' + f.n; }
  /* раскладка комнаты: шкаф ошибок в углу, шкафы тем по 4 полки, по центру свободной стены */
  function libLayout(anim) {
    var sid = D.subjId, fl = libFloors(), LB = A.LIB, nCase = Math.max(1, Math.ceil(fl.length / LB.ROWS));
    var x0 = LB.ERR_X + LB.ERR_W + 8, x1 = 432, gap = Math.max(4, (x1 - x0 - nCase * LB.CASE_W) / (nCase + 1));
    S.libSeen = S.libSeen || {};
    var cases = [];
    for (var ci = 0; ci < nCase; ci++) {
      var cs = { x: Math.round(x0 + gap + ci * (LB.CASE_W + gap)), w: LB.CASE_W, rows: [] };
      for (var r = 0; r < LB.ROWS; r++) {
        var f = fl[ci * LB.ROWS + r];
        if (!f) { cs.rows.push({ fill: 0 }); continue; }
        var st = shelfStat(f), fill = slotsOf(st.books, st.total), key = 'v2:' + sid + ':' + f.n, prev = S.libSeen[key];
        cs.rows.push({ n: f.drill ? 1 : f.practice ? 'П' : f.lab ? 'Л' : f.n, f: f, st: st, fill: fill, dust: Math.min(fill, slotsOf(st.dust, st.total)), gold: st.pct >= 100, newFrom: anim && prev != null && prev < fill ? prev : null });
        S.libSeen[key] = fill;
      }
      cases.push(cs);
    }
    var errs = D.errIds(D.subj), ek = 'v2:' + sid + ':err', eFill = Math.min(LB.ROWS * PER_ROW, errs.length), ePrev = S.libSeen[ek];
    S.libSeen[ek] = eFill;
    return { sid: sid, cases: cases, err: { x: LB.ERR_X, w: LB.ERR_W, fill: eFill, n: errs.length, clean: !errs.length, newFrom: anim && ePrev != null && ePrev < eFill ? ePrev : null }, hover: null, anim: { t0: now() } };
  }
  /* что можно нажать в библиотеке: каждая полка, шкаф ошибок, дверь в холл */
  function libSpots() {
    var L = G.lib; if (!L) return [];
    var out = petsLibSpots().concat([{ x0: L.err.x, x1: L.err.x + L.err.w, y0: A.LIB.CASE_TOP - 6, y1: A.FLOOR_Y, hv: { err: true }, tip: { text: '📕 Полка ошибок', sub: L.err.n ? L.err.n + ' — нажми, чтобы исправить' : 'пусто — ошибок нет', x: L.err.x + L.err.w / 2 + 30, y: A.LIB.CASE_TOP + 40 }, fn: function () { libWalk(L.err.x + L.err.w / 2, openErrShelf); } }]);
    L.cases.forEach(function (cs) {
      cs.rows.forEach(function (row, r) {
        if (!row.f) return; var R = A.libRowRect(cs.x, cs.w, r);
        out.push({ x0: R.x, x1: R.x + R.w, y0: R.y, y1: R.y + R.h + 6, hv: { x: cs.x, w: cs.w, r: r }, tip: { text: shelfLabel(row.f) + ' · ' + row.f.title, sub: '📗 ' + row.st.books + ' из ' + row.st.total + ' · ' + row.st.pct + '%' + (row.st.err ? ' · 📕 ' + row.st.err : ''), x: cs.x + cs.w / 2, y: R.y - 2 }, fn: function () { libWalk(cs.x + cs.w / 2, function () { openShelf(row.f); }); } });
      });
    });
    if (window.PR && PR.has(D.subjId)) out.push({ x0: HATCH.x - 4, x1: HATCH.x + HATCH.w + 4, y0: HATCH.y - 8, y1: HATCH.y + HATCH.h + 4, hv: { hatch: true }, tip: { text: '🕯 Подвал · лабораторные', sub: 'компьютер и книги прогресса по темам лаб', x: HATCH.x + HATCH.w / 2, y: HATCH.y - 10 }, fn: function () { libWalk(HATCH.x + HATCH.w / 2, function () { PR.open(D.subjId); }); } });
    out.push({ x0: 390, x1: 420, y0: A.FLOOR_Y - 42, y1: A.FLOOR_Y, tip: { text: '📝 Мои записи', sub: 'вопрос, ответ и твои объяснения — по темам', x: 404, y: A.FLOOR_Y - 46 }, fn: function () { libWalk(384, openNotes); } });   /* кафедра со свечой */
    out.push({ x0: 436, x1: 476, y0: A.FLOOR_Y - 70, y1: A.FLOOR_Y, fn: function () { libWalk(458, function () { go('hall'); }); } });
    return out;
  }
  function libWalk(x, cb) { G.hero.target = Math.max(20, Math.min(462, x)); G.hero.onArrive = cb; }
  function enterLib() {
    if (!D.subj) D.useSubject(S.subj || 'cpp');
    var sj = D.subj, sid = D.subjId;
    show(true); where('📚 ' + A.libName(sid) + ' · ' + subjTitle());
    G.hero.x = 452;   /* входим через дверь справа */
    G.hero.dir = -1;
    G.lib = libLayout(true);
    var L = G.lib, all = D.subjIds(), tot = all.filter(D.onShelf).length, pAll = all.length ? Math.round(tot / all.length * 100) : 0;
    var caseLbl = L.cases.map(function (cs) {
      var ns = cs.rows.filter(function (r) { return r.f; }).map(function (r) { return r.n; });
      var nar = window.innerWidth < 600, pre = sj.drill ? '' : nar ? '' : ns.length > 1 ? 'Темы ' : 'Тема ';
      return { text: sj.drill ? (nar ? 'ИКТ' : 'Все вопросы ИКТ') : pre + ns[0] + (ns.length > 1 ? '–' + ns[ns.length - 1] : ''), x: cs.x + cs.w / 2, y: A.LIB.CASE_TOP - 8, color: '#FAC775' };
    });
    var nNotes = notesList(sid).length;
    labels([{ text: window.innerWidth < 600 ? '📕 ' + L.err.n : L.err.n ? '📕 Ошибки · ' + L.err.n : '📕 Ошибок нет', x: Math.max(L.err.x + L.err.w / 2, window.innerWidth < 600 ? 30 : 48), y: A.LIB.CASE_TOP - 22, color: L.err.n ? '#F09595' : '#9FE1CB' },
      { text: '📝 ' + (window.innerWidth < 600 ? nNotes : 'Мои записи · ' + nNotes), x: 404, y: A.FLOOR_Y - 46, color: '#CECBF6' }].concat(caseLbl).concat(window.PR && PR.has(sid) ? [{ text: window.innerWidth < 600 ? '🕯 Лабы' : '🕯 Подвал · лабы ⬇', x: HATCH.x + HATCH.w / 2, y: HATCH.y + HATCH.h + 12, color: '#9FE1CB' }] : []));
    S.tips = S.tips || {};
    var chips = '<div class="lib-chips">' + '<button class="lchip err' + (L.err.n ? '' : ' ok') + '" data-sh="err">📕 Ошибки <b>' + L.err.n + '</b></button>' + '<button class="lchip notes" data-notes>📝 Мои записи <b>' + nNotes + '</b></button>' +
      (false ? (function (p) { return '<button class="lchip labs' + (p.pct >= 100 ? ' gold' : '') + '" data-prac title="Лабораторные работы за компьютером: решено ' + p.done + ' из ' + p.total + '"><span>💻 Лабораторные</span><i style="--p:' + p.pct + '%"></i><b>' + (p.total ? p.done + '/' + p.total : '…') + '</b></button>'; })(PR.progress(sid)) : '') +
      libFloors().map(function (f) { var st = shelfStat(f); return '<button class="lchip' + (st.pct >= 100 ? ' gold' : '') + '" data-sh="' + f.n + '" title="' + esc(f.title) + '"><span>' + esc(shelfLabel(f)) + '</span><i style="--p:' + st.pct + '%"></i><b>' + st.pct + '%</b></button>'; }).join('') + '</div>';
    var tip = !S.tips.lib1 ? '<div class="tip lib-tip"><b>Как тут всё устроено</b><span>👇 Нажми <b>«▶ Всё подряд»</b> — и сразу начнёшь отвечать на вопросы по всем темам. Каждая полка в шкафу — тема: верный ответ ставит на неё книгу. Ошибки летят в красный шкаф в углу. Нажми на полку — герой подойдёт к ней.</span><button class="btn ghost" data-tipok="lib1">Понятно</button></div>' : '';
    var goAll = function () { S.tips.lib1 = 1; D.persist(); S.arenaLast = { s: sid, c: 'all' }; D.persist(); buildArena(sid, 'all', 0); };
    var goExam = function () { D.useSubject(sid); startExamHall(); };
    setPanel('<div class="lib-top"><div class="qtext">📚 ' + esc(A.libName(sid)) + '</div><span class="tag teal">книг на полках: ' + tot + ' из ' + all.length + ' · ' + pAll + '%</span></div>' + tip +
      '<div class="lib-dock"><button class="btn primary lib-all" data-all>▶ Всё подряд<small>вопросы из всех тем вперемешку</small></button>' +
      '<button class="btn ghost lib-ex" data-exam>🎓 Как на экзамене<small>' + EXAM_N + ' вопросов · ' + EXAM_MIN + ' мин</small></button></div>' +
      (sj.drill ? '' : '<div class="row ts-row"><button class="btn ghost sm" data-tsel>⚙ Темы во «Всё подряд»: <b>' + esc(topicSelText(sid)) + '</b></button>' +
        (false ? '<button class="btn ghost sm pr-door" data-prac>💻 Практика <small>' + esc(PR.label(sid)) + '</small></button>' : '') + '</div>') +
      jailHtml() + '<p class="hint">Полки — это темы: нажми на полку в шкафу (или ниже), чтобы пройти тему, открыть лекцию или повторить пыльные книги.</p>' + chips);
    wireJail();
    panel.querySelector('[data-all]').onclick = goAll;
    panel.querySelector('[data-exam]').onclick = goExam;
    var tsb = panel.querySelector('[data-tsel]'); if (tsb) tsb.onclick = function () { openTopicPick(sid, enterLib); };
    panel.querySelectorAll('[data-prac]').forEach(function (b) { b.onclick = function () { PR.open(sid); }; });
    panel.querySelector('[data-notes]').onclick = function () { openNotes(); };
    panel.querySelectorAll('[data-tipok]').forEach(function (b) { b.onclick = function () { S.tips[b.getAttribute('data-tipok')] = 1; D.persist(); b.parentNode.remove(); }; });
    panel.querySelectorAll('[data-sh]').forEach(function (b) { b.onclick = function () { var k = b.getAttribute('data-sh'); if (k === 'err') return openErrShelf(); openShelf(floorBy(+k)); }; });
    G.buttons = [btn('Всё подряд', 'primary', 'Enter', goAll)];
    D.persist();
    /* новичок 10 секунд ничего не нажимает — кнопка «Всё подряд» мягко мигает */
    clearTimeout(G.libT); G.libT = setTimeout(function () { var b = panel.querySelector('.lib-all'); if (G.scene === 'path' && b && !G.modal) b.classList.add('pulse'); }, 10000);
  }
  function openShelf(f) {
    var st = shelfStat(f), hasBook = f.texts && f.texts.length, label = f.drill ? f.title : f.practice ? 'Практика' : f.lab ? 'Лабораторные' : 'Тема ' + f.n;
    var h = '<header class="md-top"><b>📚 ' + esc(label) + '</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body">' +
      '<p class="msg"><b>' + esc(f.drill ? (f.sub || f.title) : f.title) + '</b></p>' +
      '<div class="sh-big"><div class="bar"><i style="width:' + st.pct + '%"></i></div><span>На полке <b>' + st.books + '</b> из ' + st.total + ' книг (' + st.pct + '%)' + (st.err ? ' · <b class="bad">на полке ошибок: ' + st.err + '</b>' : '') + (st.dust ? ' · <span class="dusty">пыльных: ' + st.dust + '</span>' : '') + '</span></div>' +
      '<p class="hint">Книга ложится на полку, когда ты верно отвечаешь на вопрос этой темы без подсказки — неважно где: здесь, во «Всё подряд» или на экзамене.</p>' +
      '<div class="modes">' +
      '<button class="mode-card" data-fill><span class="mi">⚔</span><b>' + (f.drill ? 'Всё подряд' : 'Добрать полку') + '</b><span>' + (f.drill ? 'Вопросы ИКТ вперемешку, по 10: новые и ошибки чаще.' : 'Пройти тему: комнаты с монстрами по порядку, внизу босс темы.') + '</span></button>' +
      (hasBook ? '<button class="mode-card" data-lec><span class="mi">📖</span><b>Лекция</b><span>Открыть книжку этой темы и почитать.</span></button>' : '') +
      (st.dust ? '<button class="mode-card" data-dust><span class="mi">🌫</span><b>Повторить пыльные (' + st.dust + ')</b><span>Вопросы, которые ты давно не видел (больше недели). Ответишь — пыль сдуется.</span></button>' : '') +
      '</div></div>';
    modal(h, function (el) {
      el.querySelector('.md-wrap').classList.add('menu-md');
      el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; });
      var fill = function () { closeModal(); if (f.drill) { S.arenaLast = { s: D.subjId, c: 'all' }; return buildArena(D.subjId, 'all', 0); } go('floor', f.n); };
      el.querySelector('[data-fill]').onclick = fill; G.modalEnter = fill;
      var lc = el.querySelector('[data-lec]'); if (lc) lc.onclick = function () { closeModal(); openBook({ f: f, start: 0, mark: [], cur: null }); };
      var ds = el.querySelector('[data-dust]'); if (ds) ds.onclick = function () { closeModal(); libRun(st.ids.filter(D.dusty).slice(0, 10), '🌫 Пыльные книги · ' + label, 'dust'); };
    });
  }
  function openErrShelf() {
    var errs = D.errIds(D.subj);
    if (!errs.length) { toast('Полка ошибок пустая — так держать! ✨', '#9FE1CB'); return; }
    libErrRun();
  }
  function libErrRun() { libRun(D.errIds(D.subj).slice(0, 10), '📕 Полка ошибок', 'errs'); }
  /* одна комната из готового списка вопросов (полка ошибок / пыльные) — как «Повторение», ответы идут в свои темы */
  function libRun(ids, title, kind) {
    if (!ids.length) return go('path');
    var pool = [], byId = {}, texts = [];
    D.floors.forEach(function (f) { f.pool.forEach(function (q) { if (!byId[q.id]) { byId[q.id] = q; pool.push(q); } }); texts = texts.concat(f.texts); });
    G.rep = { n: 'rep', rep: true, errs: kind === 'errs', dust: kind === 'dust', rk: 0, id: D.subjId + '-' + kind, label: title, title: title, texts: texts, pool: pool, byId: byId, tasks: [], taskById: {},
      rooms: [{ k: 0, sec: null, secs: [], boss: false, tasks: [], label: title, qs: ids.filter(function (id) { return byId[id]; }) }], final: false, subj: D.subjId, syll: !!D.subj.syll };
    go('room', { f: 'rep', k: 0, again: 1 });
  }

  /* =====================================================================
     ОСОБЫЕ КОМНАТЫ во «Всё подряд» (ноябрь 2026): мост, тёмная комната (+ зеркальный двойник), шкатулки.
     Умная рулетка: перед очередной десяткой иногда вместо монстров — особая комната.
     Только что была — шанс ниже (×0.33); давно не было — выше (до ×3.5). Всё равно случайность:
     может выпасть и подряд через пару десяток. Две особые комнаты подряд не бывает.
     Сердечки в особых комнатах не тратятся: цена ошибки — книга на полке ошибок (и упавшая доска, мокрая спичка…).
     Гугл, перевод и книжка есть везде. После каждого события игра ждёт кнопку.
     ===================================================================== */
  var EVS = [{ k: 'bridge', base: 0.047, name: '🌉 Мост через пропасть' }, { k: 'dark', base: 0.04, name: '🔦 Тёмная комната' }, { k: 'boxes', base: 0.034, name: '🔤 Комната со шкатулками' }, { k: 'court', base: 0.04, name: '⚖ Суд' }];
  var EV_NAMES = { escape: '⛏ Побег из тюрьмы' };
  /* ВРЕМЕННО (ноябрь 2026, по просьбе автора): особые комнаты чаще и уже с первой десятки, чтобы их увидеть.
     Вернуть как было — поставить EV_BOOST = 1 (тогда примерно каждая 5-я десятка и не в первой). */
  var EV_BOOST = 2.5;
  function evRoll() {
    S.evs = S.evs || {};
    if (S.evPrev) { S.evPrev = false; D.persist(); return null; }
    var ch = EVS.map(function (e) { var since = S.evs[e.k] == null ? 2 : S.evs[e.k], w = since === 0 ? 0.33 : Math.min(2.6, 1 + since * 0.25); return e.base * w * EV_BOOST; });
    var r = Math.random(), acc = 0, pick = null;
    for (var i = 0; i < EVS.length; i++) { acc += ch[i]; if (r < acc) { pick = EVS[i].k; break; } }
    EVS.forEach(function (e) { S.evs[e.k] = e.k === pick ? 0 : (S.evs[e.k] == null ? 2 : S.evs[e.k]) + 1; });
    if (pick) S.evPrev = true;
    D.persist(); return pick;
  }
  /* вопросы для комнаты: один верный вариант (так понятнее спички/доски), веса — как у «Всё подряд» */
  function evOk(q) { return q && q.type === 'choice' && q.opts.length >= 2 && q.opts.filter(function (o) { return o.right; }).length === 1; }
  function evPick(n, exclude) {
    var E = G.ev, ex = exclude || {}, pool = E.f.pool.filter(function (q) { return evOk(q) && !ex[q.id] && !E.used[q.id]; });
    if (pool.length < n) pool = E.f.pool.filter(evOk);
    var fake = { pool: pool }, ids = D.drillPick(fake, n), out = [];
    ids.forEach(function (id) { var q = E.f.byId[id]; if (q) { out.push(q); E.used[q.id] = 1; } });
    return out;
  }
  function floorOfQ(q) { return D.floors.filter(function (f) { return f.pool.indexOf(q) >= 0; })[0] || (G.ev && G.ev.f); }
  function startEvent(kind, sid, cid) {
    var f = G.arena;
    G.ev = { kind: kind, sid: sid, cid: cid, f: f, used: {}, right: 0, wrong: 0, iq: 0, t0: now() };
    go('event');
  }
  function evNext() { var E = G.ev; G.ev = null; buildArena(E.sid, E.cid, null, true); }
  function enterEvent() {
    var E = G.ev; if (!E) return go('path');
    show(true); E.hover = null;
    var nm = (EVS.filter(function (x) { return x.k === E.kind; })[0] || { name: EV_NAMES[E.kind] || '' }).name;
    where(nm + ' · ' + subjTitle());
    ({ bridge: bridgeStart, dark: darkStart, boxes: boxesStart, court: courtStart, escape: escapeStart }[E.kind])(E);
  }
  /* ---------- общий вопрос особой комнаты ----------
     o.title — подпись, o.match — варианты как спички (неверная «мокнет» и исчезает, ищешь дальше),
     o.done(ok, firstTry) — после ответа. Записываем в прогресс один раз: первая попытка. */
  function evAsk(q, o) {
    var E = G.ev, cur = E.cur = { q: q, assisted: false, tries: 0, done: false, wasErr: D.isErr(q.id) };
    var order = q.opts.map(function (_, i) { return i; }); for (var i = order.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), tt = order[i]; order[i] = order[j]; order[j] = tt; }
    var hasBook = D.floors.some(function (f) { return f.texts && f.texts.length; });
    var h = '<div class="row ev-head"><span class="tag gold">' + esc(o.title) + '</span><span class="grow"></span>' +
      '<button class="btn ghost sm" data-evtr title="Перевести вопрос">🌐 Перевод</button>' + (hasBook ? '<button class="btn ghost sm" data-evbook title="Открыть лекцию по теме вопроса">📖 Книга</button>' : '') +
      '<button class="btn ghost sm" data-evggl title="Объяснит ответ — но тогда ответ засчитается как «с подсказкой»">🔎 Загуглить</button></div>' +
      (o.lead ? '<p class="ev-lead">' + o.lead + '</p>' : '') +
      '<div class="qtext">' + D.md(q.q) + '</div>' + (q.img ? '<div class="qimg"><img src="' + esc(q.img) + '" alt="Картинка к вопросу"></div>' : '') + noteBlock(q) +
      '<div class="opts' + (o.match ? ' matches' : '') + '">' + order.map(function (oi, n) { return '<button class="opt' + (o.match ? ' match' : '') + '" data-o="' + oi + '"><span class="n">' + (o.match ? '🔥' : n + 1) + '</span><span>' + D.md(q.opts[oi].t) + '</span></button>'; }).join('') + '</div>' +
      '<div class="qlinks">' + noteBtn(q) + '<button class="linkbtn dunno" data-evdunno>🤷 Не знаю</button></div><div id="evAfter"></div>';
    setPanel(h); G.buttons = [];
    var trb = panel.querySelector('[data-evtr]');
    trb.onclick = function () { var b = this; if (b.classList.contains('on')) { trHide(panel); b.classList.remove('on'); return; } b.disabled = true; trShow(q, panel, function () { return G.ev && G.ev.cur === cur; }).then(function (ok) { b.disabled = false; if (ok) b.classList.add('on'); }); };
    if (D.subjId === 'cpp' && cppTrOn()) trb.click();   /* C++: готовый перевод — сразу, как в бою */
    var bk = panel.querySelector('[data-evbook]'); if (bk) bk.onclick = function () { openBookFor(q); };
    panel.querySelector('[data-evggl]').onclick = function () { if (!cur.done) { cur.assisted = true; this.classList.add('used'); } window.open('https://www.google.com/search?udm=50&q=' + encodeURIComponent(aiPrompt(q, floorOfQ(q), cur.done)), '_blank', 'noopener'); };
    var finish = function (ok, oi, dunno) {
      if (cur.done) return; cur.done = true;
      var first = cur.tries === 0;
      if (first) { D.record(q.id, ok, cur.assisted); D.persist(); }
      if (ok && first) E.right++; else if (first) E.wrong++;
      panel.querySelectorAll('.opt').forEach(function (b) { var k = +b.getAttribute('data-o'); b.disabled = true; if (q.opts[k].right) b.classList.add('right'); else if (k === oi) b.classList.add('wrong'); });
      var dn = panel.querySelector('[data-evdunno]'); if (dn) dn.remove();
      var aft = $('evAfter'), clean = ok && first && !cur.assisted;
      aft.innerHTML = '<div class="verdict ' + (ok && first ? 'ok' : 'bad') + '">' + (dunno ? '🤷 Не знаю — вот ответ. ' : '') + (o.verdict ? o.verdict(ok && first, first) : (ok ? 'Верно!' : 'Неверно.')) +
        (!first || !ok ? ' Правильно: <b>' + rightText(q) + '</b>. 📕 Книга — на полку ошибок.' : '') + (ok && first && cur.assisted ? ' С подсказкой — вопрос вернётся позже.' : '') + '</div>' +
        (dunno && q.ex ? '<div class="ex-text dunno-ex">' + exHtml(q.ex) + '</div>' : '') +
        '<div class="row"><button class="btn ghost sm" data-evex>📖 Объясни</button>' + (tryOk(q) ? '<button class="btn ghost sm" data-evtry>🧪 Попробовать</button>' : '') + '</div>';
      aft.querySelector('[data-evex]').onclick = function () { openExplain(q); }; wireEvTry(aft, q);
      if (clean && cur.wasErr && !o.noKnow) evKnowBox(q, aft);
      o.done(ok && first, first, aft);
    };
    panel.querySelectorAll('.opt').forEach(function (b) {
      b.onclick = function () {
        if (cur.done) return;
        var oi = +b.getAttribute('data-o'), ok = !!q.opts[oi].right;
        if (o.match && !ok) {   /* мокрая спичка: шипит, исчезает; ищешь дальше. Ошибка записана сразу (первая попытка). */
          if (cur.tries === 0) { D.record(q.id, false, cur.assisted); D.persist(); E.wrong++; }
          cur.tries++; b.classList.add('wet'); b.disabled = true; sfx('fizz');
          if (o.onWet) o.onWet(cur.tries);
          var left = panel.querySelectorAll('.opt:not([disabled])'); if (left.length === 1 && !q.opts[+left[0].getAttribute('data-o')].right) finish(false, oi);
          return;
        }
        finish(ok, oi);
      };
    });
    panel.querySelector('[data-evdunno]').onclick = function () { finish(false, -1, true); };
    panel.querySelector('[data-note]').onclick = function () { openNote(q); };
  }
  /* перевод вопроса в особых комнатах и в суде — как в бою: оригинал (с кодом!) остаётся,
     перевод текста — ниже, у вариантов — мелкая строка с переводом (код в вариантах не переводим) */
  function trShow(q, root, alive) {
    return X.trQuestion(q, S.cfg.trLang || 'ru').then(function (d) {
      if (alive && !alive()) return false;
      var prose = q.q.replace(/```[\s\S]*?```/g, ' ').trim(), text = String(d.q || '').replace(/```[\s\S]*?```/g, ' ').replace(/\n{2,}/g, '\n').trim();
      var qt = root.querySelector('.qtext, .cq');
      if (qt && text && text !== prose && !root.querySelector('.tr-under')) qt.insertAdjacentHTML('afterend', '<div class="tr-under">🌐 ' + D.md(text) + '</div>');
      if (G.ev && G.ev.cur && G.ev.cur.q === q) { G.ev.cur.trText = text && text !== prose ? text : null; flyAsk(q); }
      root.querySelectorAll('.opt').forEach(function (b) {
        var oi = +b.getAttribute('data-o'), o = q.opts[oi], t = d.o && d.o[oi];
        if (!o || !t || t === o.t || X.isCodeLike(o.t) || b.querySelector('.o-tr')) return;
        b.lastElementChild.insertAdjacentHTML('beforeend', '<small class="o-tr">' + D.md(t) + '</small>');
      });
      return true;
    }).catch(function () { floater('Перевод недоступен — нет интернета?', 240, 60, '#F09595'); return false; });
  }
  function trHide(root) { root.querySelectorAll('.tr-under, .o-tr').forEach(function (e) { e.remove(); }); if (G.ev && G.ev.cur) { G.ev.cur.trText = null; flyAsk(G.ev.cur.q); } }
  function wireEvTry(root, q) { var b = root.querySelector('[data-evtry]'); if (b) b.onclick = function () { openTry(q); }; }
  function evKnowBox(q, root) {
    root.insertAdjacentHTML('beforeend', '<div class="know-box"><span>📕 Этот вопрос лежит на <b>полке ошибок</b>. Точно запомнил?</span><button class="btn primary sm" data-kn>✓ Знаю — убрать</button><button class="btn ghost sm" data-kl>Оставить</button></div>');
    var box = root.querySelector('.know-box');
    var go3 = function () { var f = G.autoHold; G.autoHold = null; if (f) f(); };
    box.querySelector('[data-kn]').onclick = function () { D.knowErr(q.id); sfx('chest'); box.innerHTML = '<span>📗 Убрано с полки ошибок.</span>'; box.classList.add('decided'); go3(); };
    box.querySelector('[data-kl]').onclick = function () { box.innerHTML = '<span>📕 Оставлено на полке ошибок.</span>'; box.classList.add('decided'); go3(); };
  }
  function evButtons(root, list) {
    var row = document.createElement('div'); row.className = 'row'; row.style.marginTop = '10px';
    row.innerHTML = list.map(function (b, i) { return '<button class="btn ' + b.cls + '" data-eb="' + i + '">' + esc(b.label) + (b.key ? '<kbd>' + b.key + '</kbd>' : '') + '</button>'; }).join('');
    root.appendChild(row); G.buttons = list;
    var kind = root.querySelector('.verdict.bad') ? 'bad' : root.querySelector('.verdict.ok') ? 'ok' : 'event', b0 = row.querySelector('[data-eb="0"]');
    if (root.querySelector('.know-box:not(.decided)')) G.autoHold = function () { autoArm(list[0].fn, kind, b0); };   /* сначала «✓ Знаю / Оставить» */
    else autoArm(list[0].fn, kind, b0);
    row.querySelectorAll('[data-eb]').forEach(function (el) { el.onclick = function () { list[+el.getAttribute('data-eb')].fn(); }; });
  }
  function evEnd(title, msg, loot) {
    var E = G.ev; sfx('win');
    var h = '<div class="qtext">' + esc(title) + '</div><p class="msg">' + msg + '</p>' +
      '<div class="sum-cards"><div><b>' + E.right + '</b><span>верно</span></div><div><b>' + E.wrong + '</b><span>ошибок</span></div></div>' + (loot ? lootHtml(loot) : '');
    setPanel(h); evButtons(panel, [btn('▶ Дальше — ещё 10 вопросов', 'primary', 'Enter', evNext), btn('📚 В библиотеку', 'ghost', null, function () { G.ev = null; go('path'); })]);
    D.persist(); hud();
  }
  function evSpots() {
    var E = G.ev; if (!E) return [];
    if (E.kind === 'dark') return E.torches.filter(function (T) { return !T.lit; }).map(function (T) { return { x0: T.x - 22, x1: T.x + 22, y0: 70, y1: A.FLOOR_Y + 6, fn: function () { if (!E.busy) darkTorch(T); } }; });
    if (E.kind === 'boxes') return E.boxes.map(function (bx, i) { return bx.open ? null : { x0: bx.x - 20, x1: bx.x + 20, y0: A.FLOOR_Y - 40, y1: A.FLOOR_Y + 8, hvBox: i, fn: function () { if (!E.busy) boxOpen(i); } }; }).filter(Boolean);
    return [];
  }

  /* ---------- 🌉 МОСТ: 6 досок; верно — прочная, неверно — рассыпается и падает ---------- */
  /* летающий глаз над пропастью: вопрос — в облачке от него (как в бою) */
  var FLY_LINES_OK = ['Держи! Заслужил.', 'Ладно… бери доску.', 'Верно. Кладу аккуратно.', 'Хм, ты умнее, чем кажешься.'];
  var FLY_LINES_BAD = ['Упс… уронил! Хе-хе.', 'Ой, лапы соскользнули!', 'Неверно — лови… а, не поймал!', 'Бульк! Доска улетела.'];
  function flySpeaker() {
    var E = G.ev, x = A.EV.bridgePlankX(Math.min(5, E.placed)), top = E.flyTop || (A.FLOOR_Y + 8 - 128);
    return { key: 'eye', x: x, big: Math.max(1, (A.FLOOR_Y + 8 - 40 - top) / A.monHeight('eye')) };
  }
  function flySay(html, cls) { if (G.ev && G.ev.kind === 'bridge') bubbleAt(html, flySpeaker(), cls || 'say', true); }
  function bridgeStart(E) {
    E.planks = []; E.falls = []; E.fallen = 0; E.placed = 0; E.holding = true; E.flyAway = false; G.hero.x = 52; G.hero.dir = 1;
    E.cage = G.cageForce || Math.random() < 0.35 ? { kind: newPetKind() } : null; G.cageForce = null;   /* иногда на той стороне — клетка с питомцем */
    labels([]);
    setTimeout(function () { flySay('<b>Хочешь на ту сторону? Доски у меня. Отвечай — и получишь!</b>', 'say'); }, 600);
    setPanel('<div class="qtext">🌉 Мост через пропасть</div><p class="msg">Над пропастью парит <b>летающий глаз</b> — он держит доски. Нужно <b>6 досок</b>, каждая — его вопрос.<br>Ответил верно — он <b>аккуратно кладёт доску</b>, и ты шагаешь вперёд. Ошибся — он <b>роняет доску в пропасть</b>, и нужна новая. На той стороне — сундук. Сердечки здесь не тратятся.</p>',
      [btn('🪵 Получить доску', 'primary', 'Enter', bridgeAsk)]); autoFirst('read');
  }
  function bridgeAsk() {
    var E = G.ev, q = evPick(1)[0]; if (!q) return evNext();
    E.holding = true;
    evAsk(q, {
      title: '🌉 Доска ' + (E.placed + 1) + ' из 6' + (E.fallen ? ' · упало: ' + E.fallen : ''),
      verdict: function (ok) { return ok ? '🪵 Глаз аккуратно кладёт доску — ты шагаешь вперёд.' : '💥 Глаз разжал лапы — доска улетела в пропасть…'; },
      done: function (ok, first, aft) {
        var i = E.placed; E.holding = false; E.flyT = now();
        if (ok) { E.flyMood = 'hit'; E.planks[i] = now(); E.placed++; flySay('<b>' + pick(FLY_LINES_OK) + '</b>', 'say ok'); setTimeout(function () { sfx('thud'); }, 650); setTimeout(function () { walkTo(A.EV.bridgePlankX(i), null); }, 900); }
        else {
          E.flyMood = 'attack'; E.fallen++; E.falls.push({ i: i, t0: now() }); flySay('<b>' + pick(FLY_LINES_BAD) + '</b>', 'say bad'); sfx('laugh');
          setTimeout(function () { sfx('whistle'); }, 300); setTimeout(function () { sfx('boom'); }, 1700); setTimeout(function () { sfx('wawa'); }, 2100);
          setTimeout(function () { floater('доска упала! (' + E.fallen + ')', A.EV.bridgePlankX(i), 150, '#F09595'); }, 900);
        }
        var last = E.placed >= 6;
        evButtons(aft, [btn(last ? '🏁 Перейти на ту сторону' : ok ? '🪵 Следующая доска' : '🪵 Попросить новую доску', 'primary', 'Enter', last ? bridgeWin : bridgeAsk)]);
      }
    });
    /* вопрос «говорит» глаз: облачко у него; если поместилось — в панели только варианты */
    setTimeout(function () { flyAsk(q); }, 350);
  }
  /* облачко глаза с вопросом; перевод (C++ и др.) — в этом же облачке под оригиналом, как в бою */
  function flyAsk(q) {
    var E = G.ev; if (!E || E.kind !== 'bridge' || !E.cur || E.cur.q !== q || E.cur.done) return;
    var tr = E.cur.trText ? '<div class="b-tr">' + D.md(E.cur.trText) + '</div>' : '';
    var fit = bubbleAt('<small class="b-twin">Держу доску… Ответь — и она твоя!</small>' + D.md(q.q) + tr, flySpeaker(), 'q', true);
    var qt = panel.querySelector('.qtext'), tu = panel.querySelector('.tr-under');
    if (qt) qt.classList.toggle('in-bubble', !!(fit && !q.img));
    if (tu) tu.classList.toggle('in-bubble', !!fit);   /* перевод уже в облачке — в панели не дублируем */
  }
  function bridgeWin() {
    var E = G.ev; G.buttons = []; E.flyAway = true; hideBubble(); setPanel('<p class="msg">Ты идёшь по мосту… Глаз довольно улетает.</p>');
    walkTo(430, function () {
      E.chestOpen = now(); sfx('chest'); var L = X.loot('chest');
      if (E.cage) { E.cage.openT = now() + 900; setTimeout(function () { sfx('door'); }, 900); setTimeout(function () { petRescue(function () { evEnd('🌉 Мост пройден!', 'Ты перешёл пропасть, открыл сундук и спас питомца из клетки!', L); }, E.cage.kind); }, 4200); return; }
      setTimeout(function () { evEnd('🌉 Мост пройден!', 'Ты перешёл пропасть' + (E.fallen ? ', хотя ' + E.fallen + ' ' + plural(E.fallen, 'доска упала', 'доски упали', 'досок упало') + ' вниз' : ' без единой упавшей доски') + '. На той стороне — сундук.', L); }, 500); });
  }

  /* ---------- 🔦 ТЁМНАЯ КОМНАТА: факелы, спички; иногда зеркало и злой двойник ---------- */
  function darkStart(E) {
    var xs = [96, 190, 290, 386], items = ['chest', 'coins', 'potion', 'bat'].sort(function () { return Math.random() - 0.5; });
    var errs = D.errIds(D.subj); E.mirrorOn = errs.length > 0 && Math.random() < 0.34;
    if (E.mirrorOn) items[2] = 'mirror';
    if (G.cageForce || Math.random() < 0.3) { var ci = items.indexOf('coins') >= 0 ? items.indexOf('coins') : items.indexOf('bat'); if (ci >= 0) { items[ci] = 'cage'; E.cageKind = newPetKind(); } } G.cageForce = null;
    E.torches = xs.map(function (x, i) { return { x: x, lit: false, item: items[i] }; });
    E.m = E.mirrorOn ? { state: 'idle', x: xs[2] } : null; E.allLit = false; E.dim = false;
    G.hero.x = 40; G.hero.dir = 1; sfx('door');
    darkIdle('<div class="qtext">🔦 Тёмная комната</div><p class="msg">Дверь захлопнулась. Темно — видно только круг от твоего факела. На стенах <b>4 потухших факела</b>.<br>Подойди к факелу: варианты ответа — <b>спички</b>. Сухая (верная) зажжёт факел, мокрая (неверная) зашипит и пропадёт — ищи дальше. Свет откроет, что прячется в темноте.</p>');
  }
  function darkIdle(lead) {
    var E = G.ev, left = E.torches.filter(function (T) { return !T.lit; });
    labels(left.map(function (T, i) { return { text: '🔥 ' + (E.torches.indexOf(T) + 1), x: T.x, y: 78, color: '#FAC775' }; }));
    if (!left.length) return darkWin();
    setPanel((lead || '<p class="msg">Нажми на потухший факел (или кнопку ниже).</p>') + '<div class="row">' + left.map(function (T) { return '<button class="btn ghost" data-tr="' + E.torches.indexOf(T) + '">🔥 Факел ' + (E.torches.indexOf(T) + 1) + '</button>'; }).join('') + '</div>');
    panel.querySelectorAll('[data-tr]').forEach(function (b) { b.onclick = function () { darkTorch(E.torches[+b.getAttribute('data-tr')]); }; });
    G.buttons = [btn('Факел', 'primary', 'Enter', function () { darkTorch(left[0]); })];
    autoArm(function () { darkTorch(left[0]); }, lead ? 'read' : 'ok', panel.querySelector('[data-tr]'));
  }
  function darkTorch(T) {
    var E = G.ev; if (E.busy) return; E.busy = true; labels([]);
    walkTo(T.item === 'mirror' ? T.x - 84 : T.x - 26, function () {
      var q = evPick(1)[0]; if (!q) { E.busy = false; return; }
      evAsk(q, {
        title: '🔥 Факел ' + (E.torches.indexOf(T) + 1) + ' · выбери сухую спичку', match: true,
        lead: 'Каждая спичка — вариант ответа. Сухая — верная.',
        onWet: function (n) { floater(n === 1 ? 'пшшш… мокрая!' : 'и эта мокрая…', T.x, 110, '#85B7EB'); if (T.item === 'mirror' || Math.random() < 0.4) setTimeout(function () { floater('хи-хи…', T.x + 40, 150, '#B4B2C4'); }, 500); },
        verdict: function (ok, first) { return first ? '🔥 Чирк — сухая! Факел горит.' : '🔥 Наконец-то сухая — факел горит. Но с первой попытки не вышло.'; },
        done: function (ok, first, aft) {
          T.lit = true; T.litT = now(); sfx('strike'); E.busy = false;
          var after = function () { var res = darkReveal(T); if (res && res.mirror) return; evButtons(aft, [btn(res.next, 'primary', 'Enter', function () { darkIdle(); })]); if (res.msg) aft.insertAdjacentHTML('afterbegin', '<div class="wave-msg ok">' + res.msg + '</div>'); };
          setTimeout(after, 500);
        }
      });
    });
  }
  function darkReveal(T) {
    var E = G.ev, last = E.torches.every(function (x) { return x.lit; }), nx = last ? 'Осмотреть комнату' : 'К следующему факелу';
    if (last) E.allLit = true;
    if (T.item === 'chest') { T.taken = true; sfx('chest'); var L = X.loot('chest'); E.loot = L; return { msg: 'Свет упал на <b>сундук</b>! ' + lootHtml(L), next: nx }; }
    if (T.item === 'coins') { T.taken = true; S.iq += 8; hud(); floater('+8 IQ', T.x, 150, '#CECBF6'); return { msg: 'На полу блестят <b>монеты</b>: +8 IQ.', next: nx }; }
    if (T.item === 'potion') { T.taken = true; X.add('potion'); return { msg: 'В углу стояло <b>зелье</b> — оно теперь в рюкзаке.', next: nx }; }
    if (T.item === 'bat') { T.taken = true; sfx('laugh'); floater('ЛЕТУЧАЯ МЫШЬ!', T.x, 90, '#F09595'); return { msg: 'Из темноты с визгом вылетела <b>летучая мышь</b>… и улетела. Фух.', next: nx }; }
    if (T.item === 'mirror') { mirrorStart(T); return { mirror: true }; }
    if (T.item === 'cage') {
      T.openT = now() + 700; G.buttons = []; setPanel('<p class="msg">🐾 Свет упал на <b>клетку</b> — внутри кто-то пищит! Замок поддаётся…</p>');
      setTimeout(function () { sfx('door'); }, 700);
      setTimeout(function () { petRescue(function () { if (G.ev === E) darkIdle('<p class="msg">Питомец спасён!' + (last ? '' : ' Осталось зажечь остальные факелы.') + '</p>'); }, E.cageKind); }, 4000);
      return { mirror: true };
    }
    return { next: nx };
  }
  /* ---------- 🪞 ЗЕРКАЛЬНЫЙ ДВОЙНИК ---------- */
  function mirrorStart(T) {
    var E = G.ev, M = E.m; M.state = 'turn'; M.t0 = now(); G.buttons = [];
    setPanel('<div class="qtext">🪞 Старое зеркало</div><p class="msg">Свет упал на зеркало. В нём — ты. Только отражение почему-то не повторяет твои движения… Оно медленно поворачивает голову. И улыбается.</p>');
    setTimeout(function () {
      if (G.ev !== E) return;
      evButtons(panel, [btn('…подойти ближе', 'primary', 'Enter', function () {
        M.state = 'out'; M.t0 = now(); E.dim = true; sfx('glass'); var sw = $('sceneWrap'); sw.classList.remove('rage'); void sw.offsetWidth; sw.classList.add('rage');
        var qs = D.errIds(D.subj).map(function (id) { return E.f.byId[id]; }).filter(evOk).slice(0, 3);
        if (!qs.length) qs = evPick(2);
        M.qs = qs; M.cracks = 0;
        setPanel('<div class="qtext">😈 Злой двойник</div><p class="msg">Факелы гаснут. Из зеркала выходит <b>твоя копия</b> с пустыми глазами и шепчет твоим голосом: «Помнишь, как ты тут ошибся?..» Он спросит то, на чём ты ошибался (' + qs.length + '). Ответь верно на всё — и он разлетится.</p>');
        setTimeout(function () { if (G.ev === E) { M.state = 'fight'; evButtons(panel, [btn('Сразиться', 'primary', 'Enter', mirrorAsk)]); } }, 3500);
      })]);
    }, 4500);   /* дать прочитать: отражение поворачивает голову */
  }
  function mirrorAsk() {
    var E = G.ev, M = E.m, q = M.qs[0];
    if (!q) return mirrorWin();
    evAsk(q, {
      title: '😈 Двойник · ' + (M.cracks || 0) + ' трещ. · осталось ' + M.qs.length,
      lead: '«Помнишь этот вопрос?» — шепчет двойник.', noKnow: true,
      verdict: function (ok) { return ok ? '💥 По двойнику пошла трещина!' : '😈 Двойник смеётся твоим голосом. Он спросит это снова.'; },
      done: function (ok, first, aft) {
        if (ok) { M.qs.shift(); M.cracks = (M.cracks || 0) + 1; M.hitT = now(); sfx('glass'); (M.fixed = M.fixed || []).push(q); }
        else { M.qs.push(M.qs.shift()); M.laughT = now(); sfx('laugh'); var sw = $('sceneWrap'); sw.classList.remove('rage'); void sw.offsetWidth; sw.classList.add('rage'); }
        evButtons(aft, [btn(M.qs.length ? 'Дальше' : '💥 Добить двойника', 'primary', 'Enter', mirrorAsk)]);
      }
    });
  }
  function mirrorWin() {
    var E = G.ev, M = E.m; M.state = 'shatter'; M.t0 = now(); E.dim = false; sfx('glass'); setTimeout(function () { sfx('win'); }, 400);
    setTimeout(function () { if (G.ev === E) M.state = 'gone'; }, 1500);
    var fixed = (M.fixed || []).filter(function (q) { return D.isErr(q.id); });
    var h = '<div class="qtext">💥 Двойник разбит!</div><p class="msg">Он разлетелся осколками со звоном стекла, факелы снова горят. Это были твои ошибки — отметь те, что теперь точно знаешь, и они уйдут с полки ошибок.</p>' +
      (fixed.length ? '<div class="know-list">' + fixed.map(function (q, i) { return '<label class="kn-it"><input type="checkbox" data-kq="' + i + '" checked><span>' + D.md(shortQ(q.q)) + '<em>Ответ: ' + rightText(q) + '</em></span></label>'; }).join('') + '</div>' : '');
    setPanel(h);
    evButtons(panel, [btn(fixed.length ? '✓ Знаю отмеченные' : 'Дальше', 'primary', 'Enter', function () {
      panel.querySelectorAll('[data-kq]').forEach(function (cb) { if (cb.checked) D.knowErr(fixed[+cb.getAttribute('data-kq')].id); });
      if (fixed.length) toast('📗 Книги вернулись на свои полки', '#9FE1CB');
      darkIdle('<p class="msg">Зеркало пусто. Осталось зажечь остальные факелы.</p>');
    })]);
  }
  function darkWin() { var E = G.ev; E.allLit = true; labels([]); evEnd('🔦 Комната освещена!', 'Все факелы горят — тьма отступила.' + (E.m ? ' Даже зеркальный двойник не помог ей.' : ''), null); }

  /* ---------- 🔤 ШКАТУЛКИ: верный ответ открывает шкатулку и даёт букву; буквы → слово на двери ---------- */
  function boxWord(E) {
    var cand = E.f.pool.filter(function (q) {
      if (!evOk(q)) return false; var r = D.strip(D.md(q.opts.filter(function (o) { return o.right; })[0].t)).trim();
      return /^[A-Za-zА-Яа-яЁё]{3,8}$/.test(r) && !/[`]/.test(q.q) && q.q.length < 220;
    });
    if (!cand.length) return null;
    var q = cand[Math.floor(Math.random() * cand.length)];
    return { q: q, word: D.strip(D.md(q.opts.filter(function (o) { return o.right; })[0].t)).trim().toUpperCase().replace(/Ё/g, 'Е') };
  }
  function boxesStart(E) {
    var w = boxWord(E); if (!w) { E.kind = 'bridge'; return bridgeStart(E); }
    E.word = w.word; E.wq = w.q; E.used[w.q.id] = 1; E.got = []; E.solved = null; E.doorOpen = false;
    var letters = w.word.split('').sort(function () { return Math.random() - 0.5; }), n = letters.length, x0 = 50, x1 = 390;
    if (n <= 7 && (G.cageForce || Math.random() < 0.45)) { letters.splice(Math.floor(Math.random() * (n + 1)), 0, null); E.cageKind = newPetKind(); } G.cageForce = null;   /* одна «шкатулка» — клетка с питомцем */
    var nb = letters.length;
    E.boxes = letters.map(function (L, i) { return { x: Math.round(x0 + (x1 - x0) * (nb === 1 ? 0.5 : i / (nb - 1))), letter: L, cage: L === null, open: false }; });
    G.hero.x = 24; G.hero.dir = 1; labels([]);
    boxesIdle('<div class="qtext">🔤 Комната со шкатулками</div><p class="msg">Дверь заперта. На ней <b>' + n + ' пустых ячеек</b> и надпись-загадка. В шкатулках — буквы. Нажми на шкатулку: верный ответ откроет её и даст букву. Собери слово — и дверь откроется. Угадаешь слово раньше — бонус!</p>');
  }
  function boxesIdle(lead) {
    var E = G.ev, closed = E.boxes.filter(function (b) { return !b.open; });
    labels(E.boxes.map(function (b) { return b.open && !b.cage ? { text: b.letter, x: b.x, y: A.FLOOR_Y - 34, color: '#FAC775' } : null; }).filter(Boolean));
    var riddle = '<div class="riddle"><b>🚪 Загадка на двери:</b> ' + D.md(E.wq.q) + '</div>';
    var tiles = '<div class="ltiles">' + E.got.map(function (L, i) { return '<button class="ltile" data-lt="' + i + '">' + esc(L) + '</button>'; }).join('') + '</div>';
    /* клетки слова, как в «Вордли»: сколько клеток — столько букв */
    var cells = '<div class="wcells" title="Слово из ' + E.word.length + ' букв">' + E.word.split('').map(function () { return '<span class="wc"></span>'; }).join('') + '<span class="wc-n">' + E.word.length + ' ' + plural(E.word.length, 'буква', 'буквы', 'букв') + '</span></div>';
    setPanel((lead || '') + riddle + cells + '<p class="hint">Собранные буквы (' + E.got.length + ' из ' + E.word.length + ') — нажми на букву, и она встанет в клетку. Откроешь все шкатулки — слово соберётся само. Догадался раньше — впиши слово: +10 IQ за каждую неоткрытую шкатулку.</p>' + tiles +
      '<div class="guess"><input id="evGuess" autocomplete="off" placeholder="Угадать слово…" maxlength="' + E.word.length + '"><button class="btn ghost" id="evDel" title="Стереть букву">⌫</button><button class="btn primary" id="evGo">Открыть дверь</button></div>' +
      (closed.length ? '<div class="row">' + E.boxes.map(function (b, i) { return b.open ? '' : '<button class="btn ghost" data-bx="' + i + '">🎁 Шкатулка ' + (i + 1) + '</button>'; }).join('') + '</div>' : ''));
    var inp = $('evGuess'), wc = panel.querySelectorAll('.wc');
    var paint = function () { var v = inp.value.toUpperCase().replace(/Ё/g, 'Е'); wc.forEach(function (c, i) { c.textContent = v[i] || ''; c.classList.toggle('on', !!v[i]); }); };
    inp.oninput = paint;
    $('evDel').onclick = function () { inp.value = inp.value.slice(0, -1); paint(); };
    panel.querySelectorAll('[data-lt]').forEach(function (b) { b.onclick = function () { if (inp.value.length < E.word.length) { inp.value += b.textContent; paint(); } }; });
    panel.querySelectorAll('[data-bx]').forEach(function (b) { b.onclick = function () { boxOpen(+b.getAttribute('data-bx')); }; });
    var go2 = function () { boxGuess(inp.value); };
    $('evGo').onclick = go2; inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); go2(); } };
    G.buttons = closed.length ? [btn('Шкатулка', 'primary', 'Enter', function () { boxOpen(E.boxes.indexOf(closed[0])); })] : [];
    if (closed.length) autoArm(function () { boxOpen(E.boxes.indexOf(closed[0])); }, lead ? 9000 : 'event', panel.querySelector('[data-bx]'));
  }
  function boxOpen(i) {
    var E = G.ev, bx = E.boxes[i]; if (!bx || bx.open || E.busy) return; E.busy = true; labels([]);
    walkTo(bx.x - 24, function () {
      var q = evPick(1, (function () { var o = {}; o[E.wq.id] = 1; return o; })())[0]; if (!q) { E.busy = false; return; }
      evAsk(q, {
        title: '🎁 Шкатулка ' + (i + 1),
        verdict: function (ok) { return ok ? (bx.cage ? '🔓 Щёлк! Это не шкатулка, а <b>клетка</b> — внутри питомец!' : '🔓 Щёлк! Шкатулка открылась — внутри буква <b>' + esc(bx.letter) + '</b>.') : '🔒 Шкатулка дёрнулась и осталась закрытой — она загадает <b>другой вопрос</b>.'; },
        done: function (ok, first, aft) {
          E.busy = false;
          if (ok && bx.cage) { bx.open = true; bx.openT = now(); sfx('door'); return setTimeout(function () { petRescue(function () { if (G.ev === E) boxesIdle('<p class="msg">🐾 Питомец спасён! Теперь собирай буквы дальше.</p>'); }, E.cageKind); }, 1500); }
          if (!ok) {   /* ошибся — остаёшься у этой же шкатулки, она даёт другой вопрос */
            bx.shakeT = now(); sfx('hurt');
            return evButtons(aft, [btn('🎁 Другой вопрос этой шкатулки', 'primary', 'Enter', function () { boxOpen(i); }), btn('К двери и шкатулкам', 'ghost', null, function () { boxesIdle(); })]);
          }
          bx.open = true; bx.openT = now(); E.got.push(bx.letter); sfx('chest'); floater(bx.letter, bx.x, 150, '#FAC775');
          /* открыты все шкатулки с буквами — слово собирается само */
          if (E.boxes.every(function (b) { return b.open || b.cage; })) return evButtons(aft, [btn('🚪 Буквы летят в дверь — собрать слово', 'primary', 'Enter', boxAssemble)]);
          evButtons(aft, [btn('К двери и шкатулкам', 'primary', 'Enter', function () { boxesIdle(); })]);
        }
      });
    });
  }
  /* все буквы собраны: они по одной встают в ячейки двери, слово складывается само */
  function boxAssemble() {
    var E = G.ev; G.buttons = []; labels([]); E.solved = [];
    setPanel('<div class="qtext">🚪 Все буквы собраны!</div><p class="msg">Буквы сами встают на свои места в двери…</p><div class="wcells">' + E.word.split('').map(function (L, i) { return '<span class="wc on drop" style="animation-delay:' + (i * 450) + 'ms">' + esc(L) + '</span>'; }).join('') + '</div>');
    E.word.split('').forEach(function (_, i) { setTimeout(function () { if (G.ev !== E) return; E.solved[i] = 1; sfx('ok'); }, 400 + i * 450); });
    setTimeout(function () { if (G.ev === E) boxGuess(E.word); }, 1400 + E.word.length * 450);
  }
  function boxGuess(v) {
    var E = G.ev, g = String(v || '').trim().toUpperCase().replace(/Ё/g, 'Е');
    if (!g) return;
    if (g !== E.word) { sfx('hurt'); floater('Не то слово!', 440, 120, '#F09595'); var inp = $('evGuess'); if (inp) { inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake'); } var wcs = panel.querySelector('.wcells'); if (wcs) { wcs.classList.remove('shake'); void wcs.offsetWidth; wcs.classList.add('shake'); } return; }
    var closed = E.boxes.filter(function (b) { return !b.open && !b.cage; }).length, bonus = closed * 10;
    E.solved = E.word.split('').map(function () { return 1; }); E.doorOpen = true; sfx('door'); setTimeout(function () { sfx('win'); }, 300);
    D.record(E.wq.id, true, false); D.persist();
    if (bonus) { S.iq += bonus; hud(); }
    labels([]); G.buttons = []; setPanel('<p class="msg">Ключ повернулся… дверь открывается!</p>');
    walkTo(445, function () { var L = X.loot('chest'); evEnd('🔤 Слово «' + E.word + '» — дверь открыта!', (bonus ? 'Угадал раньше, чем открыл все шкатулки: бонус <b>+' + bonus + ' IQ</b>. ' : '') + 'За дверью — сундук.', L); });
  }
  /* =====================================================================
     ПИТОМЦЫ (ноябрь 2026). Сидят в клетках (у монстров, в шкатулках, за мостом, в тёмной комнате) —
     спас, и питомец живёт в библиотеке ЭТОГО предмета (S.pets[sid]). Один может ходить с тобой (S.petFollow[sid]) —
     только в подземелье своего предмета. Способность случайная, от вида не зависит; срабатывает редко.
     Чем выше редкость — тем чаще. Попался такой же вид — способность у твоего прокачивается (lv).
     ===================================================================== */
  var PET_AB = {
    heal: { name: 'Лечит', ic: '❤', desc: 'иногда за верный ответ лечит 1 ♥', ch: [0.06, 0.1, 0.15] },
    coin: { name: 'Монетка', ic: '🪙', desc: 'иногда за верный ответ приносит +3 IQ', ch: [0.08, 0.12, 0.18] },
    second: { name: 'Второй шанс', ic: '🛡', desc: 'редко спасает от удара после ошибки (сердечко цело)', ch: [0.04, 0.06, 0.09] },
    fifty: { name: 'Убирает вариант', ic: '✂', desc: 'очень редко убирает один неверный вариант (ответ засчитывается как обычный)', ch: [0.03, 0.05, 0.08] }
  };
  var PET_RAR = [{ n: 'обычный', col: '#B4B2C4' }, { n: 'редкий', col: '#85B7EB' }, { n: 'легендарный', col: '#FAC775' }];
  var PET_NAMES = ['Мурка', 'Барсик', 'Пушок', 'Снежок', 'Уголёк', 'Рыжик', 'Кекс', 'Тиша', 'Бублик', 'Ириска', 'Пиксель', 'Байт', 'Сократ', 'Кэш', 'Бит', 'Тостер', 'Плюшка', 'Компот', 'Шрёдингер', 'Борщ'];
  function myPets(sid) { S.pets = S.pets || {}; return S.pets[sid || D.subjId] = S.pets[sid || D.subjId] || []; }
  function followPet(sid) { S.petFollow = S.petFollow || {}; var id = S.petFollow[sid || D.subjId]; return myPets(sid).filter(function (p) { return p.id === id && !p.jail; })[0] || null; }
  function petChance(p) { return PET_AB[p.ab].ch[p.rar] * (1 + 0.25 * ((p.lv || 1) - 1)); }
  function newPetKind() {
    var r = Math.random();
    if (r < 0.12) return ['slime', 'owl', 'dragon'][Math.floor(Math.random() * 3)];   /* свои — пореже */
    return 'cat-' + (1 + Math.floor(Math.random() * 6));
  }
  /* спасение: показать карточку нового друга; cb — продолжить игру после «Понятно» */
  function petRescue(cb, kind) {
    var sid = D.subjId, list = myPets(sid); kind = kind || newPetKind();
    var same = list.filter(function (p) { return p.kind === kind; })[0], p, upg = false;
    if (same) { same.lv = (same.lv || 1) + 1; p = same; upg = true; }
    else {
      var rr = Math.random(), abs = Object.keys(PET_AB), used = list.map(function (x) { return x.name; }), free = PET_NAMES.filter(function (n) { return used.indexOf(n) < 0; });
      p = { id: 'p' + Date.now().toString(36), kind: kind, name: (free.length ? free : PET_NAMES)[Math.floor(Math.random() * (free.length || PET_NAMES.length))], rar: rr < 0.06 ? 2 : rr < 0.3 ? 1 : 0, ab: abs[Math.floor(Math.random() * abs.length)], lv: 1, at: Date.now() };
      list.push(p);
    }
    D.persist(); sfx('win');
    petCard(p, { fresh: true, upg: upg, onClose: cb });
  }
  /* карточка питомца: живая картинка, имя (можно переименовать), редкость, способность, «Иди за мной» */
  function petCard(p, o) {
    o = o || {}; var sid = D.subjId, K = A.PET_KINDS[p.kind], AB = PET_AB[p.ab], R = PET_RAR[p.rar], fol = followPet(sid), isF = fol && fol.id === p.id;
    var h = '<header class="md-top"><b>' + (o.fresh ? (o.upg ? '🐾 Снова ' + esc(K.name.toLowerCase()) + '!' : '🐾 Новый друг!') : '🐾 ' + esc(p.name)) + '</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body pet-card">' +
      '<canvas class="pet-cv" width="160" height="90"></canvas>' +
      (o.upg ? '<p class="msg">Такой же питомец у тебя уже есть — <b>' + esc(p.name) + '</b> стал сильнее (уровень ' + p.lv + ').</p>' : o.fresh ? '<p class="msg">Ты открыл клетку — питомец выпрыгнул и прижался к тебе. Теперь он живёт в библиотеке «' + esc(subjTitle()) + '».</p>' : '') +
      '<div class="pet-info"><label>Имя: <input id="petName" maxlength="16" value="' + esc(p.name) + '"></label>' +
      '<span class="tag" style="border-color:' + R.col + ';color:' + R.col + '">' + R.n + '</span><span class="tag">' + esc(K.name) + '</span><span class="tag">ур. ' + (p.lv || 1) + '</span></div>' +
      '<p class="pet-ab">' + AB.ic + ' <b>' + AB.name + '</b> — ' + AB.desc + ' <span class="hint">(шанс ' + Math.round(petChance(p) * 100) + '%)</span></p>' +
      '<p class="hint">С собой можно взять одного питомца — он ходит за тобой только в подземелье этого предмета.</p>' +
      '<div class="row"><button class="btn primary" data-fol>' + (isF ? '🏠 Пусть остаётся в библиотеке' : '🐾 Иди за мной') + '</button><button class="btn ghost" data-close>' + (o.fresh ? 'Понятно' : 'Закрыть') + '</button></div></div>';
    var stop = false;
    modal(h, function (el) {
      var save = function () { var v = (el.querySelector('#petName').value || '').trim(); if (v) p.name = v; D.persist(); };
      var close = function () { stop = true; save(); closeModal(); if (G.scene === 'path') enterLib(); if (o.onClose) o.onClose(); };
      el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = close; });
      el.querySelector('[data-fol]').onclick = function () { S.petFollow = S.petFollow || {}; S.petFollow[sid] = isF ? null : p.id; G.petF = null; save(); sfx('ok'); close(); };
      G.modalEnter = close;
      if (o.fresh && autoOn()) {   /* новый друг: карточка закроется сама, если ничего не трогать */
        var cb2 = el.querySelector('.row [data-close]'); if (cb2) { cb2.style.setProperty('--auto', '9000ms'); cb2.classList.add('auto'); }
        var at = setTimeout(function () { if (!stop) close(); }, fast() ? 5400 : 9000);
        el.addEventListener('pointerdown', function (ev) { if (!ev.target.closest('[data-close]')) { clearTimeout(at); if (cb2) cb2.classList.remove('auto'); } }, true);
      }
      var cv2 = el.querySelector('.pet-cv'), c2 = cv2.getContext('2d'); c2.imageSmoothingEnabled = false;
      var anims = ['idle', 'meow', 'idle', 'sit', 'walk'], t0 = performance.now();
      (function fr(t) { if (stop || !document.body.contains(cv2)) return; c2.clearRect(0, 0, 160, 90); c2.fillStyle = 'rgba(250,199,117,.12)'; c2.beginPath(); c2.ellipse(80, 74, 44, 8, 0, 0, 7); c2.fill(); var a = anims[Math.floor((t - t0) / 2200) % anims.length]; A.drawPet(c2, p.kind, a, t, 80, 74, false, 3); requestAnimationFrame(fr); })(t0);
    });
  }
  /* ---------- питомцы в библиотеке: бродят, сидят, спят, мяукают ---------- */
  function libPetsSync() {
    var list = myPets(), fol = followPet();
    G.libPets = (G.libPets || []).filter(function (e) { return list.indexOf(e.p) >= 0 && !e.p.jail && (!fol || fol.id !== e.p.id); });
    list.forEach(function (p) { if (p.jail || (fol && fol.id === p.id)) return; if (!G.libPets.some(function (e) { return e.p === p; })) G.libPets.push({ p: p, x: 80 + Math.random() * 320, target: null, anim: 'idle', until: 0, dir: Math.random() < 0.5 ? -1 : 1, st: now() }); });
  }
  function petBrain(e, t) {
    if (t < e.until) return;
    var r = Math.random();
    if (r < 0.45) { e.target = 70 + Math.random() * 340; e.anim = 'walk'; e.until = t + 9e9; }
    else { e.target = null; e.anim = r < 0.62 ? 'idle' : r < 0.74 ? 'sit' : r < 0.86 ? 'sleep' : r < 0.94 ? 'lay' : 'meow'; e.until = t + 2500 + Math.random() * 6000; }
    e.st = t;
  }
  function drawPets(c, t, dt, fy) {
    if (!A.drawPet) { needArt(); return; }
    if (G.scene === 'path' && G.lib) {
      libPetsSync();
      G.libPets.forEach(function (e) {
        petBrain(e, t);
        if (e.target != null) { var d = e.target - e.x; if (Math.abs(d) < 1.5) { e.target = null; e.until = 0; } else { e.x += Math.sign(d) * Math.min(Math.abs(d), dt * 0.035); e.dir = Math.sign(d); } }
        A.drawPet(c, e.p.kind, e.anim, t - e.st, e.x, fy, e.dir < 0, 1.4);
        if (e.p.rar && !A.lite) { var R = PET_RAR[e.p.rar]; c.fillStyle = R.col; if (Math.floor(t / 300 + e.x) % 4 === 0) c.fillRect(Math.round(e.x + Math.sin(t / 200) * 8), Math.round(fy - 24 + Math.cos(t / 260) * 4), 1, 1); }
      });
    }
    /* питомец, который ходит за тобой */
    var p = followPet(); if (!p || !(G.scene === 'path' || G.scene === 'room' || G.scene === 'event')) return;
    if (G.scene === 'event' && G.ev && (G.ev.kind === 'court' || G.ev.kind === 'escape') && G.ev.def === p) return;   /* он сейчас подзащитный */
    var F = G.petF && G.petF.p === p ? G.petF : (G.petF = { p: p, x: G.hero.x - 30, dir: 1, anim: 'idle', st: t });
    var h = G.hero, want = h.x - 30 * (h.dir < 0 ? -1 : 1), d2 = want - F.x;
    if (Math.abs(d2) > 2) { F.x += Math.sign(d2) * Math.min(Math.abs(d2), dt * (Math.abs(d2) > 40 ? 0.2 : 0.11)); F.dir = Math.sign(d2); var na = Math.abs(d2) > 40 ? 'run' : 'walk'; if (F.anim !== na) { F.anim = na; F.st = t; } }
    else if (F.anim === 'walk' || F.anim === 'run') { F.anim = 'idle'; F.st = t; F.dir = h.dir < 0 ? -1 : 1; }
    if (F.proc && t - F.proc < 1200) { if (F.anim !== 'meow') { F.anim = 'meow'; F.st = t; } } else if (F.anim === 'meow' && (!F.proc || t - F.proc >= 1200)) { F.anim = 'idle'; F.st = t; }
    A.drawPet(c, p.kind, F.anim, t - F.st, F.x, fy, F.dir < 0, 1.4);
  }
  /* способность сработала: питомец мяукает, надпись над ним */
  function petProc(kind) {
    var p = followPet(); if (!p || p.ab !== kind || Math.random() >= petChance(p)) return false;
    if (G.petF) G.petF.proc = now();
    setTimeout(function () { floater(p.name + ': ' + PET_AB[kind].ic + ' ' + PET_AB[kind].name.toLowerCase() + '!', G.petF ? G.petF.x : G.hero.x - 30, 120, '#FAC775'); sfx('chest'); }, 350);
    return p;
  }
  /* «✂ Подсказка»: убрать один неверный вариант в начале вопроса */
  function petFifty(R, q) {
    if (R.f.exam || q.type !== 'choice' || q.opts.length < 3) return;
    var p = petProc('fifty'); if (!p) return;
    setTimeout(function () {
      if (G.room !== R || R.q !== q || R.answered) return;
      var wr = [].slice.call(panel.querySelectorAll('.opt')).filter(function (b) { return !q.opts[+b.getAttribute('data-o')].right && !b.disabled; });
      if (!wr.length) return; var b = wr[Math.floor(Math.random() * wr.length)]; b.disabled = true; b.classList.add('gone');
      /* помощь питомца — НЕ подсказка: ответ засчитывается как обычный */
    }, 900);
  }
  /* клетка в обычной комнате: висит над комнатой; когда все монстры повержены — открывается */
  var CAGE_CHANCE = 0.05;
  function roomCage() {
    var R = G.room; R.cage.openT = now(); sfx('door'); G.buttons = [];
    setPanel('<p class="msg">🔓 Замок клетки с лязгом падает…</p>');
    setTimeout(function () { if (G.room !== R) return; petRescue(function () { if (G.room === R) goNext(); }, R.cage.kind); }, 3000);
  }
  function petsLibSpots() {
    return (G.libPets || []).map(function (e) { return { x0: e.x - 14, x1: e.x + 14, y0: A.FLOOR_Y - 18, y1: A.FLOOR_Y + 14, tip: { text: '🐾 ' + e.p.name, sub: PET_AB[e.p.ab].ic + ' ' + PET_AB[e.p.ab].name + ' · нажми', x: e.x, y: A.FLOOR_Y - 20 }, fn: function () { petCard(e.p); } }; })
      .concat((function () { var p = followPet(), F = G.petF; return p && F ? [{ x0: F.x - 14, x1: F.x + 14, y0: A.FLOOR_Y - 18, y1: A.FLOOR_Y + 14, tip: { text: '🐾 ' + p.name + ' (ходит с тобой)', sub: 'нажми', x: F.x, y: A.FLOOR_Y - 20 }, fn: function () { petCard(p); } }] : []; })());
  }
  /* =====================================================================
     ШАГ 3 (ноябрь 2026): ⚖ СУД (случайное событие «Всё подряд») + ⛏ ПОБЕГ, 🎭 ЛЖЕЦ (монстр), 🎣 РЫБАЛКА (озеро у домика).
     ===================================================================== */
  function subjFloor() {   /* все вопросы текущего предмета одним «этажом» — для событий вне забега */
    var pool = [], byId = {}, texts = [];
    D.floors.forEach(function (f) { f.pool.forEach(function (q) { if (!byId[q.id]) { byId[q.id] = q; pool.push(q); } }); texts = texts.concat(f.texts || []); });
    return { pool: pool, byId: byId, texts: texts };
  }
  /* ---------- ⚖ СУД ---------- */
  var COURT_N = 6, BAIL = 60;
  var CHARGES = ['путает регистр с кэшем', 'считает, что цикл for — это вид кофе', 'выдал чужой ответ за свой', 'перепутал все варианты ответа', 'спал на лекции и храпел в такт', 'съел конспект соседа', 'утверждает, что ответ всегда «В»', 'перепутал Платона с Плутоном'];
  function courtStart(E) {
    var pets = myPets().filter(function (p) { return !p.jail; }), fol = followPet();
    E.def = fol || (pets.length ? pets[Math.floor(Math.random() * pets.length)] : null);
    E.defKind = E.def ? E.def.kind : newPetKind(); E.stray = !E.def;
    E.defName = E.def ? E.def.name : 'бездомный ' + A.PET_KINDS[E.defKind].name.toLowerCase();
    var big = ['goblin', 'skeleton', 'mushroom', 'angel', 'doc', 'knight', 'lizard', 'delf'].filter(function (k) { return A.MON[k] && A.MON[k].lm; }); if (!big.length) big = ['goblin']; E.proKey = G.lastMonKey && big.indexOf(G.lastMonKey) >= 0 ? G.lastMonKey : big[Math.floor(Math.random() * big.length)];   /* прокурор — монстр покрупнее */
    E.you = 0; E.pro = 0; E.n = 0; E.tug = 0; E.verdict = null;
    G.hero.x = A.COURT.hero; G.hero.dir = -1; E.gavelT = now() + 300; setTimeout(function () { sfx('gavel'); }, 300); setTimeout(function () { E.gavelT = now(); sfx('gavel'); }, 800);
    labels([ { text: '🐾 ' + E.defName, x: A.COURT.def, y: 172, color: '#9FE1CB' }]);
    setPanel('<div class="court-title">📜 ПОВЕСТКА В СУД!</div><p class="msg">Вместо монстров тебя вызвали в суд. Подзащитный — <b>' + esc(E.defName) + '</b>. Прокурор обвиняет его в том, что он ' + CHARGES[Math.floor(Math.random() * CHARGES.length)] + '!</p>' +
      '<p class="msg">Прокурор скажет <b>' + COURT_N + ' заявлений</b>: вопрос и ответ. Ответ бывает верный, а бывает неверный. Жми <b>«Соглашаюсь»</b> или <b>«ВОЗРАЖАЮ!»</b> — и выбери верный ответ. Без «материалов дела» — 2 очка, с ними — 1. Ошибка — 2 очка прокурору. Последнее заявление — <b>решающее</b> (×2). Набери больше прокурора — подзащитного оправдают.</p>',
      [btn('⚖ Начать заседание', 'primary', 'Enter', courtNext)]); autoFirst(9000);
  }
  function tugHtml(E) {
    var d = E.you - E.pro, pos = Math.max(4, Math.min(96, 50 + d * 6));
    return '<div class="tug-wrap"><div class="tug"><span class="tg-l">ВИНОВЕН</span><div class="tg-bar"><i style="left:' + pos + '%"></i></div><span class="tg-r">ОПРАВДАН</span></div><div class="tug-sc">Ты: <b>' + E.you + '</b> · Прокурор: <b>' + E.pro + '</b></div></div>';
  }
  function courtNext() {
    var E = G.ev; if (E.n >= COURT_N) return courtVerdict();
    var last = E.n === COURT_N - 1, q = null;
    if (last) { var errs = D.errIds(D.subj).map(function (id) { return E.f.byId[id]; }).filter(function (x) { return evOk(x) && !E.used[x.id]; }); if (errs.length) { q = errs[0]; E.used[q.id] = 1; } }
    if (!q) q = evPick(1)[0]; if (!q) return courtVerdict();
    var ri = q.opts.findIndex(function (o) { return o.right; }), wr = q.opts.map(function (_, i) { return i; }).filter(function (i) { return i !== ri; });
    var truth = Math.random() < 0.5, shown = truth ? ri : wr[Math.floor(Math.random() * wr.length)];
    var S2 = E.st = { q: q, shown: shown, truth: truth, file: false, assisted: false, mult: last ? 2 : 1, done: false, wasErr: D.isErr(q.id) };
    E.pointT = now(); E.look = 'pro'; E.proT = 0; setTimeout(function () { if (G.ev === E && E.st === S2 && !S2.done) floater(pick(['Виновен! Я докажу!', 'Слушайте внимательно…', 'Это же очевидно!', 'Возразить нечего, а?', 'Факты — упрямая вещь!']), A.COURT.pro + 30, 84, '#F09595'); }, 400);
    E.fileOpen = false;
    var hasBook = D.floors.some(function (f) { return f.texts && f.texts.length; });
    setPanel(tugHtml(E) + '<div class="row ev-head"><span class="tag gold">⚖ Заявление ' + (E.n + 1) + ' из ' + COURT_N + (last ? ' · РЕШАЮЩЕЕ ×2' : '') + '</span><span class="grow"></span>' +
      '<button class="btn ghost sm" data-ctr>🌐 Перевод</button>' + (hasBook ? '<button class="btn ghost sm" data-cfile title="Раздел лекции по этому вопросу. Тогда за верный ответ — 1 очко вместо 2">📂 Материалы дела</button>' : '') + '<button class="btn ghost sm" data-cggl>🔎 Загуглить</button></div>' +
      '<div class="claim"><span class="who">😈 Прокурор:</span><div class="cq">«' + D.md(q.q) + '»</div>' + (q.img ? '<div class="qimg"><img src="' + esc(q.img) + '" alt=""></div>' : '') + '<div class="ca">Ответ: <b>' + D.md(q.opts[shown].t) + '</b></div></div>' +
      '<div class="row court-btns"><button class="btn ghost big" data-agree>✋ Соглашаюсь</button><button class="btn danger big" data-obj>☝ ВОЗРАЖАЮ!</button></div><div id="evAfter"></div>');
    G.buttons = [];
    var ctr = panel.querySelector('[data-ctr]'); ctr.onclick = function () { var b = this; if (b.classList.contains('on')) { trHide(panel); b.classList.remove('on'); return; } b.disabled = true; trShow(q, panel, function () { return G.ev === E && E.st === S2; }).then(function (ok) { b.disabled = false; if (!ok) return; b.classList.add('on'); X.trQuestion(q, S.cfg.trLang || 'ru').then(function (d) { var t = d.o && d.o[shown], ca = panel.querySelector('.ca'); if (ca && t && t !== q.opts[shown].t && !X.isCodeLike(q.opts[shown].t) && !ca.querySelector('.o-tr')) ca.insertAdjacentHTML('beforeend', '<small class="o-tr">' + D.md(t) + '</small>'); }); }); };
    if (D.subjId === 'cpp' && cppTrOn()) ctr.click();
    var cf = panel.querySelector('[data-cfile]'); if (cf) cf.onclick = function () { S2.file = true; E.fileOpen = true; openBookFor(q); };
    panel.querySelector('[data-cggl]').onclick = function () { if (!S2.done) { S2.assisted = true; this.classList.add('used'); } window.open('https://www.google.com/search?udm=50&q=' + encodeURIComponent(aiPrompt(q, floorOfQ(q), S2.done)), '_blank', 'noopener'); };
    panel.querySelector('[data-agree]').onclick = function () { courtJudge(S2.truth, false); };
    panel.querySelector('[data-obj]').onclick = function () {
      if (S2.done) return; objection();
      if (S2.truth) return courtJudge(false, true);
      /* возразил — выбери, какой ответ верный */
      var order = q.opts.map(function (_, i) { return i; }).sort(function () { return Math.random() - 0.5; });
      panel.querySelector('.court-btns').outerHTML = '<p class="hint"><b>Возражаю, ведь ответ — …</b> выбери верный:</p><div class="opts">' + order.map(function (oi, n) { return '<button class="opt" data-o="' + oi + '"><span class="n">' + (n + 1) + '</span><span>' + D.md(q.opts[oi].t) + '</span></button>'; }).join('') + '</div>';
      panel.querySelectorAll('.opt').forEach(function (b) { b.onclick = function () { var oi = +b.getAttribute('data-o'); panel.querySelectorAll('.opt').forEach(function (x) { var k = +x.getAttribute('data-o'); x.disabled = true; if (q.opts[k].right) x.classList.add('right'); else if (k === oi) x.classList.add('wrong'); }); courtJudge(!!q.opts[oi].right, true, oi); }; });
    };
  }
  function objection() {
    if (G.ev) G.ev.objT = now(); var cw = $('sceneWrap'); cw.classList.remove('zoomhit'); void cw.offsetWidth; cw.classList.add('zoomhit');
    var el = document.createElement('div'); el.className = 'objection'; el.textContent = 'ВОЗРАЖАЮ!'; $('floaters').appendChild(el); setTimeout(function () { el.remove(); }, 1500);
    var sw = $('sceneWrap'); sw.classList.remove('rage'); void sw.offsetWidth; sw.classList.add('rage'); sfx('objection');
  }
  function courtJudge(ok, objected, oi) {
    var E = G.ev, S2 = E.st, q = S2.q; if (S2.done) return; S2.done = true; E.look = 'hero';
    setTimeout(function () { floater(ok ? pick(['Н-не может быть…', 'Кхм… протестую…', 'Это… случайность!']) : pick(['ХА-ХА! Попался!', 'Я же говорил!', 'Виновен, виновен!']), A.COURT.pro + 30, 66, ok ? '#85B7EB' : '#F09595'); }, 300);
    D.record(q.id, ok, S2.assisted); D.persist();
    var pts = (S2.file ? 1 : 2) * S2.mult;
    if (ok) { E.you += pts; E.right++; E.proMood = -1; E.jury = 1; sfx('ok'); }
    else { E.pro += 2 * S2.mult; E.wrong++; E.proMood = 1; E.jury = -1; E.gavelT = now(); sfx('gavel'); }
    E.proT = now(); E.juryT = now(); E.tug = E.you - E.pro; E.n++;
    var cb = panel.querySelector('.court-btns'); if (cb) cb.remove();
    var right = rightText(q), msg;
    if (ok && objected) msg = '☝ «Возражаю, ведь ответ — ' + right + '!» Прокурор вспотел и пятится. <b>+' + pts + '</b>';
    else if (ok) msg = '✋ Ты согласился — и это правда. Присяжные кивают. <b>+' + pts + '</b>';
    else if (objected && S2.truth) msg = '🔨 «Протест отклонён!» Прокурор говорил правду: ответ — ' + right + '. Прокурору <b>+' + 2 * S2.mult + '</b>.';
    else if (objected) msg = '🔨 Возражение верное, но ответ ты выбрал неправильно. Правильно: ' + right + '. Прокурору <b>+' + 2 * S2.mult + '</b>.';
    else msg = '🔨 Ты согласился с неправдой! Правильно: ' + right + '. Прокурор злорадствует: <b>+' + 2 * S2.mult + '</b>.';
    var aft = $('evAfter');
    aft.innerHTML = '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + msg + (ok ? '' : ' 📕 Книга — на полку ошибок.') + '</div><div class="row"><button class="btn ghost sm" data-evex>📖 Объясни</button>' + (tryOk(q) ? '<button class="btn ghost sm" data-evtry>🧪 Попробовать</button>' : '') + '</div>';
    aft.querySelector('[data-evex]').onclick = function () { openExplain(q); }; wireEvTry(aft, q);
    if (ok && !S2.assisted && S2.wasErr) evKnowBox(q, aft);
    var tg = panel.querySelector('.tug-wrap'); if (tg) { tg.outerHTML = tugHtml(E); }
    evButtons(aft, [btn(E.n >= COURT_N ? '⚖ Выслушать приговор' : 'Следующее заявление', 'primary', 'Enter', courtNext)]);
  }
  function courtVerdict() {
    var E = G.ev, free = E.you > E.pro; E.verdict = free ? 'free' : 'jail'; E.vT = now(); E.gavelT = now(); sfx('gavel'); setTimeout(function () { sfx(free ? 'win' : 'wawa'); }, 400);
    labels([]);
    if (free) {
      var L = X.loot('chest'); if (E.def) { /* оправданный питомец рад */ }
      setPanel('<div class="court-title ok">🔨 ОПРАВДАН!</div>' + tugHtml(E) + '<p class="msg">Суд признал <b>' + esc(E.defName) + '</b> невиновным! Конфетти, присяжные аплодируют, прокурор уходит ни с чем. Награда — сундук.</p>' + lootHtml(L));
      if (E.stray) { panel.insertAdjacentHTML('beforeend', '<p class="hint">Бездомный питомец так обрадовался, что пошёл за тобой!</p>'); return evButtons(panel, [btn('🐾 Забрать его', 'primary', 'Enter', function () { petRescue(courtDone, E.defKind); })]); }
      return evButtons(panel, [btn('▶ Дальше', 'primary', 'Enter', courtDone)]);
    }
    if (E.def) { E.def.jail = true; if (S.petFollow && S.petFollow[D.subjId] === E.def.id) { S.petFollow[D.subjId] = null; G.petF = null; } D.persist(); }
    setPanel('<div class="court-title bad">🔨 ВИНОВЕН!</div>' + tugHtml(E) + '<p class="msg">Сверху с грохотом падает решётка. Стражники уводят <b>' + esc(E.defName) + '</b> в тюрьму' + (E.def ? ' — в библиотеке на его месте теперь пусто' : '') + '.</p>' +
      '<p class="msg">Можно устроить <b>побег</b>: подкоп, нужно <b>' + A.ESC_STEPS + ' верных ответов</b> (ошибки не мешают). ' + (E.def ? 'Или заплатить <b>залог ' + BAIL + ' IQ</b>.' : '') + '</p>');
    var bs = [btn('⛏ Устроить побег', 'primary', 'Enter', function () { startEscape(E.def, E.defKind, E.stray, true); })];
    if (E.def && S.iq >= BAIL) bs.push(btn('💰 Залог ' + BAIL + ' IQ', 'ghost', null, function () { S.iq -= BAIL; E.def.jail = false; D.persist(); hud(); sfx('chest'); toast('💰 ' + E.def.name + ' на свободе!', '#9FE1CB'); courtDone(); }));
    bs.push(btn(E.def ? 'Потом (освободить можно в библиотеке)' : 'Оставить', 'ghost', null, courtDone));
    evButtons(panel, bs);
  }
  function courtDone() { if (G.ev && G.ev.sid) evNext(); else { G.ev = null; go('path'); } }
  /* ---------- ⛏ ПОБЕГ: подкоп, 5 верных ответов ---------- */
  function startEscape(def, kind, stray, fromCourt) {
    var prev = G.ev, sid = prev && prev.sid, cid = prev && prev.cid;
    G.ev = { kind: 'escape', sid: fromCourt ? sid : null, cid: cid, f: prev && prev.f ? prev.f : subjFloor(), used: {}, right: 0, wrong: 0, t0: now(), def: def, defKind: kind || (def && def.kind), stray: !!stray, dug: 0 };
    go('event');
  }
  function escapeStart(E) {
    G.hero.x = -300; labels([{ text: '🔒 Тюрьма', x: 90, y: 6, color: '#F09595' }, { text: '🚪 Свобода', x: 420, y: 52, color: '#9FE1CB' }]);
    var nm = E.def ? E.def.name : 'бездомный ' + A.PET_KINDS[E.defKind].name.toLowerCase();
    setPanel('<div class="qtext">⛏ Побег из тюрьмы</div><p class="msg">Ночь. <b>' + esc(nm) + '</b> роет подкоп из камеры. Каждый <b>верный ответ</b> — шаг тоннеля, нужно <b>' + A.ESC_STEPS + '</b>. Ошибся — не страшно: земля осыпалась, копай дальше (вопрос уйдёт на полку ошибок).</p>',
      [btn('⛏ Копать', 'primary', 'Enter', escapeAsk)]); autoFirst('read');
  }
  function escapeAsk() {
    var E = G.ev, q = evPick(1)[0]; if (!q) return escapeWin();
    evAsk(q, {
      title: '⛏ Подкоп · ' + E.dug + ' из ' + A.ESC_STEPS,
      verdict: function (ok) { return ok ? '⛏ Ещё шаг тоннеля!' : '🪨 Земля осыпалась — но копать можно дальше.'; },
      done: function (ok, first, aft) {
        if (ok) { E.dug++; E.digT = now(); sfx('thud'); }
        if (E.dug >= A.ESC_STEPS) return evButtons(aft, [btn('🌙 Вылезти на свободу', 'primary', 'Enter', escapeWin)]);
        evButtons(aft, [btn('⛏ Копать дальше', 'primary', 'Enter', escapeAsk)]);
      }
    });
  }
  function escapeWin() {
    var E = G.ev; E.free = true; E.freeT = now(); sfx('win'); labels([]);
    var done = function () { if (E.sid) { G.ev = { sid: E.sid, cid: E.cid }; evNext(); } else { G.ev = null; go('path'); } };
    if (E.def) { E.def.jail = false; D.persist(); }
    setPanel('<div class="court-title ok">🌙 СВОБОДА!</div><p class="msg">' + (E.def ? '<b>' + esc(E.def.name) + '</b> вылез из-под земли, отряхнулся и бежит домой — в библиотеку.' : 'Бездомный питомец выбрался — и решил остаться с тобой!') + '</p>');
    setTimeout(function () { if (G.ev !== E) return; if (E.stray) evButtons(panel, [btn('🐾 Забрать его', 'primary', 'Enter', function () { petRescue(done, E.defKind); })]); else evButtons(panel, [btn('▶ Дальше', 'primary', 'Enter', done)]); }, 2400);
  }
  function jailHtml() {
    var j = myPets().filter(function (p) { return p.jail; }); if (!j.length) return '';
    return '<div class="jail-row">🔒 В тюрьме: ' + j.map(function (p, i) { return '<b>' + esc(p.name) + '</b> <button class="btn ghost sm" data-jesc="' + i + '">⛏ Побег</button>' + (S.iq >= BAIL ? '<button class="btn ghost sm" data-jbail="' + i + '">💰 Залог ' + BAIL + ' IQ</button>' : ''); }).join(' · ') + '</div>';
  }
  function wireJail() {
    var j = myPets().filter(function (p) { return p.jail; });
    panel.querySelectorAll('[data-jesc]').forEach(function (b) { b.onclick = function () { var p = j[+b.getAttribute('data-jesc')]; G.ev = null; startEscape(p, p.kind, false, false); }; });
    panel.querySelectorAll('[data-jbail]').forEach(function (b) { b.onclick = function () { var p = j[+b.getAttribute('data-jbail')]; S.iq -= BAIL; p.jail = false; D.persist(); hud(); sfx('chest'); enterLib(); }; });
  }

  /* ---------- 🎭 ЛЖЕЦ: 4 утверждения «вопрос — ответ», одно ложное ---------- */
  var LIAR_CHANCE = 0.035;   /* очень редко (просьба автора, ноябрь 2026) */
  function askLiar(head, it) {
    var R = G.room, q = R.f.byId[it.id]; R.q = q; R.liarOn = true; R.recent.push(q.id); if (R.recent.length > 6) R.recent.shift();
    var ri = q.opts.findIndex(function (o) { return o.right; }), wr = q.opts.map(function (_, i) { return i; }).filter(function (i) { return i !== ri; });
    var lie = { q: q, a: q.opts[wr[Math.floor(Math.random() * wr.length)]].t, lie: true };
    var others = R.f.pool.filter(function (x) { return x.id !== q.id && evOk(x) && x.q.length < 260; }).sort(function () { return Math.random() - 0.5; }).slice(0, 3)
      .map(function (x) { return { q: x, a: x.opts.filter(function (o) { return o.right; })[0].t }; });
    var all = others.concat([lie]).sort(function () { return Math.random() - 0.5; }); R.liar = all;
    var hasBook = R.f.texts && R.f.texts.length;
    setPanel(head + '<div class="qtext">🎭 «Я скажу четыре вещи. Одна из них — ложь. Найдёшь?»</div>' +
      '<div class="opts stmts">' + all.map(function (s, i) { return '<button class="opt stmt" data-s="' + i + '"><span class="n">' + (i + 1) + '</span><span><span class="sq">' + D.md(s.q.q) + '</span><span class="sa">→ ' + D.md(s.a) + '</span></span></button>'; }).join('') + '</div>' +
      '<div class="qlinks">' + (hasBook ? '<button class="book-btn" data-ql="book">📖 Открыть книгу <small>проверить по лекции</small></button>' : '') + '' + noteBtn(q) + '</div>' + noteBlock(q));
    var lnb = panel.querySelector('[data-note]'); if (lnb) lnb.onclick = function () { openNote(q); };
    var bk = panel.querySelector('[data-ql="book"]'); if (bk) bk.onclick = openBookRoom;
    bubbleAt('<b>Найди мою ложь…</b> <small>одно из утверждений внизу — неправда</small>', R.mon, 'q');
    panel.querySelectorAll('.stmt').forEach(function (b) { b.onclick = function () { liarPick(+b.getAttribute('data-s')); }; });
    var tb = panel.querySelector('[data-ico="tr"]'); if (tb) tb.onclick = function () { liarTr(R, tb); };
    if (D.subjId === 'cpp' && (cppTrOn() || S.cfg.autoTr) && tb) liarTr(R, tb);
    G.buttons = [];
  }
  /* перевод у Лжеца: под каждым утверждением — перевод вопроса и ответа (код не трогаем) */
  function liarTr(R, tb) {
    if (tb.classList.contains('on')) { panel.querySelectorAll('.stmts .o-tr').forEach(function (e) { e.remove(); }); tb.classList.remove('on'); return; }
    tb.classList.add('busy');
    var lang = S.cfg.trLang || 'ru';
    Promise.all(R.liar.map(function (s) { return X.trQuestion(s.q, lang).catch(function () { return null; }); })).then(function (all) {
      tb.classList.remove('busy'); if (G.room !== R) return;
      var any = false;
      all.forEach(function (d, i) {
        if (!d) return; var s = R.liar[i], b = panel.querySelector('.stmt[data-s="' + i + '"]'); if (!b || b.querySelector('.o-tr')) return;
        var prose = s.q.q.replace(/```[\s\S]*?```/g, ' ').trim(), tq = String(d.q || '').replace(/```[\s\S]*?```/g, ' ').replace(/\n{2,}/g, '\n').trim();
        var ai = s.q.opts.findIndex(function (o) { return o.t === s.a; }), ta = ai >= 0 && d.o ? d.o[ai] : '';
        var h = (tq && tq !== prose ? '<small class="o-tr">🌐 ' + D.md(tq) + '</small>' : '') + (ta && ta !== s.a && !X.isCodeLike(s.a) ? '<small class="o-tr">→ ' + D.md(ta) + '</small>' : '');
        if (h) { any = true; b.lastElementChild.insertAdjacentHTML('beforeend', h); }
      });
      if (any) tb.classList.add('on'); else floater('Тут уже всё по-русски', 240, 60, '#9FE1CB');
    });
  }
  function liarPick(i) {
    var R = G.room, q = R.q; if (R.answered) return; R.answered = true;
    var ok = !!R.liar[i].lie, li = R.liar.findIndex(function (s) { return s.lie; });
    D.record(q.id, ok, R.assisted); G.sessAns = (G.sessAns || 0) + 1;
    panel.querySelectorAll('.stmt').forEach(function (b) { var k = +b.getAttribute('data-s'); b.disabled = true; if (k === li) b.classList.add(ok ? 'right' : 'lie'); else if (k === i) b.classList.add('wrong'); });
    if (!ok && !R.mistakes.some(function (x) { return x.md === q.q; })) R.mistakes.push({ q: shortQ(q.q), md: q.q, a: D.strip(D.md((q.opts.filter(function (o) { return o.right; })[0] || {}).t || '')) });
    panel.querySelector('.stmts').insertAdjacentHTML('afterend', '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? '🎭 Маска слетела! Это и была ложь. На самом деле: <b>' + rightText(q) + '</b>.' : '🎭 Это была правда! Ложь — утверждение ' + (li + 1) + '. На самом деле: <b>' + rightText(q) + '</b>. 📕 Книга — на полку ошибок.') + '</div>');
    resolve(ok, 1, 'q');
  }

  /* табличка «🏠 Домой» у озера: столбик со стрелкой — нажми, и ты в домике */
  /* холл: висячая табличка «⬆ ДОМОЙ» над лестницей наверх, между дверями C++ и Философии */
  var HS = { x: 244, y: 22 };
  function hallSign(c, t) {
    var x = HS.x, y = HS.y, sw = Math.sin(t / 900) * 0.04;
    c.strokeStyle = '#6b5a44'; c.lineWidth = 1; c.beginPath(); c.moveTo(x - 20, 0); c.lineTo(x - 20, y); c.moveTo(x + 20, 0); c.lineTo(x + 20, y); c.stroke();
    c.save(); c.translate(x, y); c.rotate(sw);
    c.fillStyle = '#3a2412'; c.fillRect(-32, -1, 64, 24); c.fillStyle = '#9a6a3a'; c.fillRect(-30, 1, 60, 20); c.fillStyle = '#c08a50'; c.fillRect(-30, 1, 60, 2);
    c.fillStyle = '#fff6dc'; c.font = 'bold 10px system-ui,sans-serif'; c.textAlign = 'center'; c.fillText('ДОМОЙ', 5, 15); c.beginPath(); c.moveTo(-23, 15); c.lineTo(-18, 6); c.lineTo(-13, 15); c.closePath(); c.fill(); c.fillRect(-19.5, 13, 3, 4);
    c.restore();
    var g2 = 0.5 + 0.5 * Math.sin(t / 500); c.fillStyle = 'rgba(250,199,117,' + (0.08 + g2 * 0.14).toFixed(2) + ')'; c.fillRect(x - 34, y - 3, 68, 28);
  }
  function homeSign(c, t) {
    var x = 34, y = A.FLOOR_Y + 8, sw = Math.sin(t / 1100) * 0.03;
    c.fillStyle = '#4a3018'; c.fillRect(x - 2, y - 58, 5, 58);
    c.save(); c.translate(x, y - 52); c.rotate(sw);
    c.fillStyle = '#9a6a3a'; c.beginPath(); c.moveTo(-26, 0); c.lineTo(20, 0); c.lineTo(28, 9); c.lineTo(20, 18); c.lineTo(-26, 18); c.closePath(); c.fill();
    c.fillStyle = '#c08a50'; c.fillRect(-26, 0, 46, 2); c.fillStyle = '#5a3a1e'; c.fillRect(-26, 16, 46, 2);
    c.fillStyle = '#fff6dc'; c.font = 'bold 9px system-ui,sans-serif'; c.textAlign = 'center'; c.fillText('ДОМОЙ', 0, 12);
    c.restore();
    c.fillStyle = '#f2e0b0'; c.fillRect(x - 12, y - 30, 22, 2);   /* перекладина */
    var g = 0.5 + 0.5 * Math.sin(t / 500); c.fillStyle = 'rgba(250,199,117,' + (0.15 + g * 0.2).toFixed(2) + ')'; c.fillRect(x - 28, y - 54, 58, 22);
  }
  /* люк в подвал (лабы за компьютером) — на полу библиотеки у C++ и Архитектуры */
  var HATCH = { x: 300, y: A.FLOOR_Y + 14, w: 56, h: 24 };
  function libHatch(c, t) {
    if (!(window.PR && PR.has(D.subjId))) return;
    var H = HATCH, hv = G.lib && G.lib.hover && G.lib.hover.hatch;
    c.fillStyle = '#1a120c'; c.fillRect(H.x - 2, H.y - 2, H.w + 4, H.h + 4);
    c.fillStyle = hv ? '#7a5634' : '#5e4026'; c.fillRect(H.x, H.y, H.w, H.h);
    for (var i = 1; i < 4; i++) { c.fillStyle = '#4a3220'; c.fillRect(H.x, H.y + i * 6, H.w, 1); }
    c.fillStyle = '#9a9aa2'; c.fillRect(H.x + 4, H.y + 3, 6, H.h - 6); c.fillRect(H.x + H.w - 10, H.y + 3, 6, H.h - 6);   /* петли */
    c.fillStyle = '#c9a24a'; c.fillRect(H.x + H.w / 2 - 6, H.y + H.h / 2 - 2, 12, 4);   /* кольцо */
    var g = 0.5 + 0.5 * Math.sin(t / 420); c.fillStyle = 'rgba(120,200,255,' + (0.10 + g * 0.18).toFixed(2) + ')'; c.fillRect(H.x, H.y + H.h - 3, H.w, 3);   /* свет монитора снизу */
    if (hv) { c.strokeStyle = '#FAC775'; c.lineWidth = 2; c.strokeRect(H.x - 3, H.y - 3, H.w + 6, H.h + 6); }
  }
  /* ---------- 🎣 РЫБАЛКА: озеро у домика ---------- */
  var FISH = { carp: 'Карась', perch: 'Окунь', pike: 'Щука', roach: 'Плотва', gold: 'Золотая рыбка ⭐', ghost: 'Рыба-призрак' };
  /* табличка «к озеру» на стене домика: доска с удочкой и рыбкой */
  function lakeSign(c, t) {
    var x = 430, y = 92, sw = Math.sin(t / 900) * 0.04;
    c.save(); c.translate(x + 20, y); c.rotate(sw);
    c.fillStyle = '#5a3a1e'; c.fillRect(-1, -8, 2, 8);
    c.fillStyle = '#8a5a2e'; c.fillRect(-22, 0, 44, 30); c.fillStyle = '#b07a44'; c.fillRect(-22, 0, 44, 2); c.fillStyle = '#5a3a1e'; c.fillRect(-22, 28, 44, 2);
    c.strokeStyle = '#3a2412'; c.lineWidth = 2; c.beginPath(); c.moveTo(-16, 24); c.lineTo(4, 6); c.stroke();
    c.strokeStyle = 'rgba(240,240,240,.8)'; c.lineWidth = 1; c.beginPath(); c.moveTo(4, 6); c.lineTo(8, 16); c.stroke();
    if (A.fishSprite) A.fishSprite(c, 'carp', 12, 19, false, 1);
    c.restore();
  }
  function toLake() { walkTo(470, function () { go('lake'); }); }
  function enterLake() {
    show(true); where('🎣 Озеро · рыбалка'); G.hero.x = A.LAKE.pier; G.hero.dir = 1;
    G.ev = { kind: 'fish', state: 'idle', used: {}, right: 0, wrong: 0, f: null, rod: null, t0: now() };
    labels([{ text: '🧰 Удочки', x: 151, y: A.FLOOR_Y - 46, color: '#FAC775' }]);
    lakeIdle('<div class="qtext">🎣 Озеро</div><p class="msg">Тихо, квакают лягушки, над водой туман. Возьми в сундуке <b>удочку</b> — каждая удочка это тема любого предмета. Садись и лови: клюёт — вопрос. Верно — рыба твоя, неверно — сорвалась. Пойманные рыбы плавают в садке.</p>');
  }
  function lakeIdle(lead) {
    var E = G.ev;
    setPanel((lead || '') + (E.rod ? '<p class="hint">Удочка: <b>' + esc(E.rod.label) + '</b></p>' : ''),
      (E.rod ? [btn('🎣 Закинуть', 'primary', 'Enter', lakeCast)] : []).concat([btn('🧰 ' + (E.rod ? 'Сменить удочку' : 'Выбрать удочку'), E.rod ? 'ghost' : 'primary', E.rod ? null : 'Enter', rodChest), btn('🪣 Садок', 'ghost', null, keepnet)]));
  }
  /* сундук с удочками: удочка = предмет; дальше вопросы вперемешку по всему предмету */
  function rodChest() {
    var subs = subjList();
    var h = '<header class="md-top"><b>🧰 Сундук с удочками</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body"><p class="hint">Выбери удочку — предмет. Клевать будут вопросы из всех его тем вперемешку.</p><div class="rods">' +
      subs.map(function (sj) { return '<button class="mode-card rod" data-rod="' + sj.id + '"><span class="mi">🎣</span><b>' + esc(sj.title) + '</b><span>вопросы всех тем вперемешку</span></button>'; }).join('') + '</div></div>';
    modal(h, function (el) {
      el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; });
      el.querySelectorAll('[data-rod]').forEach(function (b) { b.onclick = function () {
        var sid = b.getAttribute('data-rod'), sj = D.SUBJ[sid]; D.useSubject(sid);
        G.ev.f = sj.drill ? (function () { var f = sj.floors[sj.floors.length - 1], o = {}; f.pool.forEach(function (q) { o[q.id] = q; }); return { pool: f.pool, byId: o, texts: f.texts || [] }; })() : subjFloor();
        G.ev.used = {}; G.ev.rod = { sid: sid, label: sj.title }; closeModal(); sfx('ok'); lakeCast();
      }; });
    });
  }
  function lakeCast() {
    var E = G.ev; if (!E.rod) return rodChest();
    E.state = 'wait'; E.bite = false; E.snapT = 0; E.catchT = 0; E.floatX = 330 + Math.random() * 80; sfx('splash');
    var tok = E.tok = Math.random();
    setPanel('<p class="msg">🎣 Поплавок покачивается на воде… Жди поклёвку.</p><p class="hint">Удочка: <b>' + esc(E.rod.label) + '</b></p>', [btn('🧰 Сменить удочку', 'ghost', null, rodChest), btn('🪣 Садок', 'ghost', null, keepnet)]);
    setTimeout(function () {
      if (G.ev !== E || E.tok !== tok || G.scene !== 'lake') return;
      E.bite = true; E.state = 'bite'; sfx('bite');
      setPanel('<div class="court-title ok">🐟 КЛЮЁТ!</div>', [btn('🎣 Подсечь!', 'primary', 'Enter', lakeHook)]); autoFirst('quick');
    }, 1800 + Math.random() * 3500);
  }
  function lakeHook() {
    var E = G.ev, q = evPick(1)[0]; if (!q) return lakeIdle();
    var kind = D.isErr(q.id) ? 'ghost' : /⭐/.test(q.ex || '') ? 'gold' : ['carp', 'perch', 'pike', 'roach'][Math.floor(Math.random() * 4)];
    E.fishKind = kind;
    evAsk(q, {
      title: '🐟 На крючке: ' + (kind === 'gold' ? 'что-то золотое…' : kind === 'ghost' ? 'что-то призрачное…' : 'рыба'),
      verdict: function (ok) { return ok ? '🎣 Поймал: <b>' + FISH[kind] + '</b>!' : '💦 Леска дёрнулась — рыба сорвалась и ушла в глубину.'; },
      done: function (ok, first, aft) {
        E.bite = false; E.state = 'idle';
        if (ok) { E.catchT = now(); sfx('splash'); setTimeout(function () { sfx('chest'); }, 900); S.fish = S.fish || {}; var sid = E.rod.sid; (S.fish[sid] = S.fish[sid] || {})[kind] = (S.fish[sid][kind] || 0) + 1; S.iq += kind === 'gold' ? 6 : 2; D.persist(); hud(); }
        else { E.snapT = now(); sfx('splash'); }
        evButtons(aft, [btn('🎣 Закинуть снова', 'primary', 'Enter', lakeCast), btn('🪣 Садок', 'ghost', null, keepnet)]);
      }
    });
  }
  function keepnet() {
    var all = S.fish || {}, rows = Object.keys(all).map(function (sid) { var sj = D.SUBJ[sid]; return '<h4>' + esc(sj ? sj.title : sid) + '</h4><div class="fish-row">' + Object.keys(FISH).filter(function (k) { return all[sid][k]; }).map(function (k) { return '<span class="fish-it ' + k + '">🐟 ' + FISH[k] + ' × <b>' + all[sid][k] + '</b></span>'; }).join('') + '</div>'; }).join('');
    modal('<header class="md-top"><b>🪣 Садок</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body">' + (rows || '<p class="msg">Пока пусто — закинь удочку!</p>') + '<p class="hint">Золотая рыбка — вопрос из базы экзамена ⭐, рыба-призрак — вопрос с полки ошибок.</p></div>', function (el) { el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; }); });
  }
  /* =====================================================================
     ⚙ ВЫБОР ТЕМ для «Всё подряд» и 📝 МОИ ЗАПИСИ (ноябрь 2026)
     S.topicSel[предмет] = [номера тем] (нет — все темы). У ИКТ тем нет — выбора нет.
     S.notes[id вопроса] = { t: текст, at: время, sid: предмет } — запись своими словами; видна под вопросом
     и на полке «Мои записи» (кафедра со свечой в библиотеке), разложена по темам.
     ===================================================================== */
  function topicSel(sid) { S.topicSel = S.topicSel || {}; var a = S.topicSel[sid || D.subjId]; return Array.isArray(a) && a.length ? a : null; }
  function rangesText(a) {
    a = a.slice().sort(function (x, y) { return x - y; }); var out = [], s = a[0], p = a[0];
    for (var i = 1; i <= a.length; i++) { if (a[i] === p + 1) { p = a[i]; continue; } out.push(s === p ? String(s) : s + '–' + p); s = p = a[i]; }
    return out.join(', ');
  }
  function parseRanges(str, max) {
    var set = {};
    String(str || '').replace(/[–—]/g, '-').split(/[,;\s]+/).forEach(function (part) {
      var m = part.match(/^(\d+)(?:-(\d+))?$/); if (!m) return;
      var a = +m[1], b = m[2] ? +m[2] : a; if (a > b) { var t = a; a = b; b = t; }
      for (var k = a; k <= b && k <= max; k++) if (k >= 1) set[k] = 1;
    });
    return Object.keys(set).map(Number).sort(function (x, y) { return x - y; });
  }
  function topicSelText(sid) { var a = topicSel(sid); return a ? 'темы ' + rangesText(a) : 'все темы'; }
  function openTopicPick(sid, onDone) {
    var sj = D.SUBJ[sid]; if (!sj || sj.drill) return;
    var fl = sj.floors.filter(function (f) { return f.pool.length; }), cur = topicSel(sid), max = Math.max.apply(null, fl.map(function (f) { return f.n; }));
    var on = function (n) { return !cur || cur.indexOf(n) >= 0; };
    var h = '<header class="md-top"><b>⚙ Какие темы будут во «Всё подряд»</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body">' +
      '<p class="hint">Отметь темы галочками или впиши номера: <b>1, 3, 5-7</b>. Ничего не выбрано — значит все темы.</p>' +
      '<div class="row"><input id="tsRange" class="ts-range" placeholder="например: 1, 3, 5-7" value="' + (cur ? rangesText(cur).replace(/–/g, '-') : '') + '"><button class="btn ghost sm" data-all>Все</button><button class="btn ghost sm" data-none>Снять все</button></div>' +
      '<div class="ts-list">' + fl.map(function (f) { return '<label class="ts-it"><input type="checkbox" data-n="' + f.n + '"' + (on(f.n) ? ' checked' : '') + '><b>' + esc(shelfLabel(f)) + '</b><span>' + esc(f.title) + '</span><em>' + f.pool.length + '</em></label>'; }).join('') + '</div>' +
      '<p class="msg" id="tsInfo"></p><div class="row"><button class="btn primary" data-save>Сохранить</button><button class="btn ghost" data-close>Отмена</button></div></div>';
    modal(h, function (el) {
      el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; });
      var boxes = [].slice.call(el.querySelectorAll('[data-n]')), rng = el.querySelector('#tsRange');
      var picked = function () { return boxes.filter(function (b) { return b.checked; }).map(function (b) { return +b.getAttribute('data-n'); }); };
      var info = function () { var p = picked(), q = fl.filter(function (f) { return p.indexOf(f.n) >= 0; }).reduce(function (s, f) { return s + f.pool.length; }, 0); el.querySelector('#tsInfo').innerHTML = !p.length || p.length === fl.length ? 'Будут <b>все темы</b>.' : 'Выбрано: <b>темы ' + rangesText(p) + '</b> · вопросов: ' + q; };
      boxes.forEach(function (b) { b.onchange = function () { var p = picked(); rng.value = p.length && p.length < fl.length ? rangesText(p).replace(/–/g, '-') : ''; info(); }; });
      rng.oninput = function () { var p = parseRanges(rng.value, max); boxes.forEach(function (b) { b.checked = !p.length || p.indexOf(+b.getAttribute('data-n')) >= 0; }); info(); };
      el.querySelector('[data-all]').onclick = function () { boxes.forEach(function (b) { b.checked = true; }); rng.value = ''; info(); };
      el.querySelector('[data-none]').onclick = function () { boxes.forEach(function (b) { b.checked = false; }); rng.value = ''; info(); };
      var save = function () { var p = picked(); S.topicSel = S.topicSel || {}; S.topicSel[sid] = p.length && p.length < fl.length ? p : null; D.persist(); closeModal(); sfx('ok'); if (onDone) onDone(); };
      el.querySelector('[data-save]').onclick = save; G.modalEnter = save; info();
    });
  }

  /* ---------- 📝 записи ---------- */
  function noteOf(id) { return S.notes && S.notes[id]; }
  /* заметная кнопка записи: нет записи — «📝 Записать своими словами», есть — «✏ Моя запись» */
  function noteBtnLabel(q) { return noteOf(q.id) ? '✏ Моя запись <small>изменить</small>' : '📝 Записать <small>своими словами</small>'; }
  function noteBtn(q) { return '<button class="note-btn' + (noteOf(q.id) ? ' has' : '') + '" data-note title="Объясни своими словами — запись будет под этим вопросом и на полке «Мои записи»">' + noteBtnLabel(q) + '</button>'; }
  /* запись под вопросом свёрнута: «📝 Моя запись ▸» — нажми, чтобы развернуть; сама раскрывается, если долго думаешь */
  function noteBlock(q, open) { var n = q && noteOf(q.id); return n ? '<details class="my-note"' + (open ? ' open' : '') + '><summary>📝 Моя запись</summary><div class="nt-body">' + esc(n.t).replace(/\n/g, '<br>') + '</div></details>' : ''; }
  function openMyNote(drop) {   /* плавно развернуть запись и подъехать к ней */
    var d = panel.querySelector('details.my-note'); if (!d || d.open) return false;
    d.open = true; if (drop) { d.classList.add('drop'); setTimeout(function () { if (d.isConnected) d.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 350); }
    return true;
  }
  function refreshNote(q) {
    var nb = panel.querySelector('[data-note]'); if (nb) { nb.innerHTML = noteBtnLabel(q); nb.classList.toggle('has', !!noteOf(q.id)); nb.classList.remove('hot'); }
    var el = panel.querySelector('.my-note'), html = noteBlock(q, true);
    if (el) { if (html) el.outerHTML = html; else el.remove(); return; }
    if (!html) return; var anchor = panel.querySelector('.qimg') || panel.querySelector('.qtext'); if (anchor) anchor.insertAdjacentHTML('afterend', html);
  }
  function openNote(q, after) {
    var n = noteOf(q.id), answered = (G.room && G.room.q === q && G.room.answered) || (G.ev && G.ev.cur && G.ev.cur.q === q && G.ev.cur.done) || after;
    var h = '<header class="md-top"><b>📝 Моя запись</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body">' +
      srcBadge(q) + '<div class="ex-q">' + D.md(q.q) + '</div>' + (q.tr ? '<div class="ex-tr">🌐 ' + D.md(q.tr) + '</div>' : '') + (answered ? '<p class="ex-right"><b>Правильный ответ:</b> ' + rightText(q) + '</p>' : '<p class="hint">Ответ увидишь на полке «Мои записи» (кафедра со свечой в библиотеке) или после ответа.</p>') +
      '<p class="hint">Объясни своими словами — так запоминается лучше. Запись появится под этим вопросом каждый раз, когда он попадётся, и на полке «Мои записи».</p>' +
      '<textarea id="noteTxt" class="note-ta" rows="5" placeholder="Например: аксиология — от «аксиос» = ценность. Запомнить: ценность → аксио…">' + esc(n ? n.t : '') + '</textarea>' +
      '<p class="note-min" id="noteMin"></p>' +
      '<div class="row"><button class="btn primary" data-save>💾 Сохранить</button>' + (n ? '<button class="btn ghost" data-del>🗑 Удалить</button>' : '') + '<button class="btn ghost" data-close>Отмена</button></div></div>';
    modal(h, function (el) {
      el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; });
      var ta = el.querySelector('#noteTxt'), sv = el.querySelector('[data-save]'), mn = el.querySelector('#noteMin'); setTimeout(function () { ta.focus(); }, 50);
      /* защита от случайных записей: сохраняем только от 3 символов (пробелы не считаются) */
      var NOTE_MIN = 3, len = function () { return ta.value.replace(/\s+/g, '').length; };
      var check = function () { var k = len(); sv.disabled = k < NOTE_MIN; mn.textContent = k < NOTE_MIN ? (k ? 'Ещё ' + (NOTE_MIN - k) + ' — запись сохраняется от ' + NOTE_MIN + ' символов.' : 'Напиши хотя бы ' + NOTE_MIN + ' символа — чтобы случайное нажатие не попало в записи.') : ''; };
      ta.oninput = check; check();
      sv.onclick = function () {
        if (len() < NOTE_MIN) { check(); return; }
        var t = ta.value.trim(); S.notes = S.notes || {};
        S.notes[q.id] = { t: t, at: Date.now(), sid: D.subjId }; sfx('ok'); toast('📝 Запись сохранена', '#9FE1CB');
        D.persist(); closeModal(); refreshNote(q); if (after) after();
      };
      var dl = el.querySelector('[data-del]'); if (dl) dl.onclick = function () { delete S.notes[q.id]; D.persist(); closeModal(); refreshNote(q); if (after) after(); };
    });
  }
  /* полка «Мои записи»: вопрос, ответ и запись — по темам, с поиском */
  function notesList(sid) {
    var out = [], notes = S.notes || {}, sj = D.SUBJ[sid];
    Object.keys(notes).forEach(function (id) {
      var n = notes[id]; if (n.sid && n.sid !== sid) return;
      var f = null, q = null; (sj ? sj.floors : []).forEach(function (fl) { if (!q && fl.byId && fl.byId[id]) { q = fl.byId[id]; f = fl; } });
      if (q) out.push({ id: id, q: q, f: f, n: n });
    });
    return out;
  }
  function openNotes(filter) {
    var sid = D.subjId, list = notesList(sid), groups = {};
    list.forEach(function (x) { (groups[x.f.n] = groups[x.f.n] || []).push(x); });
    var keys = Object.keys(groups).map(Number).sort(function (a, b) { return a - b; }), fq = String(filter || '').toLowerCase();
    var h = '<header class="md-top"><b>📝 Мои записи · ' + esc(subjTitle()) + '</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body">' +
      (list.length ? '<div class="row"><input id="ntFind" class="ts-range" placeholder="🔎 Поиск по записям и вопросам" value="' + esc(filter || '') + '"></div>' +
        '<div class="nt-tabs">' + keys.map(function (k) { var f = groups[k][0].f; return '<button class="lchip" data-jump="' + k + '"><span>' + esc(shelfLabel(f)) + '</span><b>' + groups[k].length + '</b></button>'; }).join('') + '</div>' : '<p class="msg">Пока записей нет. Во время вопроса нажми <b>«📝 Запись»</b> и объясни своими словами — запись появится здесь, по темам.</p>');
    keys.forEach(function (k) {
      var items = groups[k].filter(function (x) { return !fq || (x.q.q + ' ' + x.n.t).toLowerCase().indexOf(fq) >= 0; }); if (!items.length) return;
      var f = items[0].f;
      h += '<h3 class="nt-h" id="nt-' + k + '">' + esc(shelfLabel(f)) + ' · ' + esc(f.title) + '</h3>' + items.sort(function (a, b) { return b.n.at - a.n.at; }).map(function (x) {
        return '<div class="nt-it"><div class="ex-q">' + D.md(x.q.q) + '</div><p class="ex-right"><b>Ответ:</b> ' + rightText(x.q) + '</p><div class="my-note"><b>📝 Моя запись:</b> ' + esc(x.n.t).replace(/\n/g, '<br>') + '</div>' +
          '<div class="row"><button class="btn ghost sm" data-edit="' + x.id + '">✏ Изменить</button><button class="btn ghost sm" data-ex="' + x.id + '">📖 Объясни</button><button class="btn ghost sm" data-delnt="' + x.id + '">🗑 Удалить</button></div></div>';
      }).join('');
    });
    h += '</div>';
    modal(h, function (el) {
      el.querySelector('.md-wrap').classList.add('notes-md');
      el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; });
      var find = el.querySelector('#ntFind'); if (find) { find.oninput = function () { clearTimeout(G.ntT); var v = find.value; G.ntT = setTimeout(function () { openNotes(v); var f2 = $('ntFind'); if (f2) { f2.focus(); f2.setSelectionRange(v.length, v.length); } }, 250); }; }
      el.querySelectorAll('[data-jump]').forEach(function (b) { b.onclick = function () { var t = el.querySelector('#nt-' + b.getAttribute('data-jump')); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
      var byId = {}; list.forEach(function (x) { byId[x.id] = x; });
      el.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { var x = byId[b.getAttribute('data-edit')]; closeModal(); openNote(x.q, function () { openNotes(filter); }); }; });
      el.querySelectorAll('[data-ex]').forEach(function (b) { b.onclick = function () { var x = byId[b.getAttribute('data-ex')]; closeModal(); openExplain(x.q); }; });
      el.querySelectorAll('[data-delnt]').forEach(function (b) { b.onclick = function () { delete S.notes[b.getAttribute('data-delnt')]; D.persist(); openNotes(filter); if (G.scene === 'path') enterLib(); }; });
    });
  }
  /* ---------- ПУТЬ C++ (как ветка Duolingo) ---------- */
  var UNITS = [[1, 3, 'Раздел 1 · к РК1', 'Основы: алгоритмы, операции, ветвления'], [4, 6, 'Раздел 2 · к РК1', 'Циклы, массивы, функции, строки'], [7, 9, 'Раздел 3 · к РК2', 'ООП: принципы, классы, среда C++ Builder'], [10, 12, 'Раздел 4 · к РК2', 'Формы, события, иерархия классов'], [13, 15, 'Раздел 5 · к экзамену', 'Конструкторы, свойства, компоненты'], [16, 16, 'Финал', 'Смешанные сложные вопросы по всему курсу'], [17, 17, 'Практика', 'Пишем код: задания по темам, по порядку']];
  function floorMastery(f) { return D.mastery(f.pool.map(function (q) { return q.id; })); }
  function poolIds(f) { return f.practice ? f.tasks.map(function (t) { return t.id; }) : f.pool.map(function (q) { return q.id; }); }
  function rq(r) { return r.qs.length || !r.tasks ? r.qs : r.tasks; }   /* вопросы комнаты; в «Практике» — её задания */
  function statLine(st) { return 'увидено ' + st.seen + ' / ' + st.total + (st.bad ? ' · <b class="bad">к повтору: ' + st.bad + '</b>' : ''); }
  var UNITS_ARCH = [[1, 5, 'РК1 · темы 1–5', 'Числа в памяти, IEEE 754, логика, Карно, комбинационные схемы'], [6, 8, 'РК2 · темы 6–8', 'Триггеры, счётчики, процессор и система команд'], [16, 16, 'Лабораторные', 'Программа Electronics Workbench (EWB)']];
  function enterPath() {
    var arch = !!D.subj.syll;
    show(false); where('Подземелье · ' + subjTitle());
    var cur = S.at && (S.at.s || 'cpp') === D.subjId ? S.at.f : 1, h = '<div class="path-head"><h1>Подземелье: ' + esc(subjTitle()) + '</h1><span class="tag teal">все ' + (arch ? 'темы' : 'этажи') + ' открыты</span></div><p class="hallnote">' + (D.subj.drill ? 'Дверь = уровень.' : arch ? 'Дверь = тема силлабуса.' : 'Дверь = лекция.') + ' Нажми на дверь, чтобы войти. Полоска — сколько освоено, золотая медаль ✓ — пройдено начисто.</p>';
/* повторение РК: самые слабые вопросы всех тем РК — в одной комнате */    if (!D.subj.drill) h += '<div class="rep-row"><span>🔁 Повторение — ' + REP_N + ' самых слабых вопросов в одной комнате:</span>' + [0].map(function (k) { var nb = repWeak(k); return '<button class="btn ' + (nb ? 'primary' : 'ghost') + '" data-rep="' + k + '">' + (k ? 'РК' + k : 'Все темы') + (nb ? ' · ошибок ' + nb : '') + '</button>'; }).join('') + '</div>';
    var rk = modeRk(); if (rk) h += '<div class="wave-msg">Режим РК' + rk + ': только темы этого рубежного контроля (' + esc(rangeText(modeFloors())) + '). <button class="btn ghost" data-allmode>Показать все темы</button></div>';
    (D.subj.units || (arch ? UNITS_ARCH : UNITS)).forEach(function (u, ui) {
      if (!D.floors.some(function (f) { return f.n >= u[0] && f.n <= u[1] && (!rk || rkOf(f) === rk); })) return;
      h += '<div class="unit u' + (ui % 4 + 1) + '"><small>' + esc(u[2]) + '</small><b>' + esc(u[3]) + '</b></div><div class="doors">';
      D.floors.filter(function (f) { return f.n >= u[0] && f.n <= u[1] && (!rk || rkOf(f) === rk); }).forEach(function (f) {
        var m = floorMastery(f), st = D.stats(poolIds(f)), cls = m >= 85 ? 'm3' : m >= 50 ? 'm2' : m > 0 ? 'm1' : '';
        /* тема = дверь: номер на табличке, название, полоска освоения, ✓ за «начисто» */
        h += '<button class="tdoor' + (f.n === cur ? ' cur' : '') + (st.clean ? ' clean' : '') + '" data-f="' + f.n + '" title="' + esc(f.title) + '"><span class="td-arch"><span class="td-plate">' + (f.final ? '★' : f.practice ? '⌨' : f.lab ? 'Л' : f.drill ? f.title : f.n) + '</span>' + (st.clean ? '<i class="td-medal">✓</i>' : '') + '<span class="td-knob"></span></span><b>' + esc(f.drill ? (f.sub || f.title) : f.title) + '</b><span class="td-bar"><i style="width:' + m + '%"></i></span><small>освоено ' + m + '%' + (st.bad ? ' · <b class="bad">ошибок ' + st.bad + '</b>' : '') + '</small></button>';
      });
      h += '</div>';
    });
    /* темы силлабуса без вопросов — серые «скоро» */
    var later = (D.subj.topics || []).filter(function (t) { return !t.file && (!rk || t.rk === rk); });
    if (later.length) {
      h += '<div class="unit u4"><small>Скоро</small><b>Темы появятся после лекций и лабораторных</b></div><div class="doors">';
      later.forEach(function (t) { h += '<div class="tdoor soon"><span class="td-arch"><span class="td-plate">' + t.n + '</span><span class="td-lock">🔒</span></span><b>' + esc(t.title) + '</b><small>скоро</small></div>'; });
      h += '</div>';
    }
    screenEl.innerHTML = h;
    screenEl.querySelectorAll('[data-home]').forEach(function (b) { b.onclick = function () { go('house'); }; });
    var am = screenEl.querySelector('[data-allmode]'); if (am) am.onclick = function () { S.mode = null; D.persist(); go('path'); };
screenEl.querySelectorAll('[data-rep]').forEach(function (b) { b.onclick = function () { buildRep(+b.getAttribute('data-rep')); }; });
    screenEl.querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { go('floor', +b.getAttribute('data-f')); }; });
    var curEl = screenEl.querySelector('.tdoor.cur'); if (curEl) setTimeout(function () { curEl.scrollIntoView({ block: 'center' }); }, 30);
  }

  /* ---------- ЭТАЖ: комнаты ---------- */
  function rkey(f, k) { return f.id + ':' + k; }
  function roomInfo(f, k) { return S.rooms[rkey(f, k)] || { cleared: [], done: false, chest: false }; }
  /* ---------- УРОВЕНЬ «ЗУБРЁЖКИ» (ИКТ): без комнат и лекций — тренировки по 10 вопросов ---------- */
  function enterDrill(f) {
    show(false); where(subjTitle() + ' · ' + f.title);
    var ids = poolIds(f), n = ids.length, learned = ids.filter(D.learned).length, bad = D.badIds(f).length, st = D.stats(ids), seen = st.seen - learned - bad;
    var pct = function (x) { return n ? Math.round(x / n * 100) : 0; };
    var h = '<div class="path-head"><h1>' + esc(subjTitle()) + ': ' + esc(f.title) + '</h1><span class="tag teal">выучено ' + pct(learned) + '%</span></div>' +
      '<p class="hallnote">' + esc(f.sub || '') + ' · вопросов: ' + n + '</p>' +
      '<div class="drill-bar"><i class="l" style="width:' + pct(learned) + '%"></i><i class="s" style="width:' + pct(Math.max(0, seen)) + '%"></i><i class="b" style="width:' + pct(bad) + '%"></i></div>' +
      '<div class="drill-leg"><span><i class="l"></i>выучено (3 раза подряд верно): <b>' + learned + '</b></span><span><i class="s"></i>знакомые: <b>' + Math.max(0, seen) + '</b></span><span><i class="b"></i>ошибки: <b>' + bad + '</b></span><span><i></i>ещё не видел: <b>' + st.unseen + '</b></span></div>' +
      '<p class="msg">Тренировка — 10 вопросов. Новые попадаются часто, ошибки — чаще всего (но не сразу, а через несколько вопросов), а то, на что ты <b>3 раза подряд</b> ответил верно, почти не попадается. Так ты увидишь все вопросы и зазубришь каждый. Не знаешь — жми «🔎 Google»: он объяснит ответ и каждый вариант.</p>' +
      '<div class="row" style="margin:12px 0"><button class="btn primary" data-go>▶ Тренировка: 10 вопросов<kbd>Enter</kbd></button>' +
      '<button class="btn ghost" data-exam>🎓 Пробный экзамен</button></div>';
    screenEl.innerHTML = h;
    screenEl.querySelector('[data-go]').onclick = function () { go('room', { f: f.n, k: 0, again: 1 }); };
    screenEl.querySelector('[data-exam]').onclick = function () { startExamHall(); };
    G.buttons = [btn('Тренировка', 'primary', 'Enter', function () { go('room', { f: f.n, k: 0, again: 1 }); })];
    S.at = { s: D.subjId, f: f.n, k: 0 }; D.persist();
  }
  function enterFloor(n) {
    var f = floorBy(n || 1);
    if (f.drill) return enterDrill(f);
    if (caveOn(f)) {   /* тема = пещера: сразу в комнату, где остановился (с картинкой спуска) */
      var run = caveRun(f);
      if (run.cleared[caveN(f)]) return caveDone(f);
      S.at = { s: D.subjId, f: f.n, k: run.at }; D.persist();
      return caveTransition(f, run.at, run.at, function () { go('room', { f: f.n, k: run.at }); }, true);
    }
    show(false); where(fname(f) + ' · ' + f.title);
    var m = floorMastery(f), fst = D.stats(poolIds(f)), bad = D.badIds(f).length;
    var nextK = f.rooms.findIndex(function (r) { return !roomInfo(f, r.k).done || !D.stats(rq(r)).clean; });
    var h = '<div class="path-head"><h1>' + esc(fname(f)) + '</h1><span class="tag teal">освоено ' + m + '%</span>' + (fst.clean ? '<span class="tag gold">пройдено начисто ✓</span>' : '') + '</div>' +
      (f.practice ? '<p class="hallnote">Здесь только задания «напиши код». Комната = тема курса, по порядку. Реши задание в голове или на бумаге, открой решение и честно отметь «Знал» или «Не знал». У алтаря — лекция этой темы. Заданий: ' + statLine(fst) + '.</p>' : '') +
      '<p class="hallnote"' + (f.practice ? ' hidden' : '') + '>' + esc(f.title) + '. Вопросов: ' + statLine(fst) + '. В каждой комнате монстров ровно столько, чтобы спросить все её вопросы и задания. Ошибся — монстр бьёт тебя и задаст этот вопрос ещё раз чуть позже, пропустить нельзя. Ошибки и ответы с подсказкой ещё раз спросит страж у выхода (у него сердечки не тратятся). Так комната становится «чисто ✓».</p>' + tipHtml('floor2') + '<div class="rooms">';
    f.rooms.forEach(function (r) {
      var ri = roomInfo(f, r.k), rm = D.mastery(rq(r)), st = D.stats(rq(r)), stars = rm >= 85 ? '★★★' : rm >= 50 ? '★★☆' : rm > 0 ? '★☆☆' : '☆☆☆';
      var status = st.clean && ri.done ? '<span class="tag gold">чисто ✓</span>' : ri.done ? '<span class="tag">есть что пройти ещё раз</span>' : '';
      h += '<button class="room' + (st.clean && ri.done ? ' done' : '') + (r.boss ? ' boss' : '') + (r.k === nextK ? ' cur' : '') + '" data-k="' + r.k + '"><b>' + (r.boss ? (f.syll ? 'Босс темы' : 'Босс этажа') : 'Комната ' + (r.k + 1)) + '</b><span>' + esc(r.boss ? 'неувиденные и слабые вопросы всей ' + (f.syll ? 'темы' : 'лекции') : (r.sec ? r.sec.title : r.label || '')) + (r.tasks && r.tasks.length ? ' · заданий: ' + r.tasks.length : '') + '</span><div class="stars">' + stars + '</div><span>' + statLine(st) + '</span>' + status + '</button>';
    });
    h += '</div>';
    screenEl.innerHTML = h;
    screenEl.querySelectorAll('[data-k]').forEach(function (b) { b.onclick = function () { var k = b.getAttribute('data-k'); go('room', { f: f.n, k: k === 'err' ? 'err' : +k }); }; });
    screenEl.querySelectorAll('[data-home]').forEach(function (b) { b.onclick = function () { go('house'); }; });
    S.at = { s: D.subjId, f: f.n, k: nextK < 0 ? 0 : nextK }; D.persist();
  }

  /* ---------- КОМНАТА ---------- */
  var ROSTER = [['slug', 'tzombie', 'mushroom', 'imp'], ['goblin', 'skelet', 'eye', 'orc'], ['skeleton', 'shaman', 'masked', 'necro', 'goblin'], ['chort', 'wogol', 'swampy', 'eye', 'skeleton']];
  var BOSS = ['ogre', 'bzombie', 'demon'], GUARD = 'masked';
  function rnd(seed) { var s = seed; return function () { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
  function tierOf(f) { if (f.rep || f.arena) return 1; if (f.drill) return Math.min(3, f.n - 1); return f.lab || f.n <= 3 ? 0 : f.n <= 6 ? 1 : f.n <= 10 ? 2 : 3; }
  /* порядок вопросов: ошибки, у которых подошла очередь → новые → остальные ошибки → слабые → крепкие */
  function orderIds(ids) {
    function rank(id) { var r = D.save.srs[id]; if (!r) return 1; if (D.isBad(id)) return r.due <= S.ticks ? 0 : 2; return 3 + r.l; }
    return ids.slice().sort(function (a, b) { return rank(a) - rank(b); });
  }
  function qi(id) { return { t: 'q', id: id }; }
  /* что спросят в комнате: обычная — ВСЕ её вопросы и задания; босс — 10+ самых нужных вопросов лекции; зал ошибок — ошибки лекции */
  function roomItems(f, room, isErr) {
    if (isErr) return orderIds(D.badIds(f)).slice(0, 12).map(qi);
    if (f.exam) return room.qs.map(qi);   /* экзамен: 40 вопросов по порядку */
    /* «Знаю» — не спрашиваем (если в комнате все «знаю», спросим всё же) */
    var unk = function (ids) { var u = ids.filter(function (id) { return !D.isKnown(id); }); return u.length ? u : ids; };
    if (room.boss) return orderIds(unk(poolIds(f))).slice(0, 10 + tierOf(f)).map(qi);
    return orderIds(f.drill || f.arena ? room.qs : unk(room.qs)).map(qi).concat((room.tasks || []).map(function (id) { return { t: 't', id: id }; }));
  }
  function mkMon(key, items, extra) { var o = { type: 'mon', key: key, items: items.slice(), hp: items.length, max: items.length }; for (var k in extra || {}) o[k] = extra[k]; return o; }
  /* монстры: сердечек ровно столько, сколько вопросов и заданий; задания — у последнего (сильного) */
  function makeMons(f, items, boss, seed) {
    var r = rnd(seed), ros = f.exam || f.rep ? ROSTER[tierOf(f)] : themeRoster(f), qs = items.filter(function (x) { return x.t === 'q'; }), ts = items.filter(function (x) { return x.t === 't'; }), out = [];
    if (boss) {
      var cut = Math.min(3, Math.max(0, qs.length - 4));
      if (cut) out.push(mkMon(ros[0], qs.slice(0, cut)));
      out.push(mkMon(themeBoss(f), qs.slice(cut).concat(ts), { strong: true, boss: true }));
      return out.filter(function (m) { return m.hp; });
    }
    /* сколько монстров: обычно 2–4, изредка 5. Вопросов много — монстров не больше, просто у них больше сердец
       (6+ — «Эпический», 10+ — «Мини-босс»). Вопросы не убавляются. */
    var N = qs.length + ts.length, target = N <= 3 ? 1 : N <= 7 ? 2 : N <= 14 ? 3 : 4;
    if (N >= 12 && r() < 0.1) target = 5;
    /* Двойник: два похожих понятия подряд (неверный вариант одного вопроса — верный ответ другого) */
    var pair = target >= 2 ? twinPair(f, qs) : null;
    if (pair) {
      var inPair = {}; pair.forEach(function (x) { inPair[x.id] = 1; }); qs = qs.filter(function (x) { return !inPair[x.id]; });
      out.push(mkMon('twin', pair, { twin: true }));
    }
    /* Софист (только предметы по силлабусу): 2 вопроса «наоборот» — дан ответ, выбери вопрос */
    if (false && (f.arena || (caveOn(f) && caveRun(f).revived > 0)) && qs.length >= 4 && target - out.length >= 2) {   /* Софист удалён по просьбе автора (ноябрь 2026) */   /* Софист — только у возрождённых монстров и в Хаос-забеге */
      var rev = qs.filter(function (x) { return revOk(f, f.byId[x.id]); }).slice(0, f.arena ? 2 : 3);
      if (rev.length >= 2) {
        qs = qs.filter(function (x) { return rev.indexOf(x) < 0; });
        out.push(mkMon('sophist', rev.map(function (x) { return { t: 'r', id: x.id }; }), { sophist: true }));
      }
    }
    /* 🎭 Лжец: 1–2 вопроса «найди ложь среди четырёх утверждений» (в теме и во «Всё подряд») */
    if ((f.arena || caveOn(f)) && qs.length >= 4 && target - out.length >= 2 && (G.liarForce || r() < LIAR_CHANCE)) {
      var lq = qs.filter(function (x) { return evOk(f.byId[x.id]); }).slice(0, 1); G.liarForce = null;
      if (lq.length) { qs = qs.filter(function (x) { return lq.indexOf(x) < 0; }); out.push(mkMon('doc', lq.map(function (x) { return { t: 'l', id: x.id }; }), { liar: true })); }
    }
    var all = qs.concat(ts), n = Math.max(1, Math.min(all.length, target - out.length));
    for (var i = 0; i < n; i++) {
      var part = all.slice(Math.floor(i * all.length / n), Math.floor((i + 1) * all.length / n));   /* задания — у последних монстров */
      var key = ros[Math.floor(r() * ros.length)], tries = 0;   /* в одной комнате монстры не повторяются */
      while (out.some(function (o) { return o.key === key; }) && tries++ < 8) key = ros[Math.floor(r() * ros.length)];
      var hp = part.length, tier = hp >= 10 ? 'mini' : hp >= 6 ? 'epic' : null;
      out.push(mkMon(key, part, { strong: tier ? true : !!A.MON[key].lm && (hp >= 4 || part.some(function (x) { return x.t === 't'; })), tier: tier, big: tier === 'mini' ? 1.3 : tier === 'epic' ? 1.15 : undefined }));
    }
    out = out.filter(function (m) { return m.hp; });
    /* порядок: обычный монстр, Двойник, …, Софист, последний обычный */
    var tw = out.filter(function (m) { return m.twin; })[0], so = out.filter(function (m) { return m.sophist; })[0];
    var plain = out.filter(function (m) { return !m.twin && !m.sophist; });
    if (tw) plain.splice(Math.min(1, plain.length), 0, tw);
    if (so) plain.splice(Math.max(0, plain.length - 1), 0, so);
    return plain;
  }
  /* пара «легко перепутать»: у вопроса A среди неверных вариантов есть верный ответ вопроса B той же темы.
     Сначала ищем B в этой же комнате, потом во всей теме. */
  function twinPair(f, qs) {
    var nrm = function (s) { return String(s || '').toLowerCase().replace(/[`*_"«»().,;:!?\s-]+/g, ' ').trim(); };
    var rightOf = function (Q) { var o = Q.opts.filter(function (x) { return x.right; }); return o.length === 1 ? nrm(o[0].t) : ''; };
    var byAns = Object.create(null);   /* без прототипа: ответ «constructor» не должен совпасть со служебным полем объекта */
    f.pool.forEach(function (Q) { var a = rightOf(Q); if (a.length >= 4 && /[a-zа-яё]{3}/.test(a)) (byAns[a] = byAns[a] || []).push(Q); });
    var inRoom = {}; qs.forEach(function (x) { inRoom[x.id] = 1; });
    var best = null;
    qs.forEach(function (x) {
      var Q = f.byId[x.id]; if (!Q || Q.type !== 'choice' || best && best.inside) return;
      Q.opts.forEach(function (o) {
        if (o.right) return;
        (byAns[nrm(o.t)] || []).forEach(function (P) {
          if (P.id === Q.id || best && best.inside) return;
          var inside = !!inRoom[P.id];
          if (!best || inside) best = { a: x, b: { t: 'q', id: P.id }, inside: inside };
        });
      });
    });
    if (!best || qs.length < 3) return null;
    /* группа до 4: добавляем вопросы, чей верный ответ — неверный вариант уже взятых (их часто путают между собой) */
    var grp = [best.a, best.b], have = {}; grp.forEach(function (x) { have[x.id] = 1; });
    for (var gi = 0; gi < grp.length && grp.length < 4; gi++) {
      var G0 = f.byId[grp[gi].id]; if (!G0 || G0.type !== 'choice') continue;
      G0.opts.forEach(function (o) { if (o.right || grp.length >= 4) return; (byAns[nrm(o.t)] || []).forEach(function (P) { if (grp.length < 4 && !have[P.id]) { have[P.id] = 1; grp.push({ t: 'q', id: P.id }); } }); });
    }
    return grp;
  }
  /* вопрос «наоборот» для Софиста: ответ короткий и понятный (не код, не число), есть 3 других вопроса с другими ответами */
  function revRight(Q) { var o = Q && Q.type === 'choice' ? Q.opts.filter(function (x) { return x.right; }) : []; return o.length === 1 ? String(o[0].t).trim() : ''; }
  function revOk(f, Q) {
    var a = revRight(Q); if (a.length < 3 || a.length > 90 || !/[a-zа-яё]{3}/i.test(a) || /```|`/.test(a + Q.q) || /[{};=<>#\[\]]|\w\(/.test(a)) return false;
    return reverseQ(f, Q).opts.length >= 4;
  }
  function stemShort(s) { s = String(s || '').replace(/```[\s\S]*?```/g, ' ').replace(/\s+/g, ' ').replace(/[:\s]+$/, '').trim(); return s.length > 120 ? s.slice(0, 117) + '…' : s; }
  function reverseQ(f, Q) {
    /* «чужие» вопросы не должны быть похожи на верный (иначе ответ подходит к двум) */
    var words = function (s) { return (stemShort(s).toLowerCase().match(/[a-zа-яё]{4,}/g) || []); }, mine = words(Q.q);
    var similar = function (P) { var w = words(P.q), same = w.filter(function (x) { return mine.indexOf(x) >= 0; }).length; return same >= 2 || same >= Math.min(w.length, mine.length) * 0.5; };
    var a = revRight(Q), others = f.pool.filter(function (P) { return P.id !== Q.id && revRight(P) && revRight(P) !== a && !similar(P); });
    for (var i = others.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = others[i]; others[i] = others[j]; others[j] = t; }
    return { id: Q.id, rev: true, src: Q, type: 'choice', ex: Q.ex, q: 'К какому вопросу подходит ответ «' + a + '»?',
      opts: [{ t: stemShort(Q.q), right: true }].concat(others.slice(0, 3).map(function (P) { return { t: stemShort(P.q), right: false }; })) };
  }
  function placeObjs(objs) { var x0 = objs[0].type === 'altar' ? 104 : 140, span = 448 - x0; objs.forEach(function (o, i) { o.x = o.type === 'exit' ? 448 : Math.round(x0 + i * span / Math.max(1, objs.length - 1) * 0.94); o.state = 'idle'; o.st = now(); }); return objs; }
  function buildRoom(f, k, mode, items) {
    var objs = [], isErr = k === 'err', room = isErr ? null : f.rooms[k], info = isErr ? {} : roomInfo(f, k);
    if (f.exam) {   /* экзаменационный зал: только сверхбосс и выход */
      objs = [mkMon('overlord', items, { boss: true, strong: true, exam: true }), { type: 'exit' }];
      placeObjs(objs); objs[0].x = 330; return objs;
    }
    if (room && !room.boss && room.secs && room.secs.length && !caveOn(f)) objs.push({ type: 'altar' });   /* в пещере алтаря нет: книга — ссылкой под вопросом */
    if (mode !== 'clean') objs = objs.concat(makeMons(f, items, room && room.boss, caveOn(f) && !isErr ? caveRun(f).seed + k * 17 : (f.rep ? 7 : f.arena ? 11 + (f.batch || 0) : f.n) * 131 + (isErr ? 97 : k) * 17 + S.ticks));
    if (f.arena && Math.random() < 0.3) {   /* Хаос-забег: иногда последний монстр — босс случайной редкости */
      var ms = objs.filter(function (o) { return o.type === "mon" && !o.twin && !o.sophist; }), bm = ms[ms.length - 1];
      if (bm && bm.items.length >= 3) { var rl = Math.random(); bm.rar = rl < 0.5 ? 0 : rl < 0.8 ? 1 : rl < 0.95 ? 2 : 3; bm.key = pick(THEME_BOSS[themeOf(f)]); bm.boss = true; bm.strong = true; }
    }
    if (room && !room.boss) objs.push({ type: 'chest' });
    objs.push({ type: 'exit' });
    placeObjs(objs);
    if (info.chest) objs.forEach(function (o) { if (o.type === 'chest') o.open = true; });
    if (info.altar) objs.forEach(function (o) { if (o.type === 'altar') o.used = true; });
    return objs;
  }
  function errRoom(f) { return { k: 'err', errHall: true, boss: false, sec: null, secs: f.texts, tasks: [], qs: D.badIds(f) }; }
  function enterRoom(a) {
    var f = floorBy(a.f), isErr = a.k === 'err', room = isErr ? errRoom(f) : f.rooms[a.k];
    if ((f.drill || f.arena) && !isErr) room = Object.assign({}, room, { qs: D.drillPick(f, 10) });   /* ИКТ: 10 вопросов по весам — новые и ошибки чаще, выученные почти никогда */
    if (caveOn(f) && !isErr) { var crun = caveRun(f); if (!room.boss) room = Object.assign({}, room, { qs: runQs(f, a.k), sec: null, secs: [] }); if (!crun.cleared[a.k]) crun.at = a.k; S.at = { s: D.subjId, f: f.n, k: a.k }; D.persist(); }   /* пещера: вопросы темы случайно по комнатам */
    show(true);
    var swr = $('sceneWrap'); if (!swr.querySelector('.cave-ov')) { swr.classList.remove('enter'); void swr.offsetWidth; swr.classList.add('enter'); }   /* комната плавно «проявляется» */
    where((f.final ? 'Финал' : fname(f)) + ' · ' + (A.THEMES[themeOf(f)] || {}).name + ' · ' + (isErr ? 'Зал ошибок' : f.drill ? 'Тренировка' : room.boss ? 'Босс' : 'Комната ' + (a.k + 1)));
    if (f.arena) where('🌀 ' + arenaLine(f));
    if (caveOn(f) && !isErr) { var cn = caveN(f), cl = caveRun(f).cleared.slice(0, cn).filter(Boolean).length; where(fname(f) + ' · ' + (a.k >= cn ? 'логово босса' : 'комната ' + (a.k + 1) + ' из ' + cn + ' · до босса ' + (cn - cl))); }
    if (!isErr && !f.rep && !f.exam && !f.arena) { S.at = { s: D.subjId, f: f.n, k: a.k }; D.persist(); }
    var info = isErr ? { done: false } : roomInfo(f, a.k), st = D.stats(rq(room));
    var mode = isErr ? 'err' : caveOn(f) ? (caveRun(f).cleared[a.k] ? 'clean' : 'run') : (a.again || !info.done || !st.clean || f.drill) ? 'run' : 'clean';
    var items = mode === 'clean' ? [] : roomItems(f, room, isErr);
    if ((G.sessAns || 0) < 2 && !isErr && !f.exam && items.length > 3) {   /* лёгкий старт: первые 1–2 вопроса сессии — из почти выученных, быстрый успех */
      var easy = items.filter(function (x) { var r = x.t === "q" && D.save.srs[x.id]; return r && !D.isBad(x.id) && r.l >= 2; }).slice(0, 2 - (G.sessAns || 0));
      if (easy.length) items = easy.concat(items.filter(function (x) { return easy.indexOf(x) < 0; }));
    }
    G.room = { floor: f.n, f: f, k: a.k, room: room, mode: mode, items: items, objs: buildRoom(f, a.k, mode, items), idx: -1, combo: 1, recent: [], turns: 0, right: 0, wrong: 0, iq: 0, briefOpen: false, mon: null, m0: D.mastery(rq(room)), mistakes: [], problems: [], cheats: [], errs: {}, errItem: {}, fixed: 0, st0: st };
    if (!f.exam && mode !== 'clean' && (G.cageForce || Math.random() < CAGE_CHANCE)) G.room.cage = { x: 300, kind: newPetKind() }; G.cageForce = null;
    G.hero.x = 36; G.hero.dir = 1; G.petF = null;
    roomIdle();
    var nq = items.filter(function (x) { return x.t === 'q'; }).length, nt = items.length - nq;
    var msg = mode === 'clean' ? 'Комната чиста ✓: все вопросы увидены, ошибок нет. Монстров нет — но можно пройти её ещё раз для закрепления.'
      : mode === 'err' ? 'Зал ошибок: здесь только твои ошибки этой лекции (' + nq + '). Исправь их — и зал запрётся.'
      : f.practice ? 'Практика · ' + (room.label || '') + ': ' + nt + ' ' + plural(nt, 'задание', 'задания', 'заданий') + ' «напиши код». Реши, открой решение и честно отметь. «Не знал» — задание ляжет на полку ошибок.'
      : room.boss ? 'Босс спросит ' + nq + ' ' + plural(nq, 'вопрос', 'вопроса', 'вопросов') + ' всей лекции — сначала те, что ты ещё не видел, и слабые.'
      : 'В комнате ' + nq + ' ' + plural(nq, 'вопрос', 'вопроса', 'вопросов') + (nt ? ' и ' + nt + ' ' + plural(nt, 'задание', 'задания', 'заданий') : '') + ' — у монстров ровно столько сердечек. Ошибся — вопрос вернётся через пару вопросов, а его книга ляжет на полку ошибок в библиотеке.';
    panel.insertAdjacentHTML('afterbegin', '<div class="wave-msg' + (mode === 'clean' ? ' ok' : '') + '">' + esc(msg) + '</div>' + tipHtml('room2'));
  }
  function plural(n, a, b, c) { var m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; }
  function nextObj() { var R = G.room; for (var i = 0; i < R.objs.length; i++) { var o = R.objs[i]; if ((o.type === 'mon' && !o.dead) || (o.type === 'chest' && !o.open) || (o.type === 'altar' && !o.used) || o.type === 'exit') return i; } return R.objs.length - 1; }
  /* редкость босса в Хаос-забеге: чем реже, тем злее (чаще ярость, больше пешек и сердец у пешек) */
  var BOSS_RAR = [{ n: 'Обычный', rage: 0.12, pawn: [1, 1], max: 1, col: '#B4B2C4' }, { n: 'Редкий', rage: 0.22, pawn: [1, 2], max: 1, col: '#85B7EB' }, { n: 'Эпический', rage: 0.32, pawn: [2, 3], max: 2, col: '#AFA9EC' }, { n: 'Легендарный', rage: 0.45, pawn: [3, 3], max: 3, col: '#FAC775' }];
  function monName(o) { return o.liar ? 'Лжец' : o.guard ? 'Страж выхода' : (o.rar != null ? BOSS_RAR[o.rar].n + ' ' : o.tier === 'mini' ? 'Мини-босс ' : o.tier === 'epic' ? 'Эпический ' : '') + A.MON[o.key].name; }
  /* страж: появляется, когда все монстры повержены, если были ошибки или подсказки */
  /* что спросит страж: ВСЕ вопросы, где брал подсказку (чит) + случайно 1–5 из ошибок комнаты
     (чаще ошибался — выше в очереди). Нет ни подсказок, ни ошибок — стража нет. */
  function guardList() {
    var R = G.room, list = R.cheats.slice(), same = function (a, b) { return a.t === b.t && a.id === b.id; };
    var cand = Object.keys(R.errs).map(function (k) { return R.errItem[k]; }).filter(function (it) { return !list.some(function (x) { return same(x, it); }); });
    if (!list.length && !cand.length) return [];
    cand.sort(function (a, b) { return (R.errs[b.t + b.id] - R.errs[a.t + a.id]) || (Math.random() - 0.5); });
    var r = Math.random(), n = r < 0.4 ? 1 : r < 0.7 ? 2 : r < 0.88 ? 3 : r < 0.96 ? 4 : 5;
    return list.concat(cand.slice(0, n));
  }
  var GUARD_CHANCE = 0.05;
  function maybeGuard() {
    var R = G.room; if (!R || R.mon || R.f.exam) return null;   /* в экзамене стража нет */
    if (R.objs.some(function (o) { return o.type === 'mon' && !o.dead; })) return null;
    if (R.guardRoll == null) R.guardRoll = Math.random() < GUARD_CHANCE;   /* страж теперь редкость: ошибки и так копятся на полке ошибок */
    if (!R.guardRoll) return null;
    var items = guardList(); if (!items.length) return null;
    var g = mkMon(GUARD, items, { guard: true, strong: true }); R.cheats = []; R.errs = {}; R.errItem = {};
    var ei = R.objs.length - 1, prev = R.objs[ei - 1];
    g.x = prev ? Math.round((prev.x + 448) / 2) + 2 : 400; g.state = 'idle'; g.st = now();
    R.objs.splice(ei, 0, g); roomLabels();
    return g;
  }
  /* ---------- ЯРОСТЬ БОССА: изредка (раз за бой) рычит, трясёт сцену и призывает пешку ----------
     Пешка — обычный монстр с 1–3 сердцами (вопросы темы, сначала слабые); если были ошибки —
     иногда мини-страж с этими ошибками. После пешки бой с боссом продолжается. */
  var RAGE_CHANCE = 0.14;
  var SAY_RAGE = ['РРРА! Слуги, ко мне!', 'Ты меня разозлил!', 'Хватит! Взять его!', 'Ну всё, держись!'];
  /* злость: базовый шанс по редкости + сколько ты подряд отвечаешь верно (чем лучше играешь — тем злее босс) */
  function shouldRage(m, R) {
    if (!m.boss || m.dead || m.exam || m.items.length < 2) return false;
    var rr = m.rar != null ? BOSS_RAR[m.rar] : null, max = rr ? rr.max : 1;
    if ((m.rages || 0) >= max) return false;
    var anger = Math.min(0.35, (R.run || 0) * 0.05);
    return Math.random() < (rr ? rr.rage : RAGE_CHANCE) + anger;
  }
  function bossRage(m) {
    var R = G.room; m.raged = true; m.rages = (m.rages || 0) + 1; setMon(m, 'attack'); sfx('hurt');
    bubbleSay(pick(rude() && Math.random() < 0.6 ? RUDE_RAGE : SAY_RAGE), 'bad');
    var sw = $('sceneWrap'); sw.classList.remove('rage'); void sw.offsetWidth; sw.classList.add('rage');
    floater('ЯРОСТЬ БОССА!', m.x, 64, '#F09595');
    setTimeout(function () {
      if (G.room !== R) return;
      var bossIds = {}; m.items.forEach(function (it) { bossIds[it.id] = 1; });
      var errs = Object.keys(R.errs).map(function (k) { return R.errItem[k]; }), mini = errs.length && Math.random() < 0.35, mon;
      if (mini) mon = mkMon(GUARD, errs.slice(0, 1 + Math.floor(Math.random() * 3)), { guard: true, mini: true });
      else {
        var rr = m.rar != null ? BOSS_RAR[m.rar] : null, n = rr ? rr.pawn[0] + Math.floor(Math.random() * (rr.pawn[1] - rr.pawn[0] + 1)) + ((R.run || 0) >= 5 ? 1 : 0) : 1 + Math.floor(Math.random() * 3), ros = ROSTER[Math.min(3, tierOf(R.f))];
        var ids = orderIds(poolIds(R.f)).filter(function (id) { return !bossIds[id]; }).slice(0, n);
        if (!ids.length) return afterAnswer(true);
        mon = mkMon(ros[Math.floor(Math.random() * ros.length)], ids.map(qi), { pawn: true });
      }
      mon.x = m.x - 34; mon.state = 'idle'; mon.st = now(); mon.summonAt = now();
      R.objs.splice(R.objs.indexOf(m), 0, mon); R.mon = null; roomLabels(); hideBubble(); sfx('guard');
      setPanel('<div class="wave-msg">Босс в ярости призвал ' + (mini ? 'мини-стража с твоими ошибками' : 'пешку «' + esc(monName(mon)) + '»') + ' (' + mon.hp + ' ♥). Победи её — и бой с боссом продолжится.</div>',
        [btn('Сразиться', 'primary', 'Enter', function () { approach(R.objs.indexOf(mon)); })]); autoFirst('event');
    }, 1500);
  }
  function goNext() {
    var R0 = G.room; if (R0 && R0.cage && !R0.cage.openT && !R0.objs.some(function (o) { return o.type === 'mon' && !o.dead; })) return roomCage();   /* все монстры повержены — открыть клетку с питомцем */
    var R = G.room; R.mon = null; R.bubble = null; G.buttons = []; hideBubble();
    var g = maybeGuard(); roomLabels();
    if (g) {
      focusOn(false); sfx('guard');
      setPanel('<div class="row"><span class="tag gold">Страж выхода</span><span class="tag">' + g.hp + ' ♥</span></div><div class="qtext">У выхода стоит страж</div><p class="msg">Он спросит все вопросы, где ты брал подсказку, и несколько, где ошибался (чаще ошибался — скорее спросит): <b>' + g.hp + '</b>. Ответь сам, без подсказок. Страж не бьёт — сердечки у него не тратятся. Ошибёшься — вопрос вернётся в конец очереди.</p>',
        [btn('К стражу', 'primary', 'Enter', function () { approach(nextObj()); })]); autoFirst('read');
      /* страж — событие: ждём кнопку */
      return;
    }
    approach(autoOn() ? nextObjAuto() : nextObj());   /* автопоход: к монстру/сундуку/выходу, алтарь — только по желанию */
  }
  function roomSummary() {
    var R = G.room, mons = R.objs.filter(function (o) { return o.type === 'mon' && !o.dead; }).length, chest = R.objs.some(function (o) { return o.type === 'chest' && !o.open; });
    var altar = R.objs.some(function (o) { return o.type === 'altar' && !o.used; });
    return 'В комнате: ' + (altar ? 'алтарь знаний · ' : '') + (mons ? mons + ' ' + (mons === 1 ? 'монстр' : mons < 5 ? 'монстра' : 'монстров') : 'монстров нет') + (chest ? ' · сундук' : '') + ' · выход';
  }
  function monTop(o) { return A.FLOOR_Y + 8 - A.monHeight(o.key) * (o.big || 1) - (A.MON[o.key].fly ? 40 : 6); }
  function roomLabels() { var R = G.room; if (!R) return; labels(R.objs.filter(function (o) { return o.type === 'mon' && !o.dead; }).map(function (o) { return { text: monName(o), x: o.x, y: monTop(o) - 14, color: o.boss || o.guard ? '#F09595' : o.strong ? '#FAC775' : '#e8e4f8' }; }).concat(R.objs.filter(function (o) { return o.type === 'chest' && !o.open; }).map(function (o) { return { text: 'Сундук', x: o.x, y: A.FLOOR_Y - 36, color: '#FAC775' }; })).concat(R.objs.filter(function (o) { return o.type === 'altar' && !o.used; }).map(function (o) { return { text: 'Алтарь знаний', x: o.x, y: A.FLOOR_Y - 70, color: '#CECBF6' }; }))); }
  /* «Время прочитать вопрос»: сначала вопрос без вариантов — успеть прочитать и вспомнить ответ самому (так запоминается сильнее).
     Нажал «Показать варианты» или любую клавишу ответа — сразу показываем. */
  /* время спокойно прочитать вопрос: по длине текста (≈ 15 букв в секунду + 1,5 с «вспомнить»), 2,5–11 с;
     уже знакомый вопрос — быстрее. Полоска показывает, сколько осталось; варианты потом плавно выезжают. */
  function readMs(q) {
    var txt = String(q.q || '').replace(/```[\s\S]*?```/g, function (m) { return m.slice(0, 120); }).replace(/[`*_#>]/g, '').replace(/\s+/g, ' ').trim();
    var ms = 1500 + txt.length * 65 + (q.img ? 2000 : 0), rec = D.save.srs[q.id];
    if (rec && rec.n >= 2 && !D.isBad(q.id)) ms *= 0.6;   /* уже видел и отвечал — читается быстрее */
    ms = Math.max(4000, Math.min(16000, ms * 2));   /* читать спокойно: в 2 раза дольше */
    return fast() ? ms * 0.5 : ms;
  }
  function recallFirst(R, q) {
    if (S.cfg.recall === false || q.type === 'keyboard') return;
    var opts = panel.querySelector('.opts'); if (!opts) return;
    var ms = readMs(q);
    opts.classList.add('recall');
    var msg = document.createElement('div'); msg.className = 'recall-msg';
    msg.innerHTML = '<span>📖 Прочитай вопрос спокойно и попробуй вспомнить ответ…</span><button class="linkbtn">показать варианты</button><i class="read-bar"><b style="animation-duration:' + ms + 'ms"></b></i>';
    opts.parentNode.insertBefore(msg, opts);
    var reveal = function () { if (!opts.classList.contains('recall')) return; opts.classList.remove('recall'); opts.classList.add('reveal'); if (msg.parentNode) { msg.classList.add('out'); setTimeout(function () { if (msg.parentNode) msg.remove(); }, 260); } };
    msg.querySelector('button').onclick = reveal; R.reveal = reveal;
    setTimeout(function () { if (G.room === R && R.q === q) reveal(); }, ms);
  }
  /* подсказки появляются по нарастающей, пока вопрос висит без ответа:
     книга подсвечивается через 30 с, твоя запись разворачивается через 40 с, «Загуглить» — через 45 с
     (записи нет — тогда же подсвечивается «📝 Записать»). «Кратко из лекции» убрано: лучше книга, Google и своя запись. */
  var HINT_T = [30000, 40000, 45000];
  function dropBrief(b) {   /* «Кратко из лекции» плавно опускается вниз — и экран сам к нему подъезжает */
    if (!b) return; b.classList.remove('later'); b.open = true; b.classList.add('drop');
    setTimeout(function () { if (b.isConnected) b.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 350);
  }
  function hintTimers(R, q) {
    var bk = panel.querySelector('[data-ql="book"]'), gg = panel.querySelector('[data-ql="ggl"]');
    if (bk) bk.onclick = openBookRoom;
    if (gg) gg.onclick = function () { openGoogle(q); };
    var alive = function () { return G.room === R && R.q === q && !R.answered; };
    var show = function (el, hot) { if (!el || !alive()) return; el.hidden = false; el.classList.add('pop'); if (hot) el.setAttribute('data-hot', ''); };
    /* ошибался здесь раньше — твоя запись раскрывается сразу после чтения вопроса */
    if (R.noteNow) setTimeout(function () { if (alive()) openMyNote(true); }, Math.min(readMs(q), 4000) + 300);
    setTimeout(function () { show(bk, true); }, HINT_T[0]);
    setTimeout(function () { if (alive()) openMyNote(true); }, HINT_T[1]);
    setTimeout(function () {
      show(gg, true);
      var nb = panel.querySelector('[data-note]'); if (nb && alive() && !noteOf(q.id)) nb.classList.add('hot');
    }, HINT_T[2]);
  }
  /* «✓ Знаю — не спрашивай»: вопрос засчитывается как верный и дальше почти не попадается (вернуть — в Настройках) */
  function markKnown(q) {
    var R = G.room; if (!R || R.answered || R.q !== q) return;
    D.save.known = D.save.known || {}; D.save.known[q.id] = 1; D.persist();
    toast('Отмечено «Знаю» — этот вопрос больше почти не попадётся', '#9FE1CB');
    var kr = panel.querySelector('.linkbtn.know'); if (kr) kr.remove();
    if (q.type === 'keyboard') answer(true, q.answer);
    else { var rights = q.opts.map(function (o, i) { return o.right ? i : -1; }).filter(function (i) { return i >= 0; }); answer(true, rights.length > 1 ? rights : rights[0]); }
  }
  /* =====================================================================
     АВТОПЕРЕХОД ВЕЗДЕ (ноябрь 2026). Главная кнопка нажимается сама; на ней бежит полоска.
     Сколько ждём: верно — коротко; событие (монстр повержен, сундук, приговор, итог) — дольше;
     ошибка — ещё дольше (понять ответ, а то и загуглить). Открыл Гугл / «Объясни» / книжку / печатаешь —
     пауза, вернулся — отсчёт заново. Нажал сам любую основную кнопку — отсчёт сброшен.
     ===================================================================== */
  /* READ_K — во сколько раз дольше всё держится на экране (автор попросил в 2 раза: «я так быстро не читаю») */
  var READ_K = 2;
  var AUTO_MS = { ok: 2600, event: 5000, bad: 7500, read: 6500, quick: 1600 };
  var AUTO = { fn: null, ms: 0, btn: null, t: null, paused: false };
  function autoMs(kind) { var ms = AUTO_MS[kind] || kind || AUTO_MS.event; if (kind !== 'quick') ms *= READ_K; return fast() ? Math.round(ms * 0.6) : ms; }
  function autoArm(fn, kind, btnEl) {
    autoStop(); if (!autoOn() || !fn) return;
    AUTO.fn = fn; AUTO.ms = autoMs(kind); AUTO.btn = btnEl || null; AUTO.paused = false;
    if (G.modal || BK || document.hidden) { AUTO.paused = true; return; }
    autoRun();
  }
  function autoRun() {
    clearTimeout(AUTO.t); var b = AUTO.btn;
    if (b && b.isConnected) { b.classList.remove('auto'); void b.offsetWidth; b.style.setProperty('--auto', AUTO.ms + 'ms'); b.classList.add('auto'); }
    AUTO.t = setTimeout(function () {
      var f = AUTO.fn; if (!f) return;
      if (G.modal || BK || document.hidden || (window.TRY && TRY.active)) { AUTO.paused = true; return; }
      if (AUTO.btn && !AUTO.btn.isConnected) { autoStop(); return; }   /* кнопки уже нет — экран сменился */
      autoStop(); f();
    }, AUTO.ms);
  }
  function autoStop() { clearTimeout(AUTO.t); AUTO.t = null; if (AUTO.btn) AUTO.btn.classList.remove('auto'); AUTO.fn = null; AUTO.btn = null; AUTO.paused = false; }
  function autoPause() { if (!AUTO.fn || AUTO.paused) return; clearTimeout(AUTO.t); AUTO.paused = true; if (AUTO.btn) AUTO.btn.classList.remove('auto'); }
  function autoResume() { if (!AUTO.fn || !AUTO.paused || G.modal || BK || document.hidden || (window.TRY && TRY.active)) return; AUTO.paused = false; autoRun(); }
  /* общие правила паузы */
  window.addEventListener('blur', autoPause);
  window.addEventListener('focus', function () { setTimeout(autoResume, 300); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) autoPause(); else setTimeout(autoResume, 300); });
  panel.addEventListener('focusin', function (e) { if (e.target.matches('input,textarea')) autoPause(); });
  panel.addEventListener('focusout', function (e) { if (e.target.matches('input,textarea')) setTimeout(autoResume, 200); });
  panel.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || !AUTO.fn) return;
    if (b === AUTO.btn || b.classList.contains('primary')) autoStop();   /* нажал сам — отсчёт не нужен */
    else autoPause();   /* Гугл, «Объясни», перевод, книга… — подождём */
  }, true);
  /* после ответа в бою: верно — дальше быстро, ошибка — подольше */
  function autoNext(R, m, fn, ok, btnEl) {
    if (R.hold) { R.holdFn = function () { autoArm(fn, ok ? 'ok' : 'bad', btnEl); }; return; }   /* ждём «✓ Знаю / Оставить» */
    autoArm(fn, ok ? 'ok' : 'bad', btnEl);
  }
  /* после сундука / добычи */
  function autoLoot() { var b = panel.querySelector('[data-b="0"]'); autoArm(G.buttons[0] && G.buttons[0].fn || goNext, 'event', b); }
  /* все новые кнопки панели: первая (главная) нажмётся сама через kind */
  function autoFirst(kind) { var b = panel.querySelector('[data-b="0"]'); if (b && G.buttons[0]) autoArm(G.buttons[0].fn, kind, b); }
  /* автопоход: герой сам идёт к следующему монстру, сундуку или выходу (алтарь — только по желанию, книжка: B) */
  function autoOn() { return S.cfg.auto !== false; }
  function nextObjAuto() { var R = G.room; for (var i = 0; i < R.objs.length; i++) { var o = R.objs[i]; if ((o.type === 'mon' && !o.dead) || (o.type === 'chest' && !o.open) || o.type === 'exit') return i; } return R.objs.length - 1; }
  function autoGo(i) {
    var R = G.room, tok = R.idleTok = Math.random();
    setTimeout(function () { if (G.room === R && R.idleTok === tok && !R.mon && !G.modal && !BK && G.hero.target == null && G.scene === 'room') approach(i); }, fast() ? 250 : R.idx < 0 ? 1400 : 650);   /* в новой комнате — сначала дать её рассмотреть */
  }
  function roomIdle() {
    hideBubble(); focusOn(false); maybeGuard(); roomLabels();
    var R = G.room, i = autoOn() && R.mode !== 'clean' ? nextObjAuto() : nextObj(), o = R.objs[i];
    var what = o.type === 'mon' ? (o.boss ? 'босс «' + monName(o) + '»' : o.guard ? 'страж выхода (' + o.hp + ' ♥ — твои ошибки и подсказки)' : monName(o) + ' (' + o.hp + ' ♥)') : o.type === 'chest' ? 'сундук' : o.type === 'altar' ? 'алтарь знаний (прочитать раздел лекции)' : 'выход';
    var sec = R.room.sec;
    var st = D.stats(rq(R.room)), nm = R.room.errHall ? 'Зал ошибок' : R.room.boss ? 'Босс этажа' : 'Комната ' + (R.k + 1);
    var bs = [btn('Идти дальше', 'primary', 'Enter', function () { approach(i); })];
    if (caveOn(R.f)) bs.push(btn('🗺 Пещера', 'ghost', null, openCaveMap));
    if (R.mode === 'clean' && o.type === 'exit') bs.push(btn('Пройти ещё раз', 'ghost', null, function () { go('room', { f: R.f.n, k: R.k, again: 1 }); }));
    setPanel('<div class="row"><span class="tag">' + esc(nm) + '</span>' + (sec ? '<span class="tag teal">' + esc(sec.title) + '</span>' : '') + (st.clean ? '<span class="tag gold">чисто ✓</span>' : '') + '</div><p class="msg">' + esc(roomSummary()) + '. Дальше — ' + esc(what) + '.</p><p class="hint">Вопросы ' + (R.room.errHall ? 'зала' : 'комнаты') + ': ' + statLine(st) + '</p>', bs);
    if (autoOn() && R.mode !== 'clean' && !(o.type === 'altar')) autoGo(i);
  }
  /* ---------- МИРЫ ТЕМ: у каждой темы своя обстановка, свои монстры и свой босс ---------- */
  var THEME_ORDER = ['crypt', 'library', 'ice', 'swamp', 'lava', 'temple', 'shadow', 'blood'];
  var THEME_OFF = { arch: 0, phil: 1, ict: 3, cpp: 5 };
  var THEME_MONS = {
    crypt: ['skelet', 'tzombie', 'skeleton', 'necro', 'gskel', 'doc'],
    library: ['imp', 'tgoblin', 'pumpkin', 'doc', 'delf', 'eye'],
    ice: ['icezombie', 'iimp', 'iorc', 'eye', 'skelet', 'tzombie'],
    swamp: ['slug', 'tslug', 'muddy', 'pchort', 'pswamp', 'mushroom'],
    lava: ['fimp', 'forc', 'chort', 'orc', 'shaman', 'goblin'],
    temple: ['angel', 'gskel', 'lizard', 'dwarf', 'masked', 'eye'],
    shadow: ['schort', 'knight', 'delf', 'necro', 'wogol', 'skeleton'],
    blood: ['bnecro', 'fimp', 'chort', 'knight', 'orc', 'skeleton']
  };
  var THEME_BOSS = { crypt: ['zking', 'bzombie'], library: ['evilwiz', 'dshadow'], ice: ['dice'], swamp: ['dpoison', 'zking'], lava: ['demonslime', 'dfire', 'ochief'], temple: ['dgold', 'evilwiz'], shadow: ['swizard', 'dshadow'], blood: ['demonslime', 'dblood'] };
  function themeOf(f) {
    if (!f) return 'crypt'; if (f.exam) return 'blood'; if (f.rep) return 'temple'; if (f.arena) return THEME_ORDER[(f.batch || 0) % THEME_ORDER.length];
    var n = typeof f.n === 'number' ? f.n : 1; return THEME_ORDER[(n - 1 + (THEME_OFF[f.subj] || 0)) % THEME_ORDER.length];
  }
  function themeRoster(f) { return THEME_MONS[themeOf(f)]; }
  function themeBoss(f) { var b = THEME_BOSS[themeOf(f)], n = typeof f.n === 'number' ? f.n : 0; return b[n % b.length]; }
  /* эпичное появление босса: затемнение, табличка с именем, рык, тряска */
  function bossIntro(o, done) {
    if (fast()) { floater(A.MON[o.key].name + '!', o.x, 60, '#F09595'); return done(); }   /* быстрый режим: без таблички */
    var sw = $('sceneWrap'), el = document.createElement('div'); el.className = 'boss-title';
    el.innerHTML = '<small>' + esc((A.THEMES[themeOf(G.room.f)] || {}).name || 'Босс') + ' · ' + (o.rar != null ? 'босс' : 'босс темы') + '</small><b>' + esc(monName(o)) + '</b><span>' + o.hp + ' ♥</span>';
    sw.appendChild(el); sw.classList.remove('rage'); void sw.offsetWidth; sw.classList.add('rage'); setMon(o, 'attack'); sfx('guard');
    setTimeout(function () { el.classList.add('out'); }, 1700);
    setTimeout(function () { el.remove(); done(); }, 2100);
  }
  /* вторая фаза: на половине сердец босс вырастает, разгорается аура, стихия усиливается */
  function bossPhase2(m) {
    m.p2 = true; m.big = 1.15;
    var sw = $('sceneWrap'); sw.classList.remove('rage'); void sw.offsetWidth; sw.classList.add('rage');
    setTimeout(function () { floater('ВТОРАЯ ФАЗА!', m.x, 60, '#F09595'); bubbleAt('<b>' + esc(line(['Это была лишь разминка!', 'Теперь я серьёзен!', 'Узри мою истинную форму!', 'Ты меня разбудил…'], RUDE_RAGE)) + '</b>', m, 'say bad'); }, 650);
  }
  function approach(i) {
    var R = G.room, o = R.objs[i]; R.idx = i; R.idleTok = 0;
    var stop = o.type === 'mon' ? o.x - (A.MON[o.key].lm && A.MON[o.key].boss ? 92 : A.MON[o.key].lm ? 62 : A.MON[o.key].boss ? 66 : 50) : o.type === 'chest' ? o.x - 34 : o.type === 'altar' ? o.x - 30 : o.x - 26;
    setPanel('<p class="msg">Идём…</p>');
    walkTo(stop, function () {
      if (o.type === 'mon' && (o.boss || o.exam) && !o.intro) { o.intro = true; bossIntro(o, function () { if (G.room === R) { R.mon = o; R.monTurn = 0; ask(); } }); }
      else if (o.type === 'mon') { if (o.tier && !o.intro) { o.intro = true; floater((o.tier === 'mini' ? 'Мини-босс' : 'Эпический') + ' · ' + o.hp + ' ♥', o.x, 64, '#FAC775'); sfx('guard'); } R.mon = o; R.monTurn = 0; ask(); }
      else if (o.type === 'chest') openChest(o);
      else if (o.type === 'altar') useAltar(o);
      else exitRoom();
    });
  }

  /* --- «Кратко из лекции»: именно тот кусок лекции, который нужен для этого вопроса или задания --- */
  function blockText(b) { return b.t === 'code' || b.t === 'out' ? b.text : b.items ? b.items.join(' ') : b.rows ? b.rows.map(function (r) { return r.join(' '); }).join(' ') : (b.html || ''); }
  function briefHtml(matchText) {
    var R = G.room, qt = D.toks(matchText), mine = R.room.secs || [], bs = 0, bi = -1, bsec = null;
    R.f.texts.forEach(function (s) {
      var bonus = mine.indexOf(s) >= 0 ? 0.6 : 0;
      (s.blocks || []).forEach(function (b, i) {
        if (b.t === 'h') return;
        if (!b._tok) b._tok = D.toks(blockText(b));
        var sc = D.overlap(qt, b._tok); if (sc <= 0) return; sc += bonus;
        if (sc > bs) { bs = sc; bi = i; bsec = s; }
      });
    });
    R.briefSec = bsec || R.room.sec;
    /* у Архитектуры лекции короткие — отрывок показываем, только если он правда про этот вопрос */
    if (!bsec || bs < (R.f.syll ? 4 : 1.6)) return '';
    var bl = bsec.blocks, pick = [bl[bi]];
    if (/^(code|out)$/.test(bl[bi].t)) { if (bl[bi - 1] && /^(p|note|ul|ol)$/.test(bl[bi - 1].t)) pick.unshift(bl[bi - 1]); }
    else if (bl[bi + 1] && /^(code|out)$/.test(bl[bi + 1].t)) pick.push(bl[bi + 1]);
    return '<details class="brief"' + (R.briefOpen ? ' open' : '') + '><summary>Кратко из лекции</summary><div class="rich">' + D.blocks(pick) + '</div></details>';
  }
  /* откуда вопрос: «⭐ экзамен» — база преподавателя (будет на экзамене), «дополнительный» — придуман для тренировки */
  function srcKind(q) {
    var ex = String(q && q.ex || ''), src = (ex.match(/Источник:\s*([^\n]*)/) || [])[1] || '';
    if (/⭐/.test(ex) || /экзамен|база ФИК|OOP_2025|150 вопросов/i.test(src)) return 'exam';
    if (/дополнительн/i.test(src) || (D.subjId === 'arch' && !/⭐/.test(ex))) return 'add';
    return '';
  }
  /* маленькие значки над вопросом: ⭐ база / доп. · ✎ изменено (как было в файле) · ⚠ не точно (почему) — не мешают читать */
  function srcBadge(q) {
    var k = q && q.dop ? 'add' : srcKind(q), h = '';
    if (k === 'exam') h += '<span class="qm exam" title="Вопрос из базы преподавателя — такие будут на экзамене">⭐ база</span>';
    else if (k === 'add') h += '<span class="qm add" title="Дополнительный вопрос для тренировки (не из базы преподавателя)">доп.</span>';
    if (q && q.orig) h += '<button type="button" class="qm edit" data-qm="orig" title="Вопрос исправлен — показать, как было в файле">✎ изменено</button>';
    if (q && q.nt) h += '<button type="button" class="qm nt" data-qm="nt" title="Ответ спорный — показать почему">⚠ не точно</button>';
    if (!h) return '';
    return '<div class="qmeta">' + h + '</div>' +
      (q.orig ? '<div class="qm-box orig" data-box="orig" hidden><b>Как было в файле базы:</b><pre>' + esc(q.orig) + '</pre><small>Исправлено: опечатка, русская буква в коде, лишний текст или не было вариантов.</small></div>' : '') +
      (q.nt ? '<div class="qm-box nt" data-box="nt" hidden><b>⚠ Почему не точно:</b> ' + esc(q.nt) + '<br><small>Ответ оставлен как в базе — на экзамене, скорее всего, ждут его.</small></div>' : '');
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-qm]'); if (!b) return;
    var root = b.closest('.qmeta').parentNode, box = root.querySelector('[data-box="' + b.getAttribute('data-qm') + '"]');
    if (box) { box.hidden = !box.hidden; b.classList.toggle('on', !box.hidden); }
  });
  function wireBrief() { var R = G.room, det = panel.querySelector('details.brief'); if (det) det.ontoggle = function () { R.briefOpen = det.open; }; }
  function ask() {
    var R = G.room, m = R.mon, M = A.MON[m.key], it = m.items[0];
    if (!it) { m.dead = true; m.hp = 0; return goNext(); }
    R.monTurn++;
    var isTask = it.t === 't', t = isTask ? R.f.taskById[it.id] : null;
    focusOn(true);
    var head = '<div class="row"><span class="tag ' + (m.boss || m.strong || m.guard ? 'gold' : 'red') + '">' + esc(monName(m)) + (m.boss ? ' · босс' : m.guard ? ' · твои ошибки' : m.twin ? ' · похожие понятия' : m.sophist ? ' · вопрос наоборот' : m.strong ? ' · сильный' : '') + '</span><span class="tag">' + m.hp + ' ♥</span><span class="grow"></span>' + (isTask ? icoBtns(false) : trBtn()) + '</div>';
    R.assisted = false; R.ggl = false; R.dunno = false; R.hold = false; R.holdFn = null; R.fiftyUsed = false; R.hinted = false; R.tr = null; R.answered = false; R.liarOn = false;
    G.lastMonKey = m.key;
    if (it.t === 'l') return askLiar(head.replace(esc(monName(m)), '🎭 Лжец'), it);
    if (isTask) return askTask(head, t);
    var q = it.t === 'r' ? reverseQ(R.f, R.f.byId[it.id]) : R.f.byId[it.id]; R.q = q; R.recent.push(q.id); if (R.recent.length > 6) R.recent.shift();
    var right = q.type === 'keyboard' ? q.answer : (q.opts.filter(function (o) { return o.right; })[0] || {}).t;
    /* подсказки по нарастающей (см. HINT_T): книга, своя запись, Google.
       Ошибался здесь раньше — твоя запись раскрывается сразу после чтения; ошибался 2+ раз — сразу виден Google. */
    var rec = D.save.srs[q.id], errs = rec ? rec.w || 0 : 0, hadErr = !R.f.exam && !q.rev && (errs > 0 || D.isBad(q.id));
    if (!R.f.exam && R.f.texts && R.f.texts.length) briefHtml(q.q + ' ' + (right || ''));   /* только чтобы книга знала нужный раздел; «Кратко из лекции» больше не показываем */
    var brief = '';
    R.noteNow = hadErr;
    var h = head + tipHtml('q3') + srcBadge(q) + '<div class="qtext">' + D.md(q.q) + '</div>' + (q.img ? '<div class="qimg"><img src="' + esc(q.img) + '" alt="Картинка к вопросу"></div>' : '') + noteBlock(q);
    if (q.type === 'keyboard') h += '<div class="kb"><input id="kbIn" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Что выведет программа? Впиши ответ"><button class="btn primary" id="kbGo">Ответить<kbd>Enter</kbd></button></div>';
    else {
      var order = q.opts.map(function (_, i) { return i; }); for (var i = order.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var tt = order[i]; order[i] = order[j]; order[j] = tt; }
      R.order = order;
      h += '<div class="opts">' + order.map(function (oi, n) { return '<button class="opt" data-o="' + oi + '"><span class="n">' + (n + 1) + '</span><span>' + D.md(q.opts[oi].t) + '</span></button>'; }).join('') + '</div>';
    }
    var hasBook = R.f.texts && R.f.texts.length;
    /* «Загуглить» — крупная кнопка наверху, рядом с «Перевести»; появляется сама, если долго думаешь */
    h = h.replace('<span class="grow"></span>', '<span class="grow"></span><button class="ggl-btn" data-ql="ggl"' + (errs >= 2 ? ' data-hot' : ' hidden') + ' title="Объяснит ответ и каждый вариант">🔎 Загуглить</button>');
    /* книга видна всегда (спокойно, без мигания); если долго думаешь — подсвечивается */
    h += '<div class="qlinks">' + (hasBook ? '<button class="book-btn" data-ql="book"' + (hadErr ? ' data-hot' : '') + ' title="Прочитать лекцию по этой теме (B)">📖 Открыть книгу <small>лекция по теме</small></button>' : '') +
      noteBtn(q) + '<button class="linkbtn dunno" data-dunno title="Честно не знаю: покажу ответ и пояснение, вопрос ляжет на полку ошибок (сердечко не снимается)">🤷 Не знаю</button>' + '</div>' + brief;
    h += hotbarHtml();
    /* C++: кнопка «RU» — перевод в облачке включается и выключается в любой момент боя */
    if (D.subjId === 'cpp' && /[A-Za-z]{3,}/.test(q.q)) h = h.replace('<span class="grow"></span>', '<span class="grow"></span><button class="tr-cloud' + (cppTrOn() ? ' on' : '') + '" data-trc title="Перевод в облачке: показать / убрать" aria-pressed="' + cppTrOn() + '">RU</button>');
    setPanel(h); wireIco(); wireTr(); wireHotbar(); wireBrief(); R.trB = null; bubbleQ(q, m); autoTrBubble(q, m);
    var trc = panel.querySelector('[data-trc]'); if (trc) trc.onclick = function () { toggleCloudTr(); };
    hintTimers(R, q); recallFirst(R, q); petFifty(R, q);
    var kb0 = panel.querySelector('[data-dunno]'); if (kb0) kb0.onclick = function () { dunnoQ(q); };
    var nb0 = panel.querySelector('[data-note]'); if (nb0) nb0.onclick = function () { openNote(q); };
    if (S.cfg.autoTr) toggleTr();
    G.buttons = [];
    if (q.type === 'keyboard') { var inp = $('kbIn'); $('kbGo').onclick = function () { answer(norm(inp.value) === norm(q.answer), inp.value); }; inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('kbGo').click(); } }; if (matchMedia('(pointer:fine)').matches) setTimeout(function () { inp.focus({ preventScroll: true }); }, 50); }
    else {
      var nr = q.opts.filter(function (o) { return o.right; }).length;
      if (nr > 1) {
        /* несколько верных ответов: отмечаем нужное количество и жмём «Ответить» */
        R.sel = [];
        panel.querySelector('.opts').insertAdjacentHTML('beforebegin', '<p class="hint"><b>Выбери ' + nr + ' ответа</b>, потом нажми «Ответить».</p>');
        panel.querySelector('.opts').insertAdjacentHTML('afterend', '<div class="row" id="mRow" style="margin-top:10px"><button class="btn primary" id="mGo" disabled>Ответить<kbd>Enter</kbd></button></div>');
        var submit = function () { if (R.answered || R.sel.length !== nr) return; var r = $('mRow'); if (r) r.remove(); answer(R.sel.every(function (oi) { return q.opts[oi].right; }), R.sel.slice()); };
        panel.querySelectorAll('.opt').forEach(function (b) { b.onclick = function () { if (R.answered) return; var oi = +b.getAttribute('data-o'), i = R.sel.indexOf(oi); if (i >= 0) { R.sel.splice(i, 1); b.classList.remove('sel'); } else { R.sel.push(oi); b.classList.add('sel'); } $('mGo').disabled = R.sel.length !== nr; }; });
        $('mGo').onclick = submit; G.buttons = [btn('Ответить', 'primary', 'Enter', submit)];
      } else panel.querySelectorAll('.opt').forEach(function (b) { b.onclick = function () { var oi = +b.getAttribute('data-o'); answer(!!q.opts[oi].right, oi); }; });
    }
  }
  /* «✓ Знаю / Оставить» после верного ответа на вопрос с полки ошибок. Пока не выбрал — игра ждёт (автопереход стоит). */
  function knowAsk(R, q) {
    R.hold = true; R.holdFn = null;
    var v = panel.querySelector('.verdict:last-of-type') || panel.querySelector('.verdict'); if (!v) return;
    v.insertAdjacentHTML('afterend', '<div class="know-box"><span>📕 Этот вопрос лежит на <b>полке ошибок</b>. Точно запомнил?</span><button class="btn primary" data-kn>✓ Знаю — убрать с полки</button><button class="btn ghost" data-kl>Оставить</button></div>');
    var box = panel.querySelector('.know-box');
    var done = function (yes) {
      if (!R.hold) return; R.hold = false;
      if (yes) { D.knowErr(q.id); sfx('chest'); toast('📗 Книга вернулась на свою полку', '#9FE1CB'); box.innerHTML = '<span>📗 Убрано с полки ошибок — книга вернулась на полку темы.</span>'; }
      else box.innerHTML = '<span>📕 Оставлено на полке ошибок — встретится ещё.</span>';
      box.classList.add('decided');
      var fn = R.holdFn; R.holdFn = null; if (fn && G.room === R) setTimeout(fn, 900);
    };
    box.querySelector('[data-kn]').onclick = function () { done(true); };
    box.querySelector('[data-kl]').onclick = function () { done(false); };
  }
  /* «🤷 Не знаю»: честно сдаёшься — показываем ответ и пояснение, вопрос уходит на полку ошибок, сердечко не снимается */
  function dunnoQ(q) {
    var R = G.room; if (!R || R.answered || R.q !== q) return;
    R.dunno = true;
    if (q.type === 'keyboard') return answer(false, '');
    answer(false, -1);
  }
  function norm(s) { return String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ').replace(/[;.]$/, ''); }
  function askTask(head, t) {
    var R = G.room; R.task = t; R.taskAnswered = false; R.q = null;
    R.bubble = 'Реши задание' + (t.title ? ': «' + esc(t.title.replace(/\s·\s(лёгкая|средняя|сложная)$/, '')) + '»' : '') + ' <small>условие внизу</small>'; R.bubbleCls = 'more'; bubbleAt(R.bubble, R.mon, 'more');
    setPanel(head + '<div class="qtext">Задание' + (t.title ? ': ' + esc(t.title.replace(/\s·\s(лёгкая|средняя|сложная)$/, '')) : '') + '</div><div class="task-box rich">' + D.blocks(t.q) + '</div>' + briefHtml((t.title || '') + ' ' + D.blocks(t.q) + ' ' + D.blocks(t.a)) +
      '<div class="sol" id="sol">▸ Показать решение</div><p class="hint">Реши в голове или на бумаге, потом открой решение и честно отметь. «Знал» даёт больше IQ.</p>',
      [btn('Не знал', 'warn', null, function () { taskDone(false); }), btn('Знал', 'primary', null, function () { taskDone(true); })]); wireIco(); wireBrief();
    panel.insertAdjacentHTML('beforeend', hotbarHtml()); wireHotbar();
    $('sol').onclick = function () { var s = $('sol'); if (s.classList.contains('open')) return; s.classList.add('open'); s.innerHTML = '<div class="rich">' + D.blocks(t.a) + '</div>'; };
  }
  function taskDone(ok) {
    var R = G.room; if (R.taskAnswered) return; R.taskAnswered = true; R.answered = true;
    panel.querySelectorAll('[data-b]').forEach(function (b) { b.disabled = true; }); G.buttons = [];
    var s = $('sol'); if (s && !s.classList.contains('open')) s.click();
    panel.insertAdjacentHTML('beforeend', '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'Отлично! Сильный удар.' : 'Не страшно: решение перед тобой, разберись в нём. Задание легло на полку ошибок.') + '</div>');
    if (!ok) R.mistakes.push({ q: 'Задание: ' + (R.task.title || '').replace(/\s·\s(лёгкая|средняя|сложная)$/, ''), a: 'разбери решение в книжке / в задании' });
    D.record(R.task.id, ok); resolve(ok, 2, 'task');
  }

  function answer(ok, pickedIdx) {
    var R = G.room, q = R.q; if (R.answered) return; R.answered = true;
    var wasErr = D.isErr(q.id), clean = ok && !R.assisted;
    D.record(q.id, ok, R.assisted); if (R.f.exam) examAnswer(q, ok, pickedIdx);
    G.sessAns = (G.sessAns || 0) + 1; try { if (navigator.vibrate) navigator.vibrate(ok ? 15 : [30, 40, 30]); } catch (e) {}   /* лёгкая вибрация: верно — короткая, ошибка — двойная */
    if (!ok && !R.mistakes.some(function (x) { return x.md === q.q; })) R.mistakes.push({ q: shortQ(q.q), md: q.q, a: q.type === 'keyboard' ? q.answer : D.strip(D.md((q.opts.filter(function (o) { return o.right; })[0] || {}).t || '')) });
    if (R.reveal) R.reveal();
    var later = R.mon.guard ? 'Страж вернёт этот вопрос в конец очереди.' : 'Книга на полку не легла — вопрос вернётся позже, пока не ответишь сам.';
    var shelf = R.f.exam ? '' : ' 📕 Книга улетела на полку ошибок.';
    var again = R.f.exam ? 'Правильный ответ подсвечен зелёным. Ошибка не вернётся — разбор будет в конце.' + shelf : R.mon.guard ? later : 'Монстр задаст этот вопрос ещё раз через пару вопросов.' + shelf;
    var dunno = R.dunno ? '🤷 Не знаю — не страшно, вот ответ. ' : '';
    var exp = R.dunno && q.ex ? '<div class="ex-text dunno-ex">' + exHtml(q.ex) + '</div>' : '';
    var ggl = R.f.exam && ok && R.ggl ? ' С Гуглом — в балл не идёт.' : '';
    if (q.type === 'keyboard') {
      var inp = $('kbIn'); inp.disabled = true; $('kbGo').disabled = true;
      panel.querySelector('.kb').insertAdjacentHTML('afterend', '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'Верно!' + (R.assisted && !R.f.exam ? ' Но с подсказкой — ' + later : '') + ggl : dunno + (R.dunno ? '' : 'Неверно. ') + 'Правильный ответ: <code>' + esc(q.answer) + '</code>. ' + again) + '</div>' + exp);
    } else {
      panel.querySelectorAll('.opt').forEach(function (b) { var oi = +b.getAttribute('data-o'); b.disabled = true; b.classList.remove('sel'); if (q.opts[oi].right) b.classList.add('right'); else if (oi === pickedIdx || (Array.isArray(pickedIdx) && pickedIdx.indexOf(oi) >= 0)) b.classList.add('wrong'); });
      panel.querySelector('.opts').insertAdjacentHTML('afterend', '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'Верно! Удар!' + (R.assisted && !R.f.exam ? ' Но с подсказкой — ' + later : '') + ggl : dunno + (R.dunno ? '' : R.mon.guard ? 'Неверно. ' : (R.f.exam ? '✗ Неверно. ' : 'Почти! Запомни правильный ответ — он подсвечен зелёным. ')) + again) + '</div>' + exp);
    }
    /* верно ответил на вопрос с полки ошибок — спросить: «✓ Знаю» (книга вернётся на полку темы) или «Оставить» */
    if (clean && wasErr && !R.f.exam) knowAsk(R, q);
    resolve(ok, 1, 'q');
  }
  /* Верный ответ снимает одно сердечко монстра. Ошибка сердечко монстра НЕ снимает: монстр бьёт героя (−1 ♥),
     а вопрос возвращается к нему же через 3–5 вопросов — так все вопросы комнаты будут отвечены.
     Ошибки и ответы с подсказкой ещё раз спросит страж; страж не бьёт, ошибка у него — вопрос в конец очереди. */
  /* ---------- облачко у монстра: вопрос «говорит» монстр ----------
     Как в комиксе: сбоку от монстра на уровне его головы, хвостик к нему. Обычно справа
     (герой стоит слева); у края сцены — с той стороны, где больше места.
     Весь вопрос (даже длинный и с кодом) стараемся вместить: уменьшаем шрифт, при нужде
     облачко опускается ниже головы. Не влезло совсем — начало в облачке, полностью внизу.
     Кнопка «…» опускает вопрос в панель (облачко сворачивается в «…»), выбор запоминается. */
  function bubbleAt(html, m, cls, fit) {
    var el = $('bubble'); if (!m) { hideBubble(); return false; }
    var M = A.MON[m.key], hw = M.boss ? 30 : M.lm ? 24 : 16, head = monTop(m) + 10;
    var rx = (m.x + hw + 4) / A.W * 100, lx = (m.x - hw - 4) / A.W * 100, wr = 100 - rx - 2, wl = lx - 2;
    var right = fit ? wr >= wl || wr >= 45 : wr >= 32 || wr >= wl;
    el.className = (right ? 'side-r' : 'side-l') + (cls ? ' ' + cls : '');
    el.style.left = right ? rx.toFixed(1) + '%' : '';
    el.style.right = right ? '' : (100 - lx).toFixed(1) + '%';
    el.style.maxWidth = 'min(' + Math.max(28, right ? wr : wl).toFixed(1) + '%, ' + (fit ? 560 : 460) + 'px)';
    var bot = Math.max(4, (A.H - head - 14) / A.H * 100);
    el.style.bottom = bot.toFixed(1) + '%'; el.style.fontSize = '';
    el.innerHTML = html; el.hidden = false;
    var up = el.querySelector('[data-bup]'); if (up) up.onclick = function () { S.cfg.bubbleDown = false; D.persist(); var R = G.room; if (R && R.q && R.mon) { bubbleQ(R.q, R.mon); if (!R.trB) autoTrBubble(R.q, R.mon); } };
    var dn = el.querySelector('[data-bdown]'); if (dn) dn.onclick = function () { S.cfg.bubbleDown = true; D.persist(); var R = G.room; if (R && R.q && R.mon) bubbleQ(R.q, R.mon); };
    return fit ? fitBubble(el, bot) : true;
  }
  /* уменьшаем шрифт, пока облачко не влезет в сцену; потом пробуем опустить его ниже */
  function fitBubble(el, bot) {
    var H = $('sceneWrap').clientHeight; if (!H) return true;
    var fs = parseFloat(getComputedStyle(el).fontSize), fits = function () { return el.offsetHeight <= H * (1 - bot / 100) - 6; };
    for (var f = fs; !fits() && f > 11; f -= 1) el.style.fontSize = (f - 1) + 'px';
    if (fits()) return true;
    bot = 3; el.style.bottom = '3%'; el.style.fontSize = '';
    for (f = fs; !fits() && f > 10; f -= 1) el.style.fontSize = (f - 1) + 'px';
    return fits();
  }
  function hideBubble() { var el = $('bubble'); el.hidden = true; el.innerHTML = ''; }
  /* поворот телефона / смена размера окна — заново подгоняем облачко */
  window.addEventListener('resize', function () {
    clearTimeout(G.bubT); G.bubT = setTimeout(function () { var R = G.room; if (G.scene === 'room' && R && R.mon && R.q && !R.answered && !appEl.classList.contains('watch')) bubbleQ(R.q, R.mon); }, 150);
  });
  var B_DOWN = '<button class="b-tog" data-bdown title="Опустить вопрос вниз" aria-label="Опустить вопрос вниз">…</button>';
  function bubbleQ(q, m) {
    var R = G.room, qt = panel.querySelector('.qtext');
    if (qt) qt.classList.remove('in-bubble');
    if (S.cfg.bubbleDown) { R.bubble = '<button class="b-tog" data-bup title="Показать вопрос в облачке" aria-label="Показать вопрос в облачке">…</button>'; R.bubbleCls = 'mini'; bubbleAt(R.bubble, m, 'mini'); return; }
    /* перевод (C++): оригинал, под ним перевод — если уже пришёл */
    var trHtml = R.trB && R.trB.q === q ? '<div class="b-tr">' + D.md(R.trB.text) + '</div>' : '';
    var twinNote = m.twin ? '<small class="b-twin">' + (m.items.length === m.max && m.max > 1 ? 'Нас ' + m.max + ' похожих — не перепутай!' : 'А теперь похожее понятие!') + '</small>' : q.rev ? '<small class="b-twin">Я Софист: ответ знаю, а вопрос угадай!</small>' : '';
    R.bubble = B_DOWN + twinNote + D.md(q.q) + trHtml; R.bubbleCls = 'q';
    if (trHtml && !bubbleAt(R.bubble, m, 'q', true)) R.bubble = B_DOWN + D.md(q.q);
    if (bubbleAt(R.bubble, m, 'q', true)) { if (qt) qt.classList.add('in-bubble'); return; }
    var plain = plainText(q.q);
    R.bubble = B_DOWN + esc(plain.slice(0, 120).replace(/\s+\S*$/, '')) + '… <small>полностью внизу</small>'; R.bubbleCls = 'more';
    bubbleAt(R.bubble, m, 'more', true);
  }
  /* C++ (вопросы на английском): сразу переводим и кладём перевод в облачко под оригинал,
     а к вариантам — мелкой строкой под каждым. Код не переводится и не дублируется. */
  /* перевод C++ в облачке по умолчанию выключен — привыкаем к английскому; включается кнопкой RU или в настройках */
  function cppTrOn() { return S.cfg.cppTr === true; }
  function toggleCloudTr() {
    var R = G.room; S.cfg.cppTr = !cppTrOn(); D.persist();
    var b = panel.querySelector('[data-trc]'); if (b) { b.classList.toggle('on', cppTrOn()); b.setAttribute('aria-pressed', cppTrOn()); }
    if (!R || !R.q || !R.mon) return;
    if (cppTrOn()) autoTrBubble(R.q, R.mon, true);
    else { R.trB = null; bubbleQ(R.q, R.mon); panel.querySelectorAll('.o-tr').forEach(function (e) { e.remove(); }); }
  }
  function autoTrBubble(q, m, force) {
    var R = G.room;
    if (D.subjId !== 'cpp' || !cppTrOn() || S.cfg.autoTr || (S.cfg.bubbleDown && !force)) return;
    var prose = q.q.replace(/```[\s\S]*?```/g, ' ').trim(); if (!/[A-Za-z]{3,}/.test(prose)) return;
    X.trQuestion(q, S.cfg.trLang).then(function (d) {
      if (G.room !== R || R.q !== q || (R.answered && !force) || R.mon !== m) return;
      var text = String(d.q || '').replace(/```[\s\S]*?```/g, ' ').replace(/\n{2,}/g, '\n').trim();
      if (text && text !== prose) { R.trB = { q: q, text: text }; bubbleQ(q, m); }
      panel.querySelectorAll('.opt').forEach(function (b) {
        var oi = +b.getAttribute('data-o'), o = q.opts[oi], t = d.o && d.o[oi];
        if (!o || !t || t === o.t || X.isCodeLike(o.t) || b.querySelector('.o-tr')) return;
        b.lastElementChild.insertAdjacentHTML('beforeend', '<small class="o-tr">' + D.md(t) + '</small>');
      });
    }).catch(function () {});
  }
  function bubbleSay(text, cls) { var R = G.room; if (R && R.mon) bubbleAt('<b>' + esc(text) + '</b>', R.mon, 'say ' + cls); }
  var SAY_OK = ['Ай!', 'Ой, больно!', 'Угадал…', 'Ну ладно, верно!', 'Ух!', 'Это было больно!', 'Откуда ты знаешь?!', 'Повезло тебе…', 'Ауч!', 'Неплохо, неплохо…', 'Кто тебя учил?!', 'Ладно, засчитано…'];
  var SAY_BAD = ['Ха! Мимо!', 'Неверно! Получай!', 'Не угадал!', 'Хе-хе, ошибка!', 'Двойка тебе!', 'Иди учи!', 'Ха-ха, даже близко нет!', 'Пересдача!', 'Мимо кассы!', 'Не то, совсем не то!', 'Ошибочка вышла!', 'Конспект открой!'];
  var SAY_DIE = ['Нееееет!', 'Я ещё вернусь…', 'Как ты узнал?!', 'Ты… слишком умный…', 'Мама, он всё выучил!', 'Не может быть!', 'Я повержен…', 'Это конец…', 'Передайте боссу… он умный…', 'Как же так?!', 'Сдаюсь!', 'Ты сдашь этот РК…'];
  var SAY_CHEAT = ['Это нечестно!', 'Ты подсмотрел!', 'Нечестно, с подсказкой!', 'Так и я могу!', 'Жульничество!'], SAY_GUARD_CHEAT = ['С подсказкой не считается.', 'Сам-то знаешь? Спрошу ещё.'];
  var SAY_EXAM = ['Экзамен окончен… посмотрим, что ты набрал.', 'Время сдавать зачётку!', 'Ты дошёл до конца. Неплохо…'];
  var SAY_BOSS = ['Невозможно!', 'Ты прошёл всю тему?!', 'Я… повержен…'], SAY_GUARD = ['Ещё встретимся…', 'Я вернусь, когда ты ошибёшься.', 'Сегодня ты сильнее. Пока!', 'Жди меня у следующей двери…', 'Запомнил тебя. До встречи!', 'Исчезаю… но не навсегда.'];
  /* фразы выдаются «колодой»: пока не прозвучат все, ни одна не повторится, и новая колода не начнётся с только что сказанной */
  var BAGS = [];
  function pick(a) {
    if (!a || !a.length) return '';
    if (a.length < 3) return a[Math.floor(Math.random() * a.length)];
    var bag = a._bag;
    if (!bag || !bag.length) {
      bag = a.slice(); for (var i = bag.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = bag[i]; bag[i] = bag[j]; bag[j] = t; }
      if (bag[bag.length - 1] === a._last) { var x = bag.pop(); bag.unshift(x); }
      a._bag = bag;
    }
    a._last = bag.pop(); return a._last;
  }
  /* 18+: монстры матерятся (по умолчанию включено, выключается в Настройках) */
  function rude() { return S.cfg.rude !== false; }
  var RUDE_HIT = ['Сука, больно!', 'Блядь!', 'Ёб твою мать!', 'Ах ты ж сука!', 'Пиздец, как больно!', 'Да ну нахуй!', 'Твою ж мать!', 'Ебать, ты сильный!',
    'Ебать мой лысый череп!', 'Охуеть, вот это удар!', 'Ахуеть не встать!', 'Какого хуя?!', 'Ёбаный в рот!', 'Мать вашу, больно же!', 'Ебать-колотить!', 'Ой, бля…',
    'Сука, прям в печень!', 'Нихуя себе ты дерёшься!', 'Ёперный театр!', 'Хуяк — и я лежу…', 'Ёпта, полегче!', 'Да ёб твою налево!', 'Блядь, за что так сильно?!'];
  var RUDE_DIE = ['Пиздец…', 'Ну нахуй эту учёбу…', 'Ёбаный отличник!', 'Хуёво мне…', 'Пиздец, он всё выучил!', 'Сука… я ещё вернусь…', 'Блядь, за что?!',
    'Пиздец подкрался незаметно…', 'Ёбаный рот этого подземелья!', 'Это фиаско, братан…', 'Всё, пиздец, я сдох.', 'Иди нахуй со своими знаниями!',
    'Блядская учёба меня убила…', 'Хуй тебе, а не реванш… а, нет, это мне…', 'Мама, роди меня обратно, блядь!', 'Сука, отличник ебучий!', 'Я ж только пришёл, блядь…',
    'Охуеть, меня победил студент…', 'Ну и нахуя я сюда вылез…', 'Пиздец котёнку…'];
  var RUDE_BAD = ['Хуйню ответил!', 'Учи, блядь!', 'Опять хуйня!', 'Пиздец ты гений…', 'Нихуя ты не знаешь!', 'Ха! Мимо, лошара!',
    'Чё ты, блядь, несёшь?!', 'Ебать ты лох!', 'Хуй тебе, а не пятёрка!', 'Ну ты и долбоёб, конечно!', 'Пиздец, кто тебя учил?!', 'Охуенный ответ… нет.',
    'Получай, умник хренов!', 'Ебать, мимо кассы!', 'С таким ответом — только нахуй с пары!', 'Да ты ебанутый!', 'Ой, бля, позорище!', 'Хуёвенько, дружок!',
    'Иди учи, ебать тебя в сессию!', 'Пиздёж и провокация!'];
  var RUDE_CHEAT = ['Сука, ты подсмотрел!', 'Читер ебаный!', 'Нихуя себе, с подсказкой!', 'Так нечестно, блядь!', 'Гугл за тебя ответил, пиздабол!',
    'Ебать, шпаргалка!', 'Сам-то нихуя не знаешь!', 'Это пиздец как нечестно!', 'Списывать — хуёво, братан!', 'Блядь, опять с подсказкой!'];
  var RUDE_RAGE = ['Ну всё, сука, держись!', 'Ебать, ты меня взбесил!', 'Слуги, нахуй его!', 'Пиздец тебе!', 'Ёб твою мать, сейчас ты получишь!',
    'Охуел совсем?! Взять его!', 'Я тебя, блядь, урою!', 'Сука, ну держись теперь!', 'Мать вашу, сюда, ко мне!'];
  var RUDE_GUARD = ['Ещё встретимся, сука…', 'Я вернусь, блядь!', 'Запомнил тебя, умник хренов.', 'Пиздец, опять всё исправил…',
    'Ладно, нахуй, проходи.', 'Сука, умный стал…', 'Хуй с тобой, иди дальше.', 'Ёб твою мать, всё исправлено…'];
  function line(norm, rudeSet) { return rude() && rudeSet && Math.random() < 0.5 ? pick(rudeSet) : pick(norm); }

  /* после ответа панель ненадолго гаснет, чтобы было видно удар героя или атаку монстра */
  var WATCH_MS = 4400;   /* пауза «посмотреть, что случилось» после ответа (было 1,5 с — слишком быстро) */
  function fast() { return S.cfg.fast === true; }   /* быстрый режим: короткие паузы и анимации */
  function wms() { return fast() ? 550 : WATCH_MS; }
  function watchHit(ms) {
    appEl.classList.add('watch'); clearTimeout(G.watchT);
    var low = window.innerWidth < 900 && !appEl.classList.contains('focus');
    if (low) window.scrollTo({ top: 0, behavior: 'smooth' });
    G.watchT = setTimeout(function () {
      appEl.classList.remove('watch');
      var R = G.room; if (R && R.mon && !R.mon.dead && R.bubble) bubbleAt(R.bubble, R.mon, (R.bubbleCls || '') + ' past', R.bubbleCls !== 'mini'); else hideBubble();
      if (low && G.scene === 'room') panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, ms || wms());
  }
  function resolve(ok, power, kind) {
    var R = G.room, m = R.mon, it = m.items.shift(), clean = ok && !R.assisted; peek(); watchHit();
    R.turns++;
    D.touchStreak();
    if (m.guard) { if (clean) R.fixed++; else m.items.push(it); }
    else {
      if (!ok && m.exam) { /* экзамен: каждый вопрос один раз, ошибка не возвращается */ }
      else if (!ok) { var pos = Math.min(m.items.length, 2 + Math.floor(Math.random() * 3)); m.items.splice(pos, 0, it); var ek = it.t + it.id; R.errs[ek] = (R.errs[ek] || 0) + 1; R.errItem[ek] = it; }
      else if (R.assisted && !R.cheats.some(function (x) { return x.t === it.t && x.id === it.id; })) R.cheats.push(it);
    }
    /* реплика монстра: последний верный ответ его добивает — тогда «Нееееет!» и т. п. */
    var kill = !m.items.length && (m.guard ? clean : ok);
if (kill && m.guard) watchHit(tpms() + 300);   /* страж исчезает дольше — панель и облачко ждут конца телепорта */
    /* верно, но с подсказкой (Google, 50/50, лампа, ИИ…) — монстр возмущается */
    if (ok && R.assisted) bubbleSay(m.guard ? pick(SAY_GUARD_CHEAT) : line(SAY_CHEAT, RUDE_CHEAT), 'cheat');
    else if (kill) bubbleSay(m.exam ? pick(SAY_EXAM) : m.guard ? line(SAY_GUARD, RUDE_GUARD) : m.boss ? line(SAY_BOSS, RUDE_DIE) : line(SAY_DIE, RUDE_DIE), 'die');
    else bubbleSay(m.guard ? (ok ? 'Верно. Исправлено.' : 'Неверно. Спрошу ещё раз.') : ok ? line(SAY_OK, m.exam ? null : RUDE_HIT) : line(SAY_BAD, m.exam ? null : RUDE_BAD), ok ? 'ok' : 'bad');
    R.run = clean ? (R.run || 0) + 1 : 0;
    if (R.run && R.run % LUCK_RUN === 0) setTimeout(luckChest, 700);
    else if (clean && R.run >= LUCK_RUN - 3) setTimeout(function () { floater('Серия ' + R.run + ' — до сундука удачи ' + (LUCK_RUN - R.run % LUCK_RUN), 240, 60, '#97C459'); }, 500);
    var drop = function () { m.hp = m.items.length; if (m.boss && !m.exam && !m.p2 && m.hp > 0 && m.hp <= Math.ceil(m.max / 2) && m.max >= 4) bossPhase2(m); if (!m.hp) { m.dead = true; if (m.guard) { m.tpAt = now(); m.state = 'idle'; m.st = m.tpAt; sfx('chest'); } else { setMon(m, 'death'); sfx('kill'); } } };
    if (ok) {
      R.right++;
      if (!m.exam && !R.assisted) { if (S.hp < S.maxHp && petProc('heal')) { S.hp++; setTimeout(hud, 400); } else if (petProc('coin')) { S.iq += 3; R.iq += 3; } }
      var hw = X.hit(power, m), bonus = Math.min(20, Math.max(0, hw.dmg - power) * 2); R.crit = (R.combo >= 1.5 && Math.random() < (R.combo - 1));
      if (hw.note) setTimeout(function () { floater(hw.note, m.x, 90, '#FF9600'); }, 260);
      R.combo = Math.min(3, Math.round((R.combo + 0.1) * 10) / 10); if (R.combo >= 1.3) setTimeout(function () { floater('комбо ×' + R.combo.toFixed(1), G.hero.x, 70, '#FAC775'); }, 380);
      var gain = Math.round(2 * R.combo) + (kind === 'task' ? 3 : 0) + bonus + (R.crit ? 3 : 0); S.iq += gain; R.iq += gain;
      heroAttack(function () {
        sfx('hit'); var before = m.hp; drop(); if (m.hp && m.hp < before) setMon(m, 'hit');
        if (m.hp < before) floater((R.crit ? 'КРИТ! ' : '') + '−1 ♥', m.x, 120, R.crit ? '#FF9600' : '#FFD25A');
        else floater('с подсказкой — не засчитано', m.x, 120, '#B4B2C4');
        floater('+' + gain + ' IQ', m.x + 20, 150, '#CECBF6');
        if (!m.guard && R.assisted && !m.exam) setTimeout(function () { floater('с подсказкой — вернётся позже', m.x, 90, '#FAC775'); }, 300);
        D.persist(); hud(); bump();
        afterAnswer(true);
      });
    } else {
      R.wrong++; R.combo = 1;
      if (!m.guard && !R.dunno) setMon(m, 'attack');
      if (!m.exam) setTimeout(function () { floater('📕 → полка ошибок', 240, 50, '#F09595'); }, 700);
      setTimeout(function () {
        if (m.guard) { floater('страж не бьёт — вопрос в конец очереди', m.x, 110, '#FAC775'); D.persist(); hud(); return afterAnswer(false); }
        if (R.dunno && !m.exam) { floater('честно — сердечко цело', G.hero.x, 110, '#9FE1CB'); drop(); floater('вопрос вернётся', m.x, 90, '#FAC775'); D.persist(); hud(); return afterAnswer(false); }
        sfx('hurt');
        if (m.exam) { G.hero.hurtAt = now(); floater('✗ неверно', G.hero.x, 110, '#F09595'); drop(); D.persist(); hud(); return afterAnswer(false); }   /* экзамен: бьёт для вида, сердечки не тратятся */
        if (S.shieldOn) { S.shieldOn = false; floater('Щит выдержал!', G.hero.x, 110, '#85B7EB'); }
        else if (petProc('second')) { floater('сердечко цело', G.hero.x, 110, '#9FE1CB'); }
        else { var cost = X.hurtCost(); S.hp = Math.max(0, S.hp - cost); G.hero.hurtAt = now(); floater('−' + cost + ' ♥', G.hero.x, 110, '#F09595'); }
        if (S.hp <= 0 && X.take('feather')) { S.hp = 3; setTimeout(function () { floater('Перо феникса! +3 ♥', G.hero.x, 80, '#FF9600'); }, 400); }
        drop(); floater('вопрос вернётся', m.x, 90, '#FAC775');
        D.persist(); hud(); afterAnswer(false);
      }, A.MON[m.key].lm ? 420 : 260);
    }
  }
  function afterAnswer(ok) {
    var R = G.room, m = R.mon;
    if (R.f.exam) {   /* экзамен: только «Следующий вопрос»; последний ответ — разбор */
      if (!m.items.length) { var row1 = document.createElement('div'); row1.className = 'row'; row1.style.marginTop = '10px'; row1.innerHTML = '<span class="hint">Это был последний вопрос — считаем результат…</span>'; panel.appendChild(row1); return setTimeout(function () { if (G.room === R) finishExamHall(false); }, tpms() + 600); }
      G.buttons = [btn('Следующий вопрос', 'primary', 'Enter', ask)];
      var row2 = document.createElement('div'); row2.className = 'row'; row2.style.marginTop = '12px'; row2.innerHTML = '<button class="btn primary" data-nx>Следующий вопрос<kbd>Enter</kbd></button>';
      panel.appendChild(row2); row2.querySelector('[data-nx]').onclick = ask; autoNext(R, m, ask, ok, row2.querySelector('[data-nx]')); return;
    }
    if (S.hp <= 0) return setTimeout(defeat, 500);
    if (m.mimic && m.dead) return setTimeout(function () { if (G.room === R) { R.mon = null; mimicLoot(); } }, wms());
    if (shouldRage(m, R)) return setTimeout(function () { if (G.room === R && R.mon === m) bossRage(m); }, wms());
    var btns = [];
    if (m.dead && m.boss) btns.push(btn('Босс повержен! Открыть железный сундук', 'primary', 'Enter', function () { R.mon = null; bossLoot(); }));
    else if (m.dead && ok && !R.assisted) {
      /* верный ответ добил монстра — сразу идём дальше; «Объясни» успеет остановить переход */
      G.buttons = []; var row0 = document.createElement('div'); row0.className = 'row'; row0.style.marginTop = '10px';
      row0.innerHTML = '<span class="hint">' + esc(monName(m)) + (m.guard ? ' исчез в облаке искр…' : ' повержен…') + '</span>' + (R.q ? '<button class="btn ghost" data-ex0>📖 Объясни</button>' + (tryOk(R.q) ? '<button class="btn ghost" data-try0>🧪 Попробовать</button>' : '') : '');
      panel.appendChild(row0); var q0 = R.q, exb = row0.querySelector('[data-ex0]'), trb = row0.querySelector('[data-try0]'); if (exb) exb.onclick = function () { openExplain(q0); }; if (trb) trb.onclick = function () { openTry(q0); };
      /* пауза: видно, что случилось; дальше — только кнопкой (события не пролистываются сами) */
      setTimeout(function () {
        if (G.room === R && R.mon === m) { G.buttons = [btn('Дальше', 'primary', 'Enter', goNext)]; var nb = document.createElement('button'); nb.className = 'btn primary'; nb.innerHTML = 'Дальше<kbd>Enter</kbd>'; nb.onclick = goNext; row0.appendChild(nb); autoArm(goNext, 'event', nb); var hn = row0.querySelector('.hint'); if (hn) hn.textContent = monName(m) + (m.guard ? ' исчез в облаке искр.' : ' повержен!'); }
      }, m.guard ? tpms() + 800 : wms() + 500);
      return;
    }
    else if (m.dead) btns.push(btn('Дальше', 'primary', 'Enter', goNext));
    else btns.push(btn('Следующий вопрос', 'primary', 'Enter', ask));
    if (R.q) { var qx = R.q; btns.push(btn('📖 Объясни', 'ghost', null, function () { openExplain(qx); })); btns.push(btn('🔎 Google', 'ghost', null, function () { openGoogle(qx); }));  if (tryOk(qx)) btns.push(btn('🧪 Попробовать', 'ghost', null, function () { openTry(qx); })); }
    var row = document.createElement('div'); row.className = 'row'; row.style.marginTop = '12px';
    row.innerHTML = btns.map(function (b, i) { return '<button class="btn ' + b.cls + '" data-b2="' + i + '">' + esc(b.label) + (b.key ? '<kbd>' + b.key + '</kbd>' : '') + '</button>'; }).join('');
    panel.appendChild(row); G.buttons = btns;
    row.querySelectorAll('[data-b2]').forEach(function (el) { el.onclick = function () { btns[+el.getAttribute('data-b2')].fn(); }; });
    var el0 = row.querySelector('[data-b2="0"]');
    if (m.dead) autoArm(btns[0].fn, 'event', el0); else autoNext(R, m, btns[0].fn, ok, el0);   /* ошибка — ждём дольше, чтобы успеть понять (или загуглить) */
  }
  function bump() { var e = $('hudCombo'); e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); }
  function setMon(m, st) { m.state = st; m.st = now(); var d = A.monDur(m.key, st); if (st !== 'death') setTimeout(function () { if (m.state === st) { m.state = 'idle'; m.st = now(); } }, d); }
  function heroAttack(onHit) { var h = G.hero; h.attackAt = now(); setTimeout(onHit, 230); }
  /* Мимик: иногда сундук оказывается монстром — 2–3 вопроса темы; победил — двойная добыча */
  var MIMIC_CHANCE = 0.18;
  function maybeMimic(o) {
    var R = G.room; if (o.mimicChecked || R.f.exam) return false; o.mimicChecked = true;
    if (Math.random() > MIMIC_CHANCE) return false;
    var ids = orderIds(poolIds(R.f)).slice(0, 2 + Math.floor(Math.random() * 2)); if (!ids.length) return false;
    var m = mkMon('mimic', ids.map(qi), { mimic: true }); m.x = o.x; m.state = 'attack'; m.st = now();
    R.objs[R.objs.indexOf(o)] = m; R.mon = m; R.monTurn = 0; roomLabels(); sfx('guard');
    floater('Это МИМИК!', m.x, 70, '#F09595');
    bubbleAt('<b>' + esc(line(['Сюрприз! Я не сундук!', 'Попался, жадина!', 'Хотел добычу? Заработай!'], RUDE_RAGE)) + '</b>', m, 'say bad');
    setTimeout(function () { if (G.room === R && R.mon === m) ask(); }, 1600);
    return true;
  }
  function mimicLoot() {
    var R = G.room, L1 = X.loot('chest'), L2 = X.loot('chest'), L = { iq: L1.iq + L2.iq, items: L1.items.concat(L2.items), weapon: L1.weapon || L2.weapon };
    R.iq += L.iq; sfx('chest'); D.persist(); hud(); roomLabels();
    setPanel('<div class="qtext">Мимик повержен — двойная добыча!</div>' + lootHtml(L), [btn('Идти дальше', 'primary', 'Enter', goNext), btn('Рюкзак', 'ghost', null, openBag)]); autoLoot();
  }
  function openChest(o) {
    if (maybeMimic(o)) return;
    var R = G.room, L = X.loot('chest'), gain = L.iq;
    o.open = true; o.openAt = now(); R.iq += gain; sfx('chest');
    var info = roomInfo(R.f, R.k); info.chest = true; S.rooms[rkey(R.f, R.k)] = info; D.persist(); hud();
    floater('+' + gain + ' IQ', o.x, 150, '#CECBF6');
    setPanel('<div class="qtext">Сундук открыт!</div>' + lootHtml(L), [btn('Идти дальше', 'primary', 'Enter', goNext), btn('Рюкзак', 'ghost', null, openBag)]); autoLoot();
  }
  function stars(m) { return m >= 85 ? '★★★' : m >= 50 ? '★★☆' : m > 0 ? '★☆☆' : '☆☆☆'; }
  function exitRoom() {
    focusOn(false);
    var R = G.room, f = R.f, isErr = R.mode === 'err', boss = R.room.boss, info = isErr ? {} : roomInfo(f, R.k), first = !isErr && !info.done;
    if (!isErr) { info.done = true; S.rooms[rkey(f, R.k)] = info; }
    if (caveOn(f) && !isErr) {   /* пещера: без экрана итогов — сразу картинка спуска в следующую комнату; после босса — праздник */
      var run = caveRun(f), n = caveN(f); run.cleared[R.k] = true; S.iq += 3; D.persist(); hud(); sfx("ok");
      if (R.k >= n) { run.at = n; D.persist(); return caveDone(f); }
      var nk = R.k + 1; while (nk < n && run.cleared[nk]) nk++;
      run.at = nk; D.persist();
      return caveTransition(f, R.k, nk, function () { go("room", { f: f.n, k: nk }); });
    }
    if (isErr) R.room.qs = D.badIds(f);
    var st = D.stats(rq(R.room));
    sfx(st.clean ? 'win' : 'ok');
    var bonus = first ? 10 : st.clean && !R.st0.clean ? 15 : 3; S.iq += bonus; R.iq += bonus; D.persist(); hud();
    var m = D.mastery(rq(R.room)), next = isErr || boss ? null : f.rooms[R.k + 1], acc = R.right + R.wrong ? Math.round(R.right / (R.right + R.wrong) * 100) : 100;
    var title = isErr ? (st.bad ? 'Зал ошибок пройден' : 'Все ошибки исправлены! Зал заперт') : st.clean ? (boss ? 'Босс повержен — этаж под контролем!' : 'Комната чиста ✓') : (boss ? 'Босс этажа повержен!' : 'Комната пройдена!');
    var h = '<div class="sum-head"><div><div class="qtext">' + esc(title) + '</div>' + (isErr ? '' : '<div class="sum-stars">' + stars(m) + '</div>') + '</div>' +
      '<div class="sum-cards"><div><b>' + R.right + '</b><span>верно</span></div><div><b>' + R.wrong + '</b><span>ошибок</span></div><div><b>' + acc + '%</b><span>точность</span></div><div class="iq"><b>+' + R.iq + '</b><span>IQ</span></div></div></div>' + (isErr ? '' :
      '<div class="sum-bar"><span>Освоение темы комнаты</span><div class="mbar"><i class="was" style="width:' + R.m0 + '%"></i><i class="now" style="width:' + Math.max(0, m - R.m0) + '%;left:' + R.m0 + '%"></i></div><span>' + R.m0 + '% → <b>' + m + '%</b></span></div>');
    if (R.mistakes.length) {
      h += '<div class="sum-mist"><b>Здесь были ошибки — запомни ответы</b><ul>' + R.mistakes.slice(0, 6).map(function (x) { return '<li><div class="mq">' + (x.md ? D.md(x.md) : esc(x.q)) + '</div><em>Ответ: ' + esc(x.a) + '</em></li>'; }).join('') + '</ul>' + (R.fixed ? '<p class="hint">Страж заставил тебя ответить на них самому — исправлено: ' + R.fixed + '.</p>' : '') + '</div>';
    } else h += '<p class="msg">Ни одной ошибки — отлично!</p>';
    var again = [];
    if (isErr) {
      h += '<p class="wave-msg' + (st.bad ? '' : ' ok') + '">' + (st.bad ? 'В зале ещё ждут ' + st.bad + ' ' + plural(st.bad, 'ошибка', 'ошибки', 'ошибок') + ' — можно зайти ещё раз.' : 'Ошибок этой лекции больше нет.') + '</p>';
      if (st.bad) again.push(btn('Ещё раз в зал ошибок', 'ghost', null, function () { go('room', { f: f.n, k: 'err' }); }));
    } else if (st.clean) {
      h += '<p class="wave-msg ok">Чисто ✓ — все вопросы ' + (boss ? 'лекции' : 'комнаты') + ' увидены, ошибок нет.</p>';
    } else {
      h += '<p class="wave-msg">' + (boss ? 'В лекции' : 'В комнате') + ' ещё остались вопросы, которые тебе пока не попадались' + (st.unseen ? ' (' + st.unseen + ')' : '') + (st.bad ? (st.unseen ? ' и ' : ' — ') + st.bad + ' к повтору' : '') + '. Пройди ' + (boss ? 'босса' : 'комнату') + ' ещё раз, чтобы закрыть тему целиком — или иди дальше и вернись потом.</p>';
      again.push(btn('Ещё раз здесь', 'ghost', null, function () { go('room', { f: f.n, k: R.k, again: 1 }); }));
    }
    var nextF = modeFloors().filter(function (x) { return x.n > f.n; })[0];
    var fst = D.stats(poolIds(f)); if (fst.clean) h += '<p class="wave-msg ok">🏅 ' + esc(fname(f)) + ' — пройдено начисто!</p>';
    /* золотой сундук: первый раз тема пройдена начисто (все вопросы увидены, ни одной ошибки) — богатая награда и медаль на двери */
    S.gold = S.gold || {};
    if (fst.clean && !f.rep && !f.exam && !f.arena && !S.gold[f.id]) {
      S.gold[f.id] = Date.now(); var GL = X.loot('gold'); R.iq += GL.iq; D.persist(); hud(); sfx('chest');
      h += '<div class="wave-msg ok">🏆 Золотой сундук за «' + esc(fname(f)) + '» без ошибок!</div>' + lootHtml(GL);
    }
    var main = next ? btn(st.clean ? 'Следующая комната' : 'Пропустить → следующая комната', 'primary', 'Enter', function () { go('room', { f: f.n, k: R.k + 1 }); })
      : isErr ? btn('Дальше', 'primary', 'Enter', function () { go('floor', f.n); })
      : btn(nextF ? 'Дальше: ' + fname(nextF) : 'К пути', 'primary', 'Enter', function () { if (nextF) go('floor', nextF.n); else go('path'); });
    if (f.arena) {   /* арена: итог десятки, прогресс и «Ещё 10» (сам через 3 с при автопереходе) */
      var la = f.pool.filter(function (q) { return D.learned(q.id); }).length, dl = la - (f.l0 || 0);
      h += '<div class="wave-msg ok">⚔ ' + esc(f.title) + ': выучено <b>' + la + '</b> из ' + f.pool.length + (dl > 0 ? ' (+' + dl + ' за сессию)' : '') + '</div>';
      var nextA = btn('▶ Ещё 10 вопросов', 'primary', 'Enter', function () { G.arenaTok = 0; buildArena(f.subj, f.cid); });
      var stopA = btn('📚 В библиотеку', 'ghost', null, function () { G.arenaTok = 0; go('path'); });
      h += highNote(); setPanel(h, [nextA, stopA]); wireHighNote(panel); if (panel.querySelector('[data-rest]')) G.arenaTok = -1; else autoFirst('event');
      if (false) {   /* итог десятки — ждём кнопку «Ещё 10» */
        var tokA = G.arenaTok = Math.random(), secA = 3, rowA = document.createElement('p'); rowA.className = 'hint'; panel.appendChild(rowA);
        var tickA = function () { if (G.arenaTok !== tokA || G.scene !== 'room' || G.room !== R) return; if (secA <= 0) { G.arenaTok = 0; return buildArena(f.subj, f.cid); } rowA.textContent = 'Следующие 10 вопросов через ' + secA + '…'; secA--; setTimeout(tickA, 1000); };
        tickA();
      }
      return;
    }
    if (f.drill) {   /* ИКТ: следующая десятка или к уровню */
      again = [];
      main = btn('▶ Ещё 10 вопросов', 'primary', 'Enter', function () { go('room', { f: f.n, k: 0, again: 1 }); });
      again.push(btn('К уровню ' + f.title, 'ghost', null, function () { go('floor', f.n); }));
      setPanel(h, [main, again[0]]); return;
    }
    if (f.rep) {   /* повторение: заново собрать слабые вопросы или вернуться к карте */
      var errLeft = D.errIds(D.subj).length;
      again = f.errs ? (errLeft ? [btn('📕 Ещё с полки ошибок (' + errLeft + ')', 'ghost', null, function () { libErrRun(); })] : [])
        : f.dust ? [] : repWeak(0) ? [btn('🔁 Повторить ещё', 'ghost', null, function () { buildRep(0); })] : [];
      main = btn('📚 В библиотеку', 'primary', 'Enter', function () { go('path'); });
    }
    /* если остались вопросы — «ещё раз» стоит первой: так тема закроется целиком */
    if (again.length) { again[0].cls = 'primary'; again[0].key = 'Enter'; main.cls = 'ghost'; main.key = null; }
    setPanel(h, again.length ? [again[0], main] : [main]);
    var mi = G.buttons.indexOf(main); if (mi >= 0 && !f.drill) autoArm(main.fn, 'event', panel.querySelector('[data-b="' + mi + '"]'));
  }
  function defeat() {
    focusOn(false);
    setPanel('<div class="qtext">Тебя одолели…</div><p class="msg">Сердечки закончились. Ничего страшного: все ответы и освоение тем сохранены, побеждённые монстры не вернутся. Отдохни в домике — сердечки восстановятся.</p>',
      [btn('Вернуться домой', 'primary', 'Enter', function () { S.hp = S.maxHp; D.persist(); go('house'); })]);
  }
  function shortQ(s) { s = String(s || '').split('```')[0].replace(/`/g, '').trim(); return s.length > 110 ? s.slice(0, 107) + '…' : s; }

  /* ---------- режим «на весь экран» ---------- */
  var appEl = $('app');
  function focusOn(on) { appEl.classList.remove('focus'); appEl.classList.remove('peek'); }   /* режим «весь экран» убран */
  function peek() { if (appEl.classList.contains('focus')) { appEl.classList.add('peek'); window.scrollTo(0, 0); } }
  function toggleFocus() { S.focus = !S.focus; D.persist(); if (G.room && G.room.mon) { appEl.classList.toggle('focus', S.focus); appEl.classList.remove('peek'); var b = panel.querySelector('[data-ico="focus"]'); if (b) b.title = S.focus ? 'Свернуть (F)' : 'На весь экран (F)'; } }
  var ICO_BOOK = '<svg viewBox="0 0 24 24"><path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z" fill="#F1E4C8"/><path d="M12 6v14" stroke="#3C3489" stroke-width="2"/><path d="M5 9h5M5 12h5M14 9h5M14 12h5" stroke="#7F77DD" stroke-width="1.5"/></svg>';
  var ICO_FULL = '<svg viewBox="0 0 24 24" fill="none" stroke="#e8e4f8" stroke-width="2.4" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  var ICO_MIN = '<svg viewBox="0 0 24 24" fill="none" stroke="#e8e4f8" stroke-width="2.4" stroke-linecap="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  function icoBtns(withG) { if (G.room && G.room.f && G.room.f.exam) withG = false; var hasBook = G.room && G.room.f && G.room.f.texts.length; return (withG ? '<button class="ico-btn ggl" data-ico="ggl" title="Спросить в Google" aria-label="Спросить в Google">G</button>' : '') + (hasBook ? '<button class="ico-btn book" data-ico="book" title="Книжка — вся лекция (B)" aria-label="Книжка">' + ICO_BOOK + '</button>' : '') + '<button class="ico-btn" data-ico="focus" title="' + (S.focus ? 'Свернуть (F)' : 'На весь экран (F)') + '" aria-label="На весь экран">' + (S.focus ? ICO_MIN : ICO_FULL) + '</button>'; }
  function wireIco() {
    var b = panel.querySelector('[data-ico="book"]'), f = panel.querySelector('[data-ico="focus"]'), gg = panel.querySelector('[data-ico="ggl"]');
    if (b) b.onclick = openBookRoom;
    if (gg) gg.onclick = function () { if (G.room && G.room.q) openGoogle(G.room.q); };
    if (f) f.onclick = function () { toggleFocus(); f.innerHTML = S.focus ? ICO_MIN : ICO_FULL; };
  }

  /* ---------- КНИЖКА: вся лекция, открывается на нужной странице ---------- */
  var BK = null;
  /* в «Практике» книга — лекция той темы, чьи задания в комнате */
  function bookFloor(R) { return R.f.practice && R.room.src ? floorBy(R.room.src) : R.f; }
  /* где в лекциях ответ на этот вопрос: 1) ссылка «По лекции» в пояснении; 2) поиск по словам вопроса и
     верного ответа во ВСЕХ лекциях предмета (своя тема чуть важнее); 3) иначе — начало темы вопроса */
  function bookFor(q) {
    var own = floorOfQ(q), ref = exRef(q, own);
    if (ref && ref.sec) return { f: ref.f, sec: ref.sec };
    var right = q.type === 'keyboard' ? q.answer : (q.opts || []).filter(function (o) { return o.right; }).map(function (o) { return o.t; }).join(' ');
    var qt = D.toks(q.q), at = D.toks(right), best = null, bs = 0;   /* слова верного ответа важнее: раздел должен объяснять именно ответ */
    D.floors.forEach(function (f) {
      (f.texts || []).forEach(function (s) {
        var sc = 0;
        (s.blocks || []).forEach(function (b) { if (b.t === 'h') return; if (!b._tok) b._tok = D.toks(blockText(b)); var a = D.overlap(at, b._tok); sc = Math.max(sc, D.overlap(qt, b._tok) + a * 2 + (a > 0 ? 1 : 0)); });
        if (!s._ttok) s._ttok = D.toks(s.title || ''); sc += D.overlap(qt, s._ttok) * 0.5;
        if (f === own) sc += 0.4;
        if (sc > bs) { bs = sc; best = { f: f, sec: s }; }
      });
    });
    if (best && bs >= 1.2) return best;
    var tf = own && own.texts && own.texts.length ? own : D.floors.filter(function (f) { return f.texts && f.texts.length; })[0];
    return { f: tf, sec: null };
  }
  function openBookFor(q) {
    var b = bookFor(q); if (!b || !b.f) return;
    openBook({ f: b.f, start: b.sec ? Math.max(0, b.f.texts.indexOf(b.sec)) : 0, mark: b.sec ? [b.sec.id] : [], cur: b.sec ? b.sec.id : null });
  }
  function openBookRoom() {
    var R = G.room; if (!R || !R.f.texts.length) return;
    /* «Всё подряд», повторение, экзамен: тексты всех тем вперемешку — ищем раздел именно этого вопроса */
    if (R.q && !R.task && (R.f.arena || R.f.rep || R.f.exam || !R.briefSec)) return openBookFor(R.q);
    var sec = (R.mon && R.briefSec) || R.room.sec || (R.room.secs || [])[0];
    var bf = bookFloor(R), idx = Math.max(0, bf.texts.indexOf(sec));
    openBook({ f: bf, start: idx, mark: (R.room.secs || []).map(function (s) { return s.id; }), cur: sec ? sec.id : null });
  }
  function openBook(o) {
    var el = $('book'); if (!el) { el = document.createElement('div'); el.id = 'book'; document.body.appendChild(el); }
    BK = o; BK.page = o.start || 0; el.hidden = false; document.body.classList.add('book-open'); renderBook(); autoPause();
  }
  function closeBook() {
    var el = $('book'); if (!el || !BK) return; var o = BK; BK = null; el.hidden = true; document.body.classList.remove('book-open');
    if (o.onClose) o.onClose();
    setTimeout(autoResume, 250);
  }
  function renderBook() {
    var o = BK, f = o.f, T = f.texts, wide = innerWidth >= 960, step = wide ? 2 : 1;
    if (wide && o.page % 2 && o.page === T.length - 1) o.page--;
    var pages = [T[o.page], wide ? T[o.page + 1] : null].filter(Boolean);
    var pg = function (s) {
      var i = T.indexOf(s), here = o.cur === s.id, inRoom = o.mark && o.mark.indexOf(s.id) >= 0;
      return '<article class="bk-page">' + (here ? '<div class="bk-here">★ Ты здесь: об этом сейчас вопросы</div>' : inRoom ? '<div class="bk-here room">◆ Раздел твоей комнаты</div>' : '') +
        '<h3><span>' + esc(s.id) + '</span> ' + esc(s.title) + '</h3><div class="bk-body">' + D.bookHtml(s.blocks) + '</div><div class="bk-num">стр. ' + (i + 1) + ' из ' + T.length + '</div></article>';
    };
    var toc = '<select id="bkToc" aria-label="Оглавление">' + T.map(function (s, i) { return '<option value="' + i + '"' + (i === o.page ? ' selected' : '') + '>' + esc(s.id + ' ' + s.title) + (o.mark && o.mark.indexOf(s.id) >= 0 ? ' ◆' : '') + '</option>'; }).join('') + '</select>';
    var close = o.altar ? 'Прочитал — забрать награду' : (G.room && G.room.mon ? 'Вернуться в бой' : 'Закрыть книжку');
    $('book').innerHTML = '<div class="bk-wrap" role="dialog" aria-label="Книжка">' +
      '<header class="bk-top"><div class="bk-title">' + (o.altar ? '<span class="tag">Алтарь знаний</span> ' : '') + '<b>' + esc(f.final ? 'Итог курса' : f.lab ? 'Лабораторные: EWB' : 'Лекция ' + f.n) + '</b> · ' + esc(f.title) + '</div>' + toc + '<button class="btn ghost bk-x" id="bkX" aria-label="Закрыть">✕</button></header>' +
      (o.altar ? '<div class="bk-altar">Алтарь открыл разделы этой комнаты целиком. Прочитай их спокойно — потом монстрам будет проще отвечать. За первое прочтение: <b>+5 IQ</b> и <b>+1 ♥</b>.</div>' : '') +
      '<div class="bk-spread' + (pages.length > 1 ? ' two' : '') + '">' + pages.map(pg).join('') + '</div>' +
      '<footer class="bk-foot"><button class="btn ghost" id="bkPrev"' + (o.page <= 0 ? ' disabled' : '') + '>◀ Назад</button><button class="btn primary" id="bkClose">' + esc(close) + '<kbd>Esc</kbd></button><button class="btn ghost" id="bkNext"' + (o.page + step >= T.length ? ' disabled' : '') + '>Дальше ▶</button></footer></div>';
    $('bkPrev').onclick = function () { flip(-1); }; $('bkNext').onclick = function () { flip(1); };
    $('bkClose').onclick = closeBook; $('bkX').onclick = closeBook;
    $('bkToc').onchange = function () { o.page = +this.value; if (wide && o.page % 2) o.page--; renderBook(); };
    var body = $('book').querySelector('.bk-spread'); if (body) body.scrollTop = 0;
  }
  function flip(d) { if (!BK) return; var step = innerWidth >= 960 ? 2 : 1, n = BK.f.texts.length; var p = BK.page + d * step; if (p < 0 || p >= n) return; BK.page = p; renderBook(); }
  addEventListener('resize', function () { if (BK) renderBook(); });

  /* ---------- АЛТАРЬ ЗНАНИЙ ---------- */
  function useAltar(o) {
    var R = G.room, secs = R.room.secs || [], first = !o.used;
    setPanel('<div class="qtext">Алтарь знаний</div><p class="msg">Над камнем парит книга. ' + (R.f.practice ? 'Она откроет лекцию этой темы: «' + esc(bookFloor(R).title) + '»' : 'Она откроет разделы этой комнаты целиком: «' + esc(secs.map(function (s) { return s.title; }).join('», «')) + '»') + '. Прочитай — и монстры станут понятнее.</p>',
      [btn('Открыть книгу', 'primary', 'Enter', function () {
        openBook({ f: bookFloor(R), start: Math.max(0, bookFloor(R).texts.indexOf(secs[0])), mark: secs.map(function (s) { return s.id; }), cur: null, altar: first, onClose: function () {
          if (!o.used) { o.used = true; var info = roomInfo(R.f, R.k); info.altar = true; S.rooms[rkey(R.f, R.k)] = info; S.iq += 5; R.iq += 5; var healed = S.hp < S.maxHp; if (healed) S.hp++; D.persist(); hud();
            floater('+5 IQ', o.x, 120, '#CECBF6'); if (healed) floater('+1 ♥', o.x, 150, '#9FE1CB'); }
          roomIdle();
        } });
      }), btn('Пропустить', 'ghost', null, function () { o.used = true; roomIdle(); })]);
  }

  /* =====================================================================
     ЭТАП 3: хотбар, предметы, рюкзак, лавка, настройки, перевод
     ===================================================================== */
  var X = window.DX;
  var ICO_TR = '<svg viewBox="0 0 24 24"><text x="2" y="12" font-size="11" font-weight="700" fill="#e8e4f8" font-family="Arial">A</text><text x="11" y="21" font-size="11" font-weight="700" fill="#5DCAA5" font-family="Arial">Я</text><path d="M9 6h4l-2 3" stroke="#AFA9EC" stroke-width="1.5" fill="none"/></svg>';
  function toast(text, col) { var R = G.room; floater(text, R ? G.hero.x + 30 : 240, 70, col || '#e8e4f8'); }

  /* --- хотбар под вопросом --- */
  function hotbarHtml() {
    if (G.room && G.room.f.exam) return '<p class="hint">Экзамен: предметы недоступны. Ответ с книжкой засчитывается в балл, ответ с Гуглом — нет.</p>';
    var w = X.weapon(), W = X.WEAPONS[w.k], h = '<div class="hotbar" role="toolbar" aria-label="Предметы">';
    /* оружия больше нет — слот оружия убран */
    X.HOTBAR.forEach(function (k) {
      var it = X.ITEMS[k], n = X.count(k); if (!n) return;
      h += '<button class="slot" data-hb="' + k + '" title="' + esc(it.name + ' — ' + it.desc) + (it.key ? ' (' + it.key + ')' : '') + '"><img src="' + X.iconUrl(it.icon) + '" alt="">' + '<em>×' + n + '</em>' + (it.key ? '<kbd>' + it.key + '</kbd>' : '') + '</button>';
    });
    return h + (G.room && G.room.shieldTag ? '' : '') + '</div>';
  }
  function wireHotbar() {
    panel.querySelectorAll('[data-hb]').forEach(function (b) { b.onclick = function () { var k = b.getAttribute('data-hb'); if (k === '#bag') openBag(); else useItem(k); }; });
  }
  function refreshHotbar() { var hb = panel.querySelector('.hotbar'); if (hb) { hb.outerHTML = hotbarHtml(); wireHotbar(); } }
  function plainQ(q) { return String(q.q || '').replace(/```\w*\n?/g, '\n').replace(/`/g, '').trim() + ((q.opts || []).length ? '\n' + q.opts.map(function (o, i) { return (i + 1) + ') ' + o.t.replace(/`/g, ''); }).join('\n') : ''); }
  function useItem(k) {
    var R = G.room, it = X.ITEMS[k]; if (!it || !X.count(k)) return;
    var inQ = R && R.mon && R.q && !R.answered, boss = R && R.mon && R.mon.boss;
    if (boss && (R.used || 0) >= 3 && k !== 'potion' && k !== 'bigpot') return toast('На боссе — не больше 3 предметов', '#F09595');
    if (k === 'potion' || k === 'bigpot') {
      if (S.hp >= S.maxHp) return toast('Сердечки и так полные', '#B4B2C4');
      X.take(k); S.hp = k === 'bigpot' ? S.maxHp : S.hp + 1; toast(k === 'bigpot' ? 'Все сердечки!' : '+1 ♥', '#9FE1CB');
    } else if (k === 'shield') {
      if (S.shieldOn) return toast('Щит уже поднят', '#B4B2C4');
      X.take(k); S.shieldOn = true; toast('Щит поднят!', '#85B7EB');
    } else {
      if (!inQ) return toast('Это для вопроса — используй, когда монстр спросит', '#B4B2C4');
      if (k === 'fifty') {
        if (R.q.type === 'keyboard' || R.q.opts.length < 3 || R.fiftyUsed) return toast('Здесь 50/50 не сработает', '#B4B2C4');
        var wrong = [].slice.call(panel.querySelectorAll('.opt')).filter(function (b) { return !R.q.opts[+b.getAttribute('data-o')].right; });
        wrong.sort(function () { return Math.random() - 0.5; }).slice(0, 2).forEach(function (b) { b.disabled = true; b.classList.add('gone'); });
        R.fiftyUsed = true; X.take(k);
      } else if (k === 'bulb') {
        if (R.hinted) return toast('Подсказка уже открыта', '#B4B2C4');
        X.take(k); R.hinted = true; panel.querySelector('.qtext').insertAdjacentHTML('afterend', hintHtml(R.q));
      } else if (k === 'google') {
        X.take(k); window.open('https://www.google.com/search?q=' + encodeURIComponent(plainQ(R.q).slice(0, 900)), '_blank', 'noopener');
      } else if (k === 'ai') {
        X.take(k); window.open('https://www.google.com/search?udm=50&q=' + encodeURIComponent(aiPrompt(R.q, R.f, false)), '_blank', 'noopener');
      }
      R.assisted = true; markAssisted();
    }
    if (boss) R.used = (R.used || 0) + 1;
    D.persist(); hud(); refreshHotbar();
  }
  function markAssisted() { var row = panel.querySelector('.row'); if (row && !row.querySelector('.tag.assist')) row.insertAdjacentHTML('beforeend', '<span class="tag assist">с подсказкой</span>'); }
  function hintHtml(q) {
    var R = G.room, sec = R.briefSec || R.room.sec, parts = [];
    (sec && sec.blocks || []).forEach(function (b) { if (parts.join(' ').length > 380) return; var s = b.t === 'p' || b.t === 'note' ? D.strip(b.html) : (b.t === 'ul' || b.t === 'ol') ? b.items.map(D.strip).join('; ') : ''; if (s.length > 25) parts.push(s); });
    var txt = parts.join(' ').slice(0, 420);
    /* нет лекции (Архитектура пока без алтаря) — начало пояснения, без строки «Ответ:» */
    if (!txt && q.ex) txt = (plainText(q.ex.split('\n').filter(function (l) { return !/^(Ответ|Почему не)/.test(l); }).join(' ')).replace(/^Решение:\s*/, '').match(/[^.!?]+[.!?]*/g) || []).slice(0, 2).join(' ').slice(0, 420);
    var extra = q.type === 'keyboard' ? '<p><b>Намёк к ответу:</b> в ответе ' + String(q.answer).length + ' симв., начинается с «' + esc(String(q.answer).charAt(0)) + '».</p>' : '';
    return '<div class="hintbox"><b>💡 Подсказка' + (sec ? ' · ' + esc(sec.title) : '') + '</b><p>' + esc(txt) + (txt.length >= 420 ? '…' : '') + '</p>' + extra + '</div>';
  }

  /* --- перевод вопроса --- */
  function trBtn() { return '<button class="ico-btn tr" data-ico="tr" title="Перевести на ' + (S.cfg.trLang === 'kk' ? 'казахский' : 'русский') + ' (T)" aria-label="Перевести">' + ICO_TR + '</button>'; }
  function wireTr() { var b = panel.querySelector('[data-ico="tr"]'); if (b) b.onclick = function () { toggleTr(); }; }
  function toggleTr() {
    var R = G.room; if (!R || !R.q || !R.mon) return;
    if (R.liarOn) { var lb = panel.querySelector('[data-ico="tr"]'); if (lb && !R.answered) liarTr(R, lb); return; }
    if (R.tr && R.tr.shown) { showOriginal(); return; }
    if (R.tr && R.tr.data && R.tr.lang === S.cfg.trLang) { applyTr(R.tr.data); return; }
    var b = panel.querySelector('[data-ico="tr"]'); if (b) b.classList.add('busy');
    var q = R.q, lang = S.cfg.trLang;
    X.trQuestion(q, lang).then(function (d) { if (G.room !== R || R.q !== q) return; R.tr = { data: d, lang: lang }; applyTr(d); })
      .catch(function () { toast('Перевод недоступен — нет интернета?', '#F09595'); })
      .then(function () { if (b) b.classList.remove('busy'); });
  }
  function applyTr(d) {
    var R = G.room, qt = panel.querySelector('.qtext'); if (!qt) return;
    qt.classList.remove('in-bubble'); /* перевод показываем внизу, облачко остаётся на языке оригинала */
    if (!R.tr.orig) R.tr.orig = { q: qt.innerHTML, o: [].map.call(panel.querySelectorAll('.opt'), function (b) { return b.lastElementChild.innerHTML; }) };
    qt.innerHTML = D.md(d.q) + '<div class="tr-note">' + esc(X.LANGS[R.tr.lang]) + ' · перевод Google · <button class="linkbtn" data-orig>оригинал</button></div>';
    panel.querySelectorAll('.opt').forEach(function (b) { var oi = +b.getAttribute('data-o'); b.lastElementChild.innerHTML = D.md(d.o[oi] != null ? d.o[oi] : R.q.opts[oi].t); });
    R.tr.shown = true; var ob = qt.querySelector('[data-orig]'); if (ob) ob.onclick = showOriginal;
    var tb = panel.querySelector('[data-ico="tr"]'); if (tb) tb.classList.add('on');
  }
  function showOriginal() {
    var R = G.room; if (!R.tr || !R.tr.orig) return;
    panel.querySelector('.qtext').innerHTML = R.tr.orig.q;
    panel.querySelectorAll('.opt').forEach(function (b, i) { b.lastElementChild.innerHTML = R.tr.orig.o[i]; });
    R.tr.shown = false; var tb = panel.querySelector('[data-ico="tr"]'); if (tb) tb.classList.remove('on');
  }

  /* --- модальные окна: рюкзак, лавка, настройки --- */
  function modal(html, onOpen) {
    var el = $('modal'); if (!el) { el = document.createElement('div'); el.id = 'modal'; document.body.appendChild(el); el.addEventListener('click', function (e) { if (e.target === el) closeModal(); }); }
    el.innerHTML = '<div class="md-wrap">' + html + '</div>'; el.hidden = false; document.body.classList.add('book-open'); G.modal = true; autoPause();
    var x = el.querySelector('[data-close]'); if (x) x.onclick = closeModal;
    if (onOpen) onOpen(el);
  }
  function closeModal() { G.modalEnter = null; G.menuOpen = false; var el = $('modal'); if (el) el.hidden = true; document.body.classList.remove('book-open'); G.modal = false; setTimeout(autoResume, 250); hud(); refreshHotbar(); }

  /* ---------- «Объясни» и «Спросить в Google» ---------- */
  function exHtml(t) {
    return esc(t).split('\n').map(function (l) {
      if (!l.trim()) return '';
      l = l.replace(/^(Решение:|Ответ:|Почему не (?:остальные|другие):|Ошибка-ловушка:|Ловушка:|Запомни:|Правило:|Проверка:|Замечание:|Строго:|Точнее:|Признаки:)/, '<b>$1</b>');
      if (/^⭐/.test(l)) return '<p class="ex-star">' + l + '</p>';
      if (/^Как в тесте \(англ\.\):/.test(l)) return '<p class="ex-ref">' + l.replace(/^Как в тесте \(англ\.\):/, '<b>Как в тесте (англ.):</b>') + '</p>';
      if (/^По лекции:/.test(l)) return '<p class="ex-ref"><b>По лекции:</b>' + l.slice(10) + '</p>';
      if (/^Вопрос по УМКД/.test(l)) return '<p class="ex-ref">' + l + '</p>';
      return /^• /.test(l) ? '<p class="ex-li">' + l + '</p>' : '<p>' + l + '</p>';
    }).join('');
  }
  function rightText(q) { return q.type === 'keyboard' ? '<code>' + esc(q.answer) + '</code>' : q.opts.filter(function (o) { return o.right; }).map(function (o) { return D.md(o.t); }).join(' · '); }
  function refLine(f) {
    if (!f) return '';
    if (f.drill) return 'Лекций у ИКТ нет — жми «🔎 Google»: он сначала ответит, потом объяснит каждый вариант.';
    if (f.rep || f.arena) {   /* повторение и арена: раздел лекции подскажет, из какой он темы */
      var rs = G.room && G.room.briefSec, tn = rs ? String(rs.id).split('.')[0] : '', tf = tn ? floorBy(tn === 'Л' ? 16 : +tn) : null;
      return tf ? refLine(tf) : 'Найди этот вопрос в теме на карте и открой её лекцию у алтаря.';
    }
    if (f.syll && !f.texts.length) return 'Тема ' + f.n + ' по силлабусу: «' + f.title + '». Лекция у алтаря по этой теме — скоро.';
    var sec = G.room && G.room.briefSec;
    return (f.lab ? 'Лабораторные' : 'Лекция ' + f.n) + ' «' + f.title + '»' + (sec ? ', раздел «' + sec.title + '»' : '') + ' — открой книжку (B).';
  }
  function plainText(s) { return String(s || '').replace(/```\w*\n?/g, ' ').replace(/`/g, '').replace(/\s+/g, ' ').trim(); }
  /* «По лекции: тема 2, раздел «7. Дополнительные библиотеки»» в пояснении → нужная тема и раздел книжки */
  function exRef(q, f) {
    var m = String(q.ex || '').match(/По лекции:([^\n]*)/); if (!m || !f) return null;
    var line = m[1], tn = line.match(/тем[аеыи]\s+(\d+)/), tf = tn ? D.floors.filter(function (x) { return x.n === +tn[1] && x.texts && x.texts.length; })[0] : f;
    if (!tf || !tf.texts || !tf.texts.length) return null;
    var low = function (s) { return String(s).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }, sec = null;
    (line.match(/«[^»]+»/g) || []).some(function (nm) {
      nm = low(nm.slice(1, -1).replace(/…$/, ''));
      sec = tf.texts.filter(function (s) { var t = low(s.title); return t === nm || t.indexOf(nm) === 0 || nm.indexOf(t) === 0; })[0] || null;
      return !!sec;
    });
    if (!sec) { var rn = line.match(/разделы?\s+(\d+)/); if (rn) sec = tf.texts.filter(function (s) { return s.title.indexOf(rn[1] + '.') === 0; })[0] || null; }
    return { f: tf, sec: sec };
  }
  /* «🧪 Попробовать»: живой пример к вопросу (js/try.js) — запустить код из вопроса, тренажёр Архитектуры */
  function subjOfQ(q) { var f = floorOfQ(q) || (G.room && G.room.f); return (f && f.subj) || (D.save && D.save.subj) || ''; }
  function tryOk(q) { try { return !!(window.TRY && q && !(G.room && G.room.f && G.room.f.exam && !G.room.answered) && TRY.find(q, subjOfQ(q)).length); } catch (e) { return false; } }
  function openTry(q) { if (window.TRY) { autoPause(); TRY.onClose = function () { setTimeout(autoResume, 200); }; TRY.open(q, subjOfQ(q)); } }
  function openExplain(q) {
    var R = G.room, f = R && R.f, brief = !q.ex && R && f && f.texts.length ? briefHtml(q.q + ' ' + plainText(rightText(q))) : '', ref = exRef(q, f);
    var h = '<header class="md-top"><b>📖 Объяснение</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body ex-body">' +
      srcBadge(q) + '<div class="ex-q">' + D.md(q.q) + '</div>' + (q.tr ? '<div class="ex-tr">🌐 ' + D.md(q.tr) + '</div>' : '') + '<p class="ex-right"><b>Правильный ответ:</b> ' + rightText(q) + '</p>' +
      (q.ex ? '<div class="ex-text">' + exHtml(q.ex) + '</div>' : '<p class="msg">Подробное пояснение к этому вопросу скоро появится.' + (brief ? ' А пока — кусок лекции по теме:' : '') + '</p>' + brief.replace('<details class="brief"', '<details class="brief" open')) +
      (ref ? '' : '<p class="hint">📍 ' + esc(refLine(f)) + '</p>') +
      '<div class="row"><button class="btn primary" data-close>Понятно — назад в игру</button>' + (ref ? '<button class="btn ghost" data-lec>📖 ' + esc((ref.f.lab ? 'Лабы' : 'Лекция ' + ref.f.n) + (ref.sec ? ': ' + ref.sec.title : '')) + '</button>' : '') + '<button class="btn ghost" data-ggl>🔎 Спросить в Google</button>' + (tryOk(q) ? '<button class="btn ghost" data-try>🧪 Попробовать вживую</button>' : '') + '</div></div>';
    modal(h, function (el) {
      el.querySelector('[data-ggl]').onclick = function () { openGoogle(q); };
      var tb = el.querySelector('[data-try]'); if (tb) tb.onclick = function () { openTry(q); };
      var lb = el.querySelector('[data-lec]');
      if (lb) lb.onclick = function () { closeModal(); openBook({ f: ref.f, start: Math.max(0, ref.f.texts.indexOf(ref.sec)), mark: ref.sec ? [ref.sec.id] : [], cur: ref.sec ? ref.sec.id : null }); };
    });
  }
  /* окно Google: вопрос, тема, предмет; поиск — только Google, без ИИ.
     Открыть поиск ДО ответа — это подсказка (вопрос потом спросит страж). */
  /* Запрос для ИИ-режима Google: сначала ответить, потом объяснить верный и КАЖДЫЙ неверный вариант,
     в конце разжевать тему. Добавляем отрывок лекции как контекст; после ответа — какой ответ верный по тесту. */
  function plainBlock(b) { return String(blockText(b) || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); }
  function lectureCtx(q, f) {
    if (!f || !f.texts || !f.texts.length) return '';
    var qt = D.toks(q.q + ' ' + (q.opts || []).map(function (o) { return o.t; }).join(' ')), best = null, bs = 0;
    f.texts.forEach(function (s) { (s.blocks || []).forEach(function (b, i) {
      if (b.t === 'h') return; if (!b._tok) b._tok = D.toks(blockText(b));
      var sc = D.overlap(qt, b._tok); if (sc > bs) { bs = sc; best = { s: s, i: i }; }
    }); });
    if (!best || bs < 1) return '';
    var bl = best.s.blocks, txt = [bl[best.i - 1], bl[best.i], bl[best.i + 1]].filter(function (b) { return b && b.t !== 'h'; }).map(plainBlock).join(' ');
    return (best.s.title + ': ' + txt).slice(0, 500);
  }
  function aiPrompt(q, f, showRight) {
    var kk = S.cfg.trLang === 'kk', letters = 'АБВГДЕЖЗ';
    /* варианты — в том порядке, что на экране (в файлах верный часто первый) */
    var R = G.room, order = R && R.q === q && R.order && R.order.length === (q.opts || []).length ? R.order : (q.opts || []).map(function (_, i) { return i; });
    var opts = order.map(function (oi, i) { return letters[i] + ') ' + plainText(q.opts[oi].t); });
    var right = (q.opts || []).filter(function (o) { return o.right; }).map(function (o) { return plainText(o.t); });
    var ctx = lectureCtx(q, f);
    var p = (kk ? 'Қазақ тілінде жауап бер. ' : 'Ответь на русском языке. ') +
      'Это вопрос из теста по предмету «' + subjTitle() + '»' + (f && f.title && !f.rep ? ', тема «' + f.title + '»' : '') + '.\n' +
      'Вопрос: ' + plainText(q.q) + '\n' + (opts.length ? 'Варианты:\n' + opts.join('\n') + '\n' : (q.answer ? '' : '')) +
      (showRight && right.length ? 'В тесте правильным считается: ' + right.join('; ') + '.\n' : '') +
      'Сначала коротко назови правильный ответ. Потом объясни, почему он правильный, и по КАЖДОМУ неверному варианту — почему он неверный. ' +
      'В конце разжуй тему простыми словами: что это за понятие, откуда оно, пример из жизни, как запомнить.' +
      (ctx ? '\nКонтекст из лекции (используй в объяснении): ' + ctx : '');
    return p.slice(0, 1800);
  }
  function openGoogle(q, f) {
    var R = G.room; f = f || (R && R.f);
    if (f && (f.rep || f.arena)) { var tp = q.src ? q.src.topic : q.topic; if (tp) f = floorBy(tp); }   /* в «Повторении» — лекция темы вопроса */
    var before = !!(R && R.mon && R.q === q && !R.answered);
    /* открываем сразу, без окна; до ответа тихо помечаем как подсказку */
    if (before) R.ggl = true; if (before && !R.assisted) { R.assisted = true; markAssisted(); }
    window.open('https://www.google.com/search?udm=50&q=' + encodeURIComponent(aiPrompt(q, f, !before)), '_blank', 'noopener');
  }
  function slotCard(icon, title, sub, right, rar, extra) {
    return '<div class="card-it" style="border-color:' + (X.RAR_COL[rar || 0]) + '"><img src="' + icon + '" alt=""><div class="grow"><b>' + esc(title) + '</b><span>' + sub + '</span>' + (extra || '') + '</div>' + (right || '') + '</div>';
  }
  function durBar(w) { var W = X.WEAPONS[w.k]; if (!W.dur) return ''; var p = Math.max(0, w.dur) / W.dur; return '<div class="durbar"><i style="width:' + Math.round(p * 100) + '%;background:' + (p > 0.5 ? '#5DCAA5' : p > 0.25 ? '#EF9F27' : '#E24B4A') + '"></i></div><span class="muted">прочность ' + Math.max(0, w.dur) + ' / ' + W.dur + (w.dur <= 0 ? ' — сломан, бьёт как обычный' : '') + '</span>'; }
  function openBag() {
    var h = '<header class="md-top"><b>Рюкзак</b><button class="btn ghost" data-shop>🛒 Купить за IQ</button><span class="grow"></span><span class="hud-iq"><span>IQ</span><b>' + S.iq + '</b></span><button class="btn ghost" data-close>✕</button></header><div class="md-body">';
    h += '<h4>Предметы</h4><div class="it-grid">';
    var any = false;
    Object.keys(X.ITEMS).forEach(function (k) { var n = X.count(k); if (!n) return; any = true; var it = X.ITEMS[k];
      h += '<div class="it" style="border-color:' + X.RAR_COL[it.rar] + '"><img src="' + X.iconUrl(it.icon) + '" alt=""><em>×' + n + '</em><b>' + esc(it.name) + '</b><span>' + esc(it.desc) + '</span></div>'; });
    if (!any) h += '<p class="muted">Пусто. Предметы падают из сундуков; купить — кнопка «🛒 Купить за IQ» выше или у Мудреца в домике.</p>';
    h += '</div><p class="hint">Предметы для вопроса (50/50, лампа, Google, ИИ) используются в бою с хотбара под вопросом. Если ответил с подсказкой, вопрос засчитывается как «не знал» и вернётся ещё раз — так подсказки не мешают учиться. Перо феникса и ледяной кристалл срабатывают сами.</p></div>';
    modal(h, function (el) { el.querySelector('[data-shop]').onclick = openShop; el.querySelectorAll('[data-hand]').forEach(function (b) { b.onclick = function () { S.inv.hand = +b.getAttribute('data-hand'); D.persist(); openBag(); }; }); });
  }
  function openShop() {
    var h = '<header class="md-top"><b>Лавка мудреца</b><button class="btn ghost" data-bag>🎒 Рюкзак</button><span class="grow"></span><span class="hud-iq"><span>IQ</span><b>' + S.iq + '</b></span><button class="btn ghost" data-close>✕</button></header><div class="md-body"><p class="muted">Плати своим IQ — его дают за верные ответы, прочитанные алтари, задания, сундуки и боссов.</p><h4>Расходники</h4><div class="shop-grid">';
    Object.keys(X.ITEMS).forEach(function (k) { var it = X.ITEMS[k], can = S.iq >= it.price;
      h += '<div class="shop-it" style="border-color:' + X.RAR_COL[it.rar] + '">' + (it.rar ? '<span class="rar" style="background:' + X.RAR_COL[it.rar] + '">' + X.RAR[it.rar] + '</span>' : '') + '<img src="' + X.iconUrl(it.icon) + '" alt=""><b>' + esc(it.name) + '</b><span>' + esc(it.desc) + '</span><small>у тебя: ' + X.count(k) + '</small><button class="btn ' + (can ? 'primary' : '') + '" data-buy="' + k + '"' + (can ? '' : ' disabled') + '>IQ ' + it.price + '</button></div>'; });
    h += '</div></div>';
    modal(h, function (el) {
      el.querySelector('[data-bag]').onclick = openBag;
      el.querySelectorAll('[data-buy]').forEach(function (b) { b.onclick = function () { var k = b.getAttribute('data-buy'), it = X.ITEMS[k]; if (S.iq < it.price) return; S.iq -= it.price; X.add(k); D.persist(); openShop(); }; });
    });
  }
  function openSettings() {
    var c2 = S.cfg;
    var h = '<header class="md-top"><b>Настройки</b><span class="grow"></span><button class="btn ghost" data-close>✕</button></header><div class="md-body">' +
      '<div class="set-row"><div><b>Язык перевода вопросов</b><span>На этот язык переводит кнопка «Перевести» (A→Я) и автоперевод.</span></div><div class="seg">' + Object.keys(X.LANGS).map(function (l) { return '<button data-lang="' + l + '" aria-pressed="' + (c2.trLang === l) + '">' + X.LANGS[l] + '</button>'; }).join('') + '</div></div>' +
      '<div class="set-row"><div><b>Автоперевод</b><span>Каждый вопрос сразу показывается в переводе. Оригинал — по ссылке «оригинал» под вопросом.</span></div><label class="sw"><input type="checkbox" id="setAuto"' + (c2.autoTr ? ' checked' : '') + '><i></i></label></div>' +
'<div class="set-row"><div><b>Перевод C++ в облачке</b><span>Вопросы C++ на английском: в облачке у монстра оригинал, под ним перевод; под вариантами — мелкий перевод. По умолчанию выключен, чтобы привыкать к английскому; в бою включается кнопкой RU.</span></div><label class="sw"><input type="checkbox" id="setCppTr"' + (c2.cppTr === true ? ' checked' : '') + '><i></i></label></div>' +
      '<div class="set-row"><div><b>Звуки</b><span>Удар, ошибка, сундук, победа.</span></div><label class="sw"><input type="checkbox" id="setSound"' + (c2.sound !== false ? ' checked' : '') + '><i></i></label></div>' +
      '<div class="set-row"><div><b>Реплики 18+ (мат)</b><span>Монстры иногда матерятся, когда получают урон, бьют или умирают. Выключи — будут только приличные фразы.</span></div><label class="sw"><input type="checkbox" id="setRude"' + (c2.rude !== false ? ' checked' : '') + '><i></i></label></div>' +
      '<div class="set-row"><div><b>Автопереход и автопоход</b><span>После ответа сам переходит к следующему вопросу, герой сам идёт к монстрам, сундукам и выходу. Меньше нажатий.</span></div><label class="sw"><input type="checkbox" id="setAutoGo"' + (c2.auto !== false ? ' checked' : '') + '><i></i></label></div>' +
      '<div class="set-row"><div><b>Время прочитать вопрос</b><span>Варианты ответа появляются не сразу, а когда успеешь прочитать вопрос (чем длиннее вопрос — тем дольше, полоска покажет). Заодно пробуешь вспомнить ответ сам — так запоминается сильнее.</span></div><label class="sw"><input type="checkbox" id="setRecall"' + (c2.recall !== false ? ' checked' : '') + '><i></i></label></div>' +
      '<div class="set-row"><div><b>Быстрые анимации</b><span>Пауза после ответа 0,5 с вместо 1,5 с, без табличек босса и долгих телепортов — чтобы прогнать больше вопросов.</span></div><label class="sw"><input type="checkbox" id="setFast"' + (c2.fast === true ? ' checked' : '') + '><i></i></label></div>' +
      '<div class="set-row"><div><b>Облегчённая графика</b><span>Без частиц, аур и перекраски монстров — для слабых телефонов. Включается сама, если игра тормозит.</span></div><label class="sw"><input type="checkbox" id="setLite"' + (c2.lite === true ? ' checked' : '') + '><i></i></label></div>' +
      '<div class="set-row"><div><b>Вопросы «Знаю»</b><span>Ты отметил «Знаю» у ' + Object.keys(D.save.known || {}).length + ' вопросов — они почти не попадаются. Можно вернуть их все.</span></div><button class="btn ghost" id="setKnown">Вернуть все</button></div>' +
      '<div class="set-row"><div><b>Обучение</b><span>Снова показать подсказки для новичка.</span></div><button class="btn ghost" id="setTut">Показать снова</button></div>' +
      '<div class="set-row"><div><b>Сбросить прогресс</b><span>Удалит освоение, IQ, уровень и предметы на этом устройстве.</span></div><button class="btn warn" id="setReset">Сбросить</button></div>' +
      '<p class="hint">Графика: «Monsters Creatures Fantasy» и «Evil Wizard» (Luiz Melo) и «DungeonTileset II» (0x72) — CC0. Демон-Слизень и Владыка Экзамена: «Boss: Demon Slime» by chierit — CC BY 4.0, chierit.itch.io/boss-demon-slime. Герой, факелы и сцены нарисованы для игры.</p></div>';
    modal(h, function (el) {
      el.querySelectorAll('[data-lang]').forEach(function (b) { b.onclick = function () { c2.trLang = b.getAttribute('data-lang'); D.persist(); openSettings(); }; });
      $('setAuto').onchange = function () { c2.autoTr = this.checked; D.persist(); };
$('setCppTr').onchange = function () { c2.cppTr = this.checked; D.persist(); };
      $('setSound').onchange = function () { c2.sound = this.checked; D.persist(); if (this.checked) sfx('ok'); };
      $('setRude').onchange = function () { c2.rude = this.checked; D.persist(); };
      $('setLite').onchange = function () { c2.lite = this.checked; D.persist(); };
      $('setAutoGo').onchange = function () { c2.auto = this.checked; D.persist(); };
      $('setFast').onchange = function () { c2.fast = this.checked; D.persist(); };
      $('setRecall').onchange = function () { c2.recall = this.checked; D.persist(); };
      $('setKnown').onclick = function () { D.save.known = {}; D.persist(); this.textContent = 'Готово ✓'; };
      $('setTut').onclick = function () { S.tips = {}; D.persist(); this.textContent = 'Готово ✓'; };
      $('setReset').onclick = function () { if (this.dataset.sure) { localStorage.removeItem('sp-dungeon-v1'); location.reload(); } else { this.dataset.sure = 1; this.textContent = 'Точно? Нажми ещё раз'; } };
    });
  }

  /* =====================================================================
     ЭТАП 4: звуки, задания дня, обучение
     ===================================================================== */
  /* --- звуки: короткие синтезированные эффекты (Web Audio, без файлов) --- */
  var AC = null;
  var SFX = {
    ok: [[660, 0, 0.08, 'square'], [990, 0.07, 0.1, 'square']],
    gavel: [[180, 0, 0.06, 'square'], [90, 0.02, 0.18, 'sine']],
    objection: [[520, 0, 0.12, 'square'], [780, 0.1, 0.25, 'square']],
    splash: [[900, 0, 0.05, 'sawtooth'], [500, 0.04, 0.1, 'sawtooth'], [300, 0.1, 0.15, 'triangle']],
    bite: [[660, 0, 0.05, 'sine'], [660, 0.12, 0.05, 'sine'], [880, 0.24, 0.08, 'sine']],
    thud: [[120, 0, 0.12, 'square'], [80, 0.05, 0.12, 'sine']],
    crack: [[1200, 0, 0.03, 'square'], [400, 0.03, 0.06, 'sawtooth'], [900, 0.09, 0.03, 'square'], [300, 0.12, 0.08, 'sawtooth']],
    whistle: [[900, 0, 0.1, 'sine'], [800, 0.1, 0.1, 'sine'], [700, 0.2, 0.1, 'sine'], [600, 0.3, 0.1, 'sine'], [500, 0.4, 0.1, 'sine'], [420, 0.5, 0.1, 'sine'], [350, 0.6, 0.12, 'sine'], [300, 0.72, 0.14, 'sine']],
    boom: [[70, 0, 0.45, 'sine'], [50, 0.05, 0.55, 'sine'], [90, 0, 0.12, 'square']],
    wawa: [[392, 0, 0.32, 'triangle'], [370, 0.38, 0.32, 'triangle'], [349, 0.76, 0.32, 'triangle'], [330, 1.14, 0.9, 'triangle']],
    fizz: [[3200, 0, 0.05, 'sawtooth'], [2600, 0.05, 0.06, 'sawtooth'], [2000, 0.11, 0.08, 'sawtooth'], [1500, 0.19, 0.12, 'sawtooth']],
    strike: [[1800, 0, 0.04, 'square'], [600, 0.04, 0.14, 'triangle'], [900, 0.1, 0.2, 'sine']],
    glass: [[2600, 0, 0.08, 'triangle'], [3100, 0.05, 0.1, 'triangle'], [2200, 0.12, 0.15, 'triangle'], [3500, 0.2, 0.22, 'triangle']],
    laugh: [[300, 0, 0.1, 'sawtooth'], [260, 0.15, 0.1, 'sawtooth'], [300, 0.3, 0.1, 'sawtooth'], [230, 0.45, 0.25, 'sawtooth']],
    door: [[160, 0, 0.18, 'square'], [110, 0.15, 0.3, 'square']],
    hit: [[220, 0, 0.06, 'sawtooth'], [140, 0.04, 0.08, 'square']],
    hurt: [[180, 0, 0.12, 'sawtooth'], [110, 0.1, 0.16, 'sawtooth']],
    kill: [[392, 0, 0.08, 'square'], [523, 0.08, 0.08, 'square'], [784, 0.16, 0.14, 'square']],
    chest: [[880, 0, 0.06, 'triangle'], [1175, 0.06, 0.06, 'triangle'], [1568, 0.12, 0.12, 'triangle']],
    guard: [[110, 0, 0.25, 'sawtooth'], [98, 0.2, 0.3, 'sawtooth']],
    win: [[523, 0, 0.1, 'square'], [659, 0.1, 0.1, 'square'], [784, 0.2, 0.1, 'square'], [1047, 0.3, 0.25, 'square']],
    quest: [[784, 0, 0.08, 'triangle'], [1047, 0.08, 0.16, 'triangle']]
  };
  function sfx(name) {
    if (S.cfg && S.cfg.sound === false) return;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume();
      (SFX[name] || []).forEach(function (n) {
        var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + n[1];
        o.type = n[3]; o.frequency.value = n[0]; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + n[2]);
        o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + n[2] + 0.02);
      });
    } catch (e) { /* звук недоступен — играем без него */ }
  }

  /* --- обучение: подсказки новичку, каждая показывается один раз --- */
  var TIPS = {
    /* новые ключи (…2), чтобы обновлённые подсказки увидели и те, кто уже закрыл старые */
    floor2: 'Комнаты темы идут по порядку — в каждой спросят все её вопросы. Последняя комната — босс: вопросы всей темы. Свои ошибки повторишь у стража на выходе и в «🔁 Повторении» на карте.',
    room2: 'Жми «Идти дальше» (Enter) — герой сам подойдёт к монстру, сундуку или алтарю (если у темы есть лекция). Сердечки монстра = сколько вопросов он задаст.',
    q3: 'Сначала спокойно прочитай вопрос — варианты появятся сами (или нажми 1–5). Можно открыть «📖 Книгу» в любой момент. Если долго думаешь, развернётся твоя «📝 Моя запись», а сверху появится «🔎 Загуглить». Нашёл ответ в книге или Google — запиши своими словами. «✓ Знаю» убирает лёгкий вопрос.',
    q2: 'Вопрос задаёт монстр в облачке, варианты — внизу (клавиши 1–5). Не знаешь — «🔎 Google» объяснит ответ, но такой вопрос потом спросит страж. «…» в облачке опускает вопрос вниз.'
  };
  function tipHtml(k) {
    S.tips = S.tips || {}; if (S.tips[k] || !TIPS[k]) return '';
    S.tips[k] = 1; D.persist();
    return '<div class="tip"><b>Обучение</b><span>' + esc(TIPS[k]) + '</span><button class="btn ghost" onclick="this.parentNode.remove()">Понятно</button></div>';
  }

  /* --- лут --- */
  /* серия: LUCK_RUN верных ответов подряд без подсказок → сундук удачи (обычная добыча + гарантированно редкий предмет) */
  var LUCK_RUN = 10;
  function luckChest() {
    var R = G.room; if (!R) return;
    var L = X.loot('chest'), rare = ['bigpot', 'feather', 'shield'][Math.floor(Math.random() * 3)];
    X.add(rare); L.items.push(rare); R.iq += L.iq; sfx('chest'); D.persist(); hud(); refreshHotbar();
    floater('🍀 Серия ' + R.run + '! Сундук удачи', 240, 50, '#97C459');
    var box = document.createElement('div'); box.className = 'luck-box';
    box.innerHTML = '<div class="wave-msg ok">🍀 Серия ' + R.run + ' без ошибок и подсказок — сундук удачи!</div>' + lootHtml(L);
    var anchor = panel.querySelector('.verdict'); if (anchor) anchor.after(box); else panel.appendChild(box);
  }
  function lootHtml(L) {
    var cells = '<div class="loot-it"><span class="iqbig">IQ</span><b>+' + L.iq + '</b></div>';
    L.items.forEach(function (k) { var it = X.ITEMS[k]; if (!it) return; cells += '<div class="loot-it" style="border-color:' + X.RAR_COL[it.rar] + '"><img src="' + X.iconUrl(it.icon) + '" alt=""><b>' + esc(it.name) + '</b></div>'; });
    if (L.weapon) { var W = X.WEAPONS[L.weapon]; cells += '<div class="loot-it big" style="border-color:' + X.RAR_COL[W.rar] + '"><span class="rar" style="background:' + X.RAR_COL[W.rar] + '">' + X.RAR[W.rar] + '</span><img src="' + X.iconUrl(W.icon) + '" alt=""><b>' + esc(W.name) + '</b><small>' + esc(W.desc) + '</small></div>'; }
    return '<div class="loot">' + cells + '</div>' + (L.weapon ? '<p class="hint">Новое оружие лежит в рюкзаке — возьми его в руку.</p>' : '');
  }
  function bossLoot() {
    var R = G.room, L = X.loot('boss'); R.iq += L.iq; D.persist(); hud(); roomLabels();
    floater('+' + L.iq + ' IQ', G.hero.x + 60, 120, '#CECBF6');
    setPanel('<div class="qtext">Железный сундук босса!</div>' + lootHtml(L), [btn('Идти дальше', 'primary', 'Enter', goNext), btn('Рюкзак', 'ghost', null, openBag)]); autoLoot();
  }

  /* ---------- клавиатура ---------- */
  document.addEventListener('keydown', function (e) {
    if (window.PR && PR.active) return;   /* за компьютером (💻 Практика) клавиши принадлежат Builder / EWB */
    if (window.TRY && TRY.active) return;   /* открыто окно «🧪 Попробовать» — клавиши его */
    if (e.target && e.target.tagName === 'TEXTAREA') return;
    if (G.caveSkip && (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape')) { e.preventDefault(); G.caveSkip(); return; }   /* пропустить картинку спуска */
    if (BK) { if (e.key === 'Escape') { e.preventDefault(); closeBook(); } else if (e.key === 'ArrowRight') flip(1); else if (e.key === 'ArrowLeft') flip(-1); else if (e.key === 'Enter' && e.target.tagName !== 'SELECT') { e.preventDefault(); closeBook(); } return; }
    if (G.modal) { if (e.key === 'Escape') closeModal(); else if (e.key === 'Enter' && G.modalEnter && e.target.tagName !== 'BUTTON') { e.preventDefault(); G.modalEnter(); } return; }
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (appEl.classList.contains('watch') && e.key === 'Enter') { e.preventDefault(); return; }
    if (G.scene === 'room' && G.room && G.room.mon && !e.ctrlKey && !e.metaKey && !e.altKey) {
      var lk = e.key.toLowerCase();
      if (lk === 't' || lk === 'е') { e.preventDefault(); toggleTr(); return; }
      var hk = Object.keys(X.ITEMS).filter(function (k) { return X.ITEMS[k].key && X.ITEMS[k].key.toLowerCase() === lk; })[0];
      if (hk) { e.preventDefault(); useItem(hk); return; }
    }
    if ((e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') && G.scene === 'room' && G.room && caveOn(G.room.f)) { e.preventDefault(); openCaveMap(); return; }
    if ((e.key === 'b' || e.key === 'B' || e.key === 'и' || e.key === 'И') && G.scene === 'room') { e.preventDefault(); openBookRoom(); return; }
    if (e.key === 'Enter' && G.buttons && G.buttons.length) { e.preventDefault(); var b = G.buttons.filter(function (x) { return x.key === 'Enter'; })[0] || G.buttons[0]; b.fn(); return; }
    if (/^[1-9]$/.test(e.key) && G.room && G.room.reveal && panel.querySelector('.opts.recall')) G.room.reveal();   /* клавиша ответа — сразу показать варианты */
    if (/^[1-9]$/.test(e.key)) { var opts = (G.scene === 'exam' ? screenEl : panel).querySelectorAll('.opt:not([disabled])'); var el = opts[+e.key - 1]; if (el) { e.preventDefault(); el.click(); } }
    /* Esc — меню-пауза (как в играх), Backspace — назад (не во время боя и экзамена) */
    if (e.key === 'Escape') { e.preventDefault(); openMenu(); return; }
    if (e.key === 'Backspace') { if (G.scene !== 'exam' && (G.scene !== 'room' || !G.room || !G.room.mon)) { e.preventDefault(); goBack(); } }
  });

  /* телепорт стража (как эндермен): мерцает и дрожит, сжимается в фиолетовый столб,
     вокруг взлетают и разлетаются частицы; через ~1,4 с остаются только гаснущие искры */
  /* облегчённый режим сам: в бою замеряем кадры; если устойчиво < ~22 кадров/с — выключаем частицы, ауры и перекраску.
     Свёрнутую вкладку не считаем (там кадры редкие нарочно). Выключенный вручную режим больше не включается сам. */
  var PERF = { n: 0, sum: 0 };
  function perfSample(dt) {
    if (S.cfg.lite != null || G.scene !== 'room' || document.visibilityState !== 'visible' || dt <= 0 || dt > 250) return;
    PERF.n++; PERF.sum += dt;
    if (PERF.n >= 150) {
      var avg = PERF.sum / PERF.n; PERF.n = 0; PERF.sum = 0;
      if (avg > 45) { S.cfg.lite = true; D.persist(); toast('Игра тормозила — включён облегчённый режим (без частиц). Выключить: Настройки.', '#FAC775'); }
    }
  }
  /* незваный гость: выходит из двери домика, идёт к герою; после ошибки убегает обратно */
  function drawIntruder(c, t) {
    var I = G.intruder; if (!I) return;
    var fy = A.FLOOR_Y + 8, dt = Math.min(50, t - (I.lt || t)); I.lt = t;
    if (I.target != null && Math.abs(I.x - I.target) > 1) {
      I.x += Math.sign(I.target - I.x) * dt * 0.09;
      if (Math.abs(I.x - I.target) <= 1) { I.x = I.target; if (I.target > 100 && !I.arrived) { I.arrived = true; intruderArrived(); } else if (I.target < 20) { G.intruder = null; hideBubble(); return; } }
    }
    if (I.dead && t - I.st > 900) return;
    c.save(); if (I.dir < 0) { c.translate(I.x * 2, 0); c.scale(-1, 1); }
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(I.x, fy, 18, 4, 0, 0, 7); c.fill();
    A.drawMonster(c, I.key, I.dead ? 'death' : I.state, t - I.st, I.x, fy); c.restore();
    if (!I.dead) A.hearts(c, I.x, monTop(I) - 12, I.done && I.q ? 1 : I.hp, 1);
  }
  var TP_MS = 2380;   /* +70% к прежним 1,4 с */
  function tpms() { return fast() ? 900 : TP_MS; }
  function drawTeleport(c, o, dt, fy) {
    if (dt > tpms()) return;
    var k = dt / tpms(), h = A.monHeight(o.key), top = fy - h;
    if (k < 0.55) {
      var a = (1 - k / 0.55) * (Math.floor(dt / 70) % 2 ? 0.55 : 1), jx = (Math.random() - 0.5) * 6 * (k / 0.55 + 0.2);
      c.save(); c.translate(o.x + jx, fy); c.scale(1 - k * 0.9, 1 + k * 0.25); c.translate(-o.x, -fy);
      A.drawMonster(c, o.key, 'idle', dt, o.x, fy, a); c.restore();
    }
    if (k > 0.25 && k < 0.8) {   /* столб света */
      var ca = Math.sin((k - 0.25) / 0.55 * Math.PI);
      c.fillStyle = 'rgba(176,124,255,' + (0.55 * ca).toFixed(3) + ')'; c.fillRect(o.x - 6, top - 30, 12, h + 30);
      c.fillStyle = 'rgba(235,215,255,' + (0.8 * ca).toFixed(3) + ')'; c.fillRect(o.x - 2, top - 30, 4, h + 30);
    }
    for (var i = 0; i < 26; i++) {   /* частицы: у каждой свой угол, скорость и цвет */
      var seed = (i * 97 + o.x * 13) % 360, ang = seed / 57.3, sp = 18 + (i * 37) % 30, life = 0.5 + ((i * 53) % 50) / 100;
      var p = Math.min(1, k / life); if (p >= 1) continue;
      var px = o.x + Math.cos(ang) * sp * p * 1.4, py = fy - h * 0.5 - (i % 3 === 0 ? h * 0.9 * p : Math.sin(ang) * sp * p) - 10 * p;
      c.fillStyle = (i % 3 ? 'rgba(176,124,255,' : 'rgba(240,220,255,') + (1 - p).toFixed(3) + ')';
      var s = i % 4 ? 2 : 3; c.fillRect(Math.round(px), Math.round(py), s, s);
    }
  }
  /* ---------- отрисовка ---------- */
  function draw(t) {
    var rawDt = t - (G.last || t), h = G.hero, dt = Math.min(50, rawDt); G.last = t;
    A.lite = S.cfg.lite === true;
    perfSample(rawDt);
    /* ходьба */
    var walking = false;
    if (h.target != null) {
      var d = h.target - h.x; if (Math.abs(d) < 1.5) { h.x = h.target; h.target = null; var cb = h.onArrive; h.onArrive = null; if (cb) cb(); }
      else { h.x += Math.sign(d) * Math.min(Math.abs(d), dt * 0.12); h.dir = Math.sign(d); walking = true; }
    }
    if (G.scene === 'house') { A.bgHouse(c, t); c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(SAGE_X, A.FLOOR_Y + 8, 16, 4, 0, 0, 7); c.fill(); A.drawMonster(c, 'sage', 'idle', t, SAGE_X, A.FLOOR_Y + 8); drawIntruder(c, t); lakeSign(c, t); }
    else if (G.scene === 'hall') { A.bgHall(c, t); hallSign(c, t); }
    else if (G.scene === 'path' && G.lib) { if (A.bgLib) A.bgLib(c, t, G.lib); else { A.bgHall(c, t); needArt(); } libHatch(c, t); }
    else if ((G.scene === 'event' || G.scene === 'lake') && G.ev) { if (A.bgEv) A.bgEv(c, t, G.ev); else { A.bgRoom(c, t, { theme: 'crypt' }); needArt(); } if (G.scene === 'lake') homeSign(c, t); }   /* файл рисовки не загрузился — не застываем, а догружаем */
    else if (G.scene === 'room' && G.room) A.bgRoom(c, t, { theme: themeOf(G.room.f), exit: true, exitOpen: G.room.objs.every(function (o) { return o.type !== 'mon' || o.dead; }), seed: G.room.k, goo: G.room.floor % 3 === 0, hole: G.room.floor % 2 === 0 });
    else return;
    var fy = A.FLOOR_Y + 8;
    /* объекты комнаты */
    if (G.scene === 'room' && G.room) G.room.objs.forEach(function (o) {
      if (o.type === 'altar') { A.altar(c, o.x, fy, t, o.used); return; }
      if (o.type === 'chest') {
        var fr = A.anim[o.open ? 'chest_full_open' : 'chest_full_open'] || [], k = o.open ? Math.min(2, Math.floor((t - (o.openAt || 0)) / 120)) : 0;
        A.frame(c, fr[o.open ? (o.openAt ? k : 2) : 0], o.x - 20, fy - 40, 2.5);
      } else if (o.type === 'mon') {
        if (o.tpAt) { drawTeleport(c, o, t - o.tpAt, fy); return; }   /* страж не умирает — телепортируется */
        if (o.dead && (!o.st || t - o.st > 900)) return;
        var st = o.dead ? 'death' : o.state, rw = A.MON[o.key].boss ? 34 : 22;
        /* кто сейчас спрашивает — тёплое пятно света под ним; остальные чуть бледнее */
        var asking = G.room.mon === o && !o.dead, others = G.room.mon && !G.room.mon.dead && !asking;
        if (asking) { c.fillStyle = 'rgba(250,199,117,' + (0.22 + 0.08 * Math.sin(t / 300)).toFixed(3) + ')'; c.beginPath(); c.ellipse(o.x, fy, rw + 12, 9, 0, 0, 7); c.fill(); }
        if (o.exam && !o.dead && !A.lite) {   /* сверхбосс экзамена: пульсирующая алая аура и искры */
          var pa = 0.18 + 0.1 * Math.sin(t / 260), oh = A.monHeight(o.key);
          var gr = c.createRadialGradient(o.x, fy - oh / 2, 8, o.x, fy - oh / 2, oh * 0.9); gr.addColorStop(0, 'rgba(255,60,60,' + pa.toFixed(3) + ')'); gr.addColorStop(1, 'rgba(120,0,40,0)');
          c.fillStyle = gr; c.fillRect(o.x - oh, fy - oh * 1.6, oh * 2, oh * 1.7);
          for (var si = 0; si < 8; si++) { var sp2 = ((t / 900 + si / 8) % 1); c.fillStyle = 'rgba(255,' + (120 + si * 15) + ',80,' + (1 - sp2).toFixed(2) + ')'; c.fillRect(o.x - 34 + ((si * 37) % 68), fy - 10 - sp2 * oh, 2, 2); }
        }
        c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(o.x, fy, rw, 5, 0, 0, 7); c.fill();
        if (A.MON[o.key].twin && !o.dead) A.drawMonster(c, o.key, st, t - o.st + 200, o.x + 14, fy, others ? 0.3 : 0.5);   /* «тень» Двойника */
        var MM = A.MON[o.key], mh = A.monHeight(o.key) * (o.big || 1);
        if (MM.el && !o.dead && (o.boss || o.p2 || o.tier === 'mini')) A.elemAura(c, MM.el, o.x, fy, mh, t, o.p2 ? 2 : 1);   /* аура стихии у боссов */
        A.drawMonster(c, o.key, st, t - o.st, o.x, fy, others ? 0.6 : 1, o.big, o.p2 ? (MM.tint || '') + ' saturate(1.5) brightness(1.15)' : null);
        if (MM.el && !o.dead) A.elemFx(c, MM.el, o.x, fy, mh, t, o.boss ? (o.p2 ? 3 : 2) : 1);   /* частицы стихии */
        if (!o.dead) A.hearts(c, o.x, monTop(o) - 12, o.hp, o.max);
        if (o.summonAt && t - o.summonAt < 900) {   /* пешка появляется в облаке искр */
          var sk = (t - o.summonAt) / 900;
          for (var pi = 0; pi < 18; pi++) { var pang = pi * 0.349, pr = 6 + sk * 34; c.fillStyle = 'rgba(' + (pi % 2 ? '226,75,74' : '250,199,117') + ',' + (1 - sk).toFixed(2) + ')'; c.fillRect(Math.round(o.x + Math.cos(pang) * pr), Math.round(fy - 24 + Math.sin(pang) * pr * 0.7), 3, 3); }
        }
      }
    });
    /* клетка с питомцем в комнате и питомцы (в библиотеке — бродят, в бою — тот, что ходит с тобой) */
    if (G.scene === 'room' && G.room && G.room.cage && A.drawCage) A.drawCage(c, t, G.room.cage.x, 96, G.room.cage.kind, G.room.cage.openT);
    drawPets(c, t, dt, fy);
    /* герой */
    {
      var anim = 'idle', f = Math.floor(t / 450);
      if (walking) { anim = 'walk'; f = Math.floor(t / 110); }
      if (h.attackAt && t - h.attackAt < 420) { anim = 'attack'; f = Math.max(0, Math.min(2, Math.floor((t - h.attackAt) / 140))); }
      var hurt = h.hurtAt && t - h.hurtAt < 380; if (hurt) { anim = 'hurt'; f = 0; }
      var lunge = h.attackAt && t - h.attackAt < 420 ? Math.sin((t - h.attackAt) / 420 * Math.PI) * 22 : 0;
      var knock = hurt ? -Math.sin((t - h.hurtAt) / 380 * Math.PI) * 8 : 0;
      var y = fy;
      c.save(); c.globalAlpha = hurt && Math.floor(t / 60) % 2 ? 0.55 : 1;
      c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(h.x + lunge + knock, fy, 18, 4.5, 0, 0, 7); c.fill();
      if (h.dir < 0) { c.translate(h.x * 2, 0); c.scale(-1, 1); }
      A.drawHero(c, anim, f, h.x + (h.dir < 0 ? -1 : 1) * (lunge + knock), y, 1.5);
      c.restore();
      /* дуга удара */
      if (anim === 'attack' && f === 1) { c.strokeStyle = 'rgba(255,243,176,.9)'; c.lineWidth = 2; c.beginPath(); c.arc(h.x + 34, fy - 32, 26, -1.1, 0.9); c.stroke(); }
      if ((G.scene === 'event' || G.scene === 'lake') && G.ev && A.evOver) A.evOver(c, t, G.ev, h);
    }
  }
  /* ошибка в одном кадре не должна останавливать всю игру */
  function loop(t) { requestAnimationFrame(loop); try { draw(t); if (G.drawErr) { G.drawErr = null; var de = $('drawErr'); if (de) de.hidden = true; } } catch (e) { if (!loop.warned) { loop.warned = 1; console.error(e); } drawErrShow(e); } }
  /* ошибка рисования — показываем её прямо на сцене (вместо «застывшей» картинки), чтобы можно было прислать скриншот */
  function drawErrShow(e) {
    var msg = String(e && e.message || e).slice(0, 140); if (G.drawErr === msg) return; G.drawErr = msg;
    c.fillStyle = '#0c0a12'; c.fillRect(0, 0, A.W, A.H);
    var el = $('drawErr'); if (!el) { el = document.createElement('div'); el.id = 'drawErr'; $('floaters').appendChild(el); }
    el.hidden = false; el.textContent = '⚠ Картинка не нарисовалась: ' + msg + ' (' + G.scene + (G.ev ? ' · ' + G.ev.kind : '') + '). Обнови страницу (Ctrl+F5); если повторится — пришли скриншот.';
    if (/is not a function|undefined/.test(msg)) needArt();
  }
  /* догрузить файлы рисовки, если какой-то не загрузился (например, открыли сайт во время обновления) */
  function needArt() {
    if (G.artReload) return; G.artReload = 1;
    var v = (document.querySelector('script[src*="game.js"]') || {}).src; v = v && v.split('?v=')[1] || Date.now();
    ['lib-art', 'ev-art', 'pets', 'ev3-art'].forEach(function (n) { var ok = { 'lib-art': A.bgLib, 'ev-art': A.bgEv, pets: A.drawPet, 'ev3-art': A.EV3 }[n]; if (ok) return; var s = document.createElement('script'); s.src = 'js/' + n + '.js?v=' + v + '&r=' + Date.now(); document.head.appendChild(s); });
    setTimeout(function () { G.artReload = 0; }, 8000);
  }
  /* для проверки: мгновенно довести героя до цели (вкладка в фоне не анимируется) */
  window.DGame = { G: G, lib: function () { if (G.scene === 'path') enterLib(); }, toast: function (m) { toast(m, '#9FE1CB'); }, bookFor: function (q) { return bookFor(q); }, liar: function () { G.liarForce = 1; }, pet: function (cb) { petRescue(cb || function () {}); }, cage: function () { G.cageForce = 1; }, ev: function (k, sid) { G.evForce = k; buildArena(sid || D.subjId, 'all', 1); }, go: function (s, a) { go(s, a); }, next: function () { goNext(); }, skip: function () { var h = G.hero; if (h.target != null) { h.x = h.target; h.target = null; var cb = h.onArrive; h.onArrive = null; if (cb) cb(); } } };

  /* ---------- старт ---------- */
  if (A.loadPets) A.loadPets();
  /* Философия пересобрана из учебника StudyPlay (ноябрь 2026): у части вопросов поправлен текст — их номер поменялся.
     Один раз переносим прогресс со старых номеров на новые (idmap.json: старый → новый). */
  function migrateIds(sid, ver) {
    S.idmig = S.idmig || {}; if (S.idmig[sid] === ver) return;
    fetch('data/subjects/' + sid + '/idmap.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (map) {
      if (!map) return; var n = 0;
      Object.keys(map).forEach(function (o) {
        var nw = map[o];
        if (D.save.srs[o] && !D.save.srs[nw]) { D.save.srs[nw] = D.save.srs[o]; n++; }
        if (D.save.known && D.save.known[o]) D.save.known[nw] = 1;
      });
      S.idmig[sid] = ver; D.persist(); if (n) console.info('прогресс перенесён:', sid, n);
    }).catch(function () {});
  }
  Promise.all([A.load(), D.load()]).then(function () {
    migrateIds('phil', 1);
    $('loading').classList.add('gone');
    requestAnimationFrame(loop);
    G.sessStart = Date.now(); G.sessL0 = learnedAll();   /* для «выхода на высокой ноте» */
    go('house');
  }).catch(function (e) {
    $('loading').innerHTML = '<div style="max-width:420px;text-align:center">Не удалось загрузить подземелье. Проверь интернет и обнови страницу.<br><small>' + esc(e.message || e) + '</small></div>';
  });
})();
