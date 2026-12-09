/* =====================================================================
   ПРОХОЖДЕНИЕ ТЕСТА (один компонент для Тестера и тестов из папок).
   SP.Quiz(контейнер, вопросы, { title, onExit }) — запускает тест.
   Есть: навигация по номерам, один/несколько ответов, ввод с клавиатуры,
   перевод, поиск в Google, работа над ошибками, итог.
   Клавиши: 1–9 — выбрать вариант, Enter — ответить / дальше.
   ===================================================================== */
(function () {
  'use strict';
  var SP = window.SP, E = SP.testEngine, esc = SP.esc;

  /* Кнопки «Сверхпоиск», «Режим ИИ», «Перевести» для нижней панели теста (тестер и плеер) */
  SP.quizTools = function (p, translated) {
    var auto = !!SP.settings.get('autoTr'), on = auto && translated;
    var tl = on ? SP.t('quiz.autoTrOn') : translated ? SP.t('quiz.original') : SP.t('quiz.translate');
    return '<button type="button" class="btn btn-sm btn-tool tool-super" id="' + p + 'Super" data-tip="' + esc(SP.t('quiz.superTip')) + '">' + SP.icon('scan-search') + '<span>' + esc(SP.t('quiz.super')) + '</span></button>' +
      '<button type="button" class="btn btn-sm btn-tool tool-ai" id="' + p + 'Ai" data-tip="' + esc(SP.t('quiz.aiTip')) + '">' + SP.icon('sparkles') + '<span>' + esc(SP.t('quiz.ai')) + '</span></button>' +
      '<div class="tool-tr-wrap"><button type="button" class="btn btn-sm btn-tool tool-tr' + (on ? ' is-auto' : '') + '" id="' + p + 'Tr" aria-pressed="' + !!translated + '"' + (on ? ' data-tip="' + esc(SP.t('quiz.autoTrTip')) + '"' : '') + '>' + SP.icon(on ? 'check' : 'languages') + '<span>' + esc(tl) + '</span></button>' +
      '<label class="tr-auto"><span class="switch switch-sm"><input type="checkbox" data-autotr' + (auto ? ' checked' : '') + '><span class="track"></span></span><span>' + esc(SP.t('settings.autoTr')) + '</span></label></div>';
  };

  SP.Quiz = function (host, questions, opts) {
    opts = opts || {};
    var fresh = function (arr) { return SP.shuffle(arr).map(function (x) { return Object.assign({}, x, { opts: SP.shuffle((x.opts || []).map(function (o, i) { return Object.assign({}, o, { _oi: o._oi == null ? i : o._oi }); })) }); }); };
    var full = questions.map(function (x) { return Object.assign({}, x, { opts: (x.opts || []).map(function (o) { return Object.assign({}, o); }) }); });
    var quiz = fresh(full), ans = quiz.map(function () { return null; }), cur = 0, sel = new Set(), round = 1, tr = {}, trOn = {}, finished = false;
    /* opts.resume — продолжить сохранённый тест; opts.onSave(state) — сохранять после каждого шага; opts.onAnswer(q, ok, текст ответа) */
    var completed = false, R = opts.resume;
    if (R && R.quiz && R.quiz.length) { quiz = R.quiz; ans = quiz.map(function (_, i) { return (R.ans || [])[i] || null; }); cur = SP.clamp(R.cur || 0, 0, quiz.length - 1); round = R.round || 1; }
    function save() {
      if (!opts.onSave || completed) return;
      opts.onSave({ items: quiz.map(function (q) { return { id: E.qid(q), o: (q.opts || []).map(function (o) { return o._oi; }), r: q._rep ? 1 : 0 }; }), ans: ans, cur: cur, round: round });
    }

    function reset(list) { completed = false; quiz = list; reps = {}; ans = quiz.map(function () { return null; }); cur = 0; sel = new Set(); tr = {}; trOn = {}; finished = false; show(); }

    function navHtml() {
      var btn = function (i) { var a = ans[i]; return '<button type="button" class="qn' + (a ? (a.ok ? ' ok' : ' bad') : '') + (i === cur ? ' cur' : '') + '" data-i="' + i + '" aria-label="' + esc(SP.t('quiz.goTo', { n: i + 1 })) + '"' + (i === cur ? ' aria-current="step"' : '') + '>' + (i + 1) + '</button>'; };
      if (quiz.length <= 50) return quiz.map(function (_, i) { return btn(i); }).join('');
      var set = {}; [0, 1, quiz.length - 2, quiz.length - 1, cur, cur - 1, cur + 1, cur - 2, cur + 2].forEach(function (i) { if (i >= 0 && i < quiz.length) set[i] = 1; });
      var out = [], prev = -1;
      Object.keys(set).map(Number).sort(function (a, b) { return a - b; }).forEach(function (i) { if (prev >= 0 && i - prev > 1) out.push('<span class="qn-gap">…</span>'); out.push(btn(i)); prev = i; });
      return out.join('');
    }

    function show() {
      finished = false;
      var q = quiz[cur], a = ans[cur], kb = E.isKb(q), multi = !kb && q.n > 1, done = ans.filter(Boolean).length;
      var T = trOn[cur] && tr[cur], X = E.ext(), capN = E.cap(q), full80 = !a && multi && sel.size >= capN;
      var optsHtml = (q.opts || []).map(function (o, i) {
        var c = ''; if (a) { if (o.right) c = 'right'; else if (a.sel.indexOf(i) >= 0) c = 'wrong'; } else if (sel.has(i)) c = 'sel';
        var on = a ? (o.right || a.sel.indexOf(i) >= 0) : sel.has(i);
        var mark = a ? (o.right ? SP.icon('check') : (a.sel.indexOf(i) >= 0 ? SP.icon('x') : '')) : (on ? SP.icon('check') : '');
        return '<button type="button" class="opt ' + c + '" data-o="' + i + '"' + (a || (full80 && !sel.has(i)) ? ' disabled' : '') + ' aria-pressed="' + on + '">' +
          '<span class="opt-mark ' + (multi ? 'sq' : 'rd') + '" aria-hidden="true">' + mark + '</span>' +
          '<span class="opt-key" aria-hidden="true">' + (i < 9 ? i + 1 : '') + '</span>' +
          '<span class="opt-text">' + E.richHtml(T ? T.o[i] : o.t, true) + E.img(o.img, 'opt-img') + (T ? '<span class="opt-orig">' + esc(o.t) + '</span>' : '') + '</span></button>';
      }).join('');
      var kbHtml = kb ? '<div class="field"><label class="label" for="kbAns">' + esc(SP.t('quiz.typeAnswer')) + '</label><input class="input kb-input" id="kbAns" autocomplete="off" value="' + esc(a ? a.typed : '') + '" placeholder="' + esc(SP.t('quiz.yourAnswer')) + '"' + (a ? ' disabled' : '') + '><span class="hint">' + esc(SP.t('quiz.kbHint')) + '</span></div>' : '';
      var verdict = a ? '<div class="alert ' + (a.ok ? 'alert-success' : 'alert-danger') + '">' + SP.icon(a.ok ? 'circle-check' : 'circle-x') + '<div class="alert-body"><b>' + esc(SP.t(a.ok ? 'quiz.right' : 'quiz.wrong')) + '</b>' + (kb && !a.ok ? '<span>' + esc(SP.t('quiz.correctIs', { a: q.answer })) + '</span>' : '') + '</div></div>' + E.explainHtml(q) : '';
      if (X && a && !a.ok && !kb && multi && a.sc > 0) verdict = verdict.replace('</b>', '</b><span>' + esc(SP.t('quiz.partial', { p: Math.round(a.sc * 100) })) + '</span>');
      var typeLabel = kb ? SP.t('quiz.kindKb') : multi ? SP.t('quiz.kindMulti', { n: q.n }) : SP.t('quiz.kindSingle');
      var primary = '';
      if (!a && kb) primary = '<button type="button" class="btn btn-primary" id="qCheck">' + SP.icon('check') + '<span>' + esc(SP.t('quiz.check')) + '</span></button>';
      else if (!a && multi) primary = '<button type="button" class="btn btn-primary" id="qOk"' + (sel.size ? '' : ' disabled') + '>' + SP.icon('check') + '<span>' + esc(SP.t('quiz.answer')) + '</span></button>';
      var nextBtn = cur < quiz.length - 1
        ? '<button type="button" class="btn ' + (a || (!kb && !multi) ? 'btn-primary' : '') + '" id="qNext">' + esc(SP.t('quiz.next')) + SP.icon('arrow-right') + '</button>'
        : '<button type="button" class="btn ' + (a ? 'btn-success' : '') + '" id="qFin">' + SP.icon('circle-check') + '<span>' + esc(SP.t('quiz.finish')) + '</span></button>';

      host.innerHTML = '<div class="quiz stack">' +
        '<section class="card card-flat quiz-top"><div class="row-between"><div class="stack-sm"><b>' + esc(opts.title || SP.t('nav.tester')) + '</b>' +
        '<span class="small muted">' + (round > 1 ? esc(SP.t('quiz.round', { n: round })) + ' · ' : '') + esc(SP.t('quiz.progress', { i: cur + 1, n: quiz.length, d: done })) + '</span></div>' +
        '<div class="row row-nowrap quiz-top-a">' + (SP.focus && opts.focus !== false ? SP.focus.btn(true, 'btn-ghost') : '') +
        '<button type="button" class="btn btn-ghost" id="qExit">' + SP.icon('x') + '<span>' + esc(SP.t('quiz.exit')) + '</span></button></div></div>' +
        '<div class="progress"><i style="width:' + Math.round(done / quiz.length * 100) + '%"></i></div>' +
        '<nav class="qn-list" aria-label="' + esc(SP.t('quiz.nav')) + '">' + navHtml() + '</nav></section>' +
        '<section class="card quiz-card"><div class="row-between"><span class="badge">' + esc(typeLabel) + '</span>' + (X ? E.stars(q) : '') + '</div>' +
        (X && multi && !a && capN < q.opts.length ? '<div class="small subtle">' + esc(SP.t('quiz.capHint', { n: capN })) + '</div>' : '') +
        '<div class="q-text"><span class="q-num">' + (cur + 1) + '.</span>' + E.richHtml(T ? T.q : q.q) + '</div>' + E.img(q.img) +
        (T ? '<div class="q-orig small subtle">' + E.richHtml(q.q, true) + '</div>' : '') +
        (kb ? kbHtml : '<div class="opts" role="group">' + optsHtml + '</div>') + verdict + '</section>' +
        '<div class="quiz-foot"><div class="quiz-tools" role="group" aria-label="' + esc(SP.t('quiz.tools')) + '">' + SP.quizTools('q', !!T) + '</div>' +
        '<div class="quiz-nav">' + (SP.settings.get('hotkeys') !== false ? '<span class="kbd-hint" aria-hidden="true" title="' + esc(SP.t('quiz.keysTip')) + '"><kbd>&larr;</kbd><kbd>&rarr;</kbd><kbd>1-9</kbd><kbd>Enter</kbd></span>' : '') +
        '<button type="button" class="btn" id="qBack"' + (cur === 0 ? ' disabled' : '') + '>' + SP.icon('arrow-left') + '<span>' + esc(SP.t('common.back')) + '</span></button>' +
        primary + nextBtn + '</div></div></div>';
      wire(q, a, kb, multi); save(); E.math(host);
    }

    function wire(q, a, kb, multi) {
      var $ = function (s) { return SP.$(s, host); };
      SP.$$('.qn', host).forEach(function (b) { b.onclick = function () { cur = +b.getAttribute('data-i'); sel = new Set(); show(); }; });
      SP.$$('.opt', host).forEach(function (b) { b.onclick = function () { pick(+b.getAttribute('data-o')); }; });
      $('#qExit').onclick = exit;
      $('#qBack').onclick = function () { if (cur > 0) { cur--; sel = new Set(); show(); } };
      var nx = $('#qNext'); if (nx) nx.onclick = function () { cur++; sel = new Set(); show(); };
      var fn = $('#qFin'); if (fn) fn.onclick = finish;
      var ok = $('#qOk'); if (ok) ok.onclick = function () { submitSel(Array.from(sel)); };
      var ck = $('#qCheck'); if (ck) ck.onclick = submitKb;
      var ki = $('#kbAns');
      if (ki) { ki.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); if (!ans[cur]) submitKb(); else if (nx) nx.click(); else if (fn) fn.click(); } }; if (!a) setTimeout(function () { ki.focus(); }, 30); }
      $('#qSuper').onclick = function () { E.google(E.aiPrompt(q)); };
      $('#qAi').onclick = function () { E.google(E.aiPrompt(q), true); };
      $('#qTr').onclick = function () { toggleTr(this); };
      var at = SP.$('[data-autotr]', host); if (at) at.onchange = function () { SP.settings.set('autoTr', at.checked); if (!at.checked) trOn[cur] = false; else delete trOn[cur]; show(); var n = SP.$('[data-autotr]', host); if (n) n.focus(); };
      /* Автоперевод: переводим вопрос сразу, если пользователь сам не вернул оригинал */
      if (SP.settings.get('autoTr') && trOn[cur] === undefined) { trOn[cur] = false; toggleTr($('#qTr')); }
    }

    function pick(i) {
      var q = quiz[cur]; if (ans[cur]) return;
      if (q.n === 1) submitSel([i]);
      else { if (sel.has(i)) sel.delete(i); else if (sel.size < E.cap(q)) sel.add(i); show(); }
    }
    /* Память ошибок: записать ответ; при ошибке этот же вопрос вернётся через 3–7 вопросов
       ровно один раз за тест — как ни ответишь во второй раз, больше он не повторится. */
    var reps = {};
    function remember(q, ok) {
      var id = E.qid(q); SP.mem.record(id, ok);
      if (opts.onAnswer) { var a = ans[cur]; opts.onAnswer(q, ok, a && a.typed != null ? a.typed : (a ? a.sel.map(function (i) { return q.opts[i] ? q.opts[i].t : ''; }).join('; ') : '')); }
      if (ok || finished) return;
      if (q._rep || reps[id]) return; reps[id] = 1;
      for (var j = cur + 1; j < quiz.length; j++) if (!ans[j] && E.qid(quiz[j]) === id) return;
      var pos = Math.min(quiz.length, cur + 3 + Math.floor(Math.random() * 5));
      var copy = Object.assign({}, q, { opts: SP.shuffle((q.opts || []).map(function (o) { return Object.assign({}, o); })), _rep: true });
      quiz.splice(pos, 0, copy); ans.splice(pos, 0, null);
      var shift = function (o) { var n = {}; Object.keys(o).forEach(function (k) { var i = +k; n[i >= pos ? i + 1 : i] = o[k]; }); return n; };
      tr = shift(tr); trOn = shift(trOn);
    }
    function submitSel(s) { var q = quiz[cur], ok = E.checkChoice(q, s); ans[cur] = { sel: s, ok: ok, sc: ok ? 1 : E.partial(q, s) }; remember(q, ans[cur].ok); sel = new Set(); show(); focusNext(); }
    function submitKb() {
      var q = quiz[cur], inp = SP.$('#kbAns', host), typed = inp ? inp.value : '';
      if (!typed.trim()) { if (inp) { inp.setAttribute('aria-invalid', 'true'); inp.focus(); } return; }
      ans[cur] = { sel: [], typed: typed, ok: E.checkKeyboard(q, typed) }; remember(q, ans[cur].ok); show(); focusNext();
    }
    function focusNext() { var b = SP.$('#qNext', host) || SP.$('#qFin', host); if (b) b.focus(); }

    function toggleTr(btn) {
      var i = cur;
      if (trOn[i]) { trOn[i] = false; return show(); }
      if (tr[i]) { trOn[i] = true; return show(); }
      SP.busy(btn, true);
      var tl = SP.settings.get('trLang') || 'ru';
      E.translateQ(quiz[i], tl).then(function (r) { tr[i] = r; trOn[i] = true; }, function () { E.translateFallback(quiz[i], tl); })
        .then(function () { if (i === cur && !finished) show(); });
    }

    /* вышли из теста — выходим и из полного экрана */
    function unfocus() { if (SP.focus && SP.focus.is()) SP.focus.set(false); }
    function exit() {
      if (!ans.some(Boolean) || finished) { unfocus(); if (opts.onExit) opts.onExit(); return; }
      SP.confirm({ title: SP.t('quiz.exitTitle'), text: SP.t('quiz.exitText'), okLabel: SP.t('quiz.exit'), danger: true }).then(function (ok) { if (ok) { unfocus(); if (opts.onExit) opts.onExit(); } });
    }

    function finish() {
      finished = true; completed = true;
      /* итог — по первым попыткам; тихие повторы ошибок (_rep) в счёт не идут */
      var base = quiz.map(function (_, i) { return i; }).filter(function (i) { return !quiz[i]._rep; });
      var okN = base.filter(function (i) { return ans[i] && ans[i].ok; }).length, bad = base.filter(function (i) { return ans[i] && !ans[i].ok; }).length, skip = base.length - okN - bad;
      var pct = Math.round(okN / (base.length || 1) * 100), plHtml = '';
      if (E.ext()) {
        /* как в Платонусе: вес = сложность (1/2/3), за несколько ответов — доля балла */
        var wA = 0, wR = 0, cnt = [0, 0, 0, 0], rc = [0, 0, 0, 0];
        base.forEach(function (i) { var q = quiz[i], l = q.lvl || 1, a = ans[i], s = a ? (a.ok ? 1 : (a.sc || 0)) : 0; wA += l; wR += l * s; cnt[l]++; if (a && a.ok) rc[l]++; });
        pct = Math.round(wR / (wA || 1) * 100);
        var th = function (k) { return '<th>' + esc(SP.t(k)) + '</th>'; };
        plHtml = '<section class="card"><div class="card-head"><div class="card-title">' + SP.icon('list-checks') + esc(SP.t('quiz.plTable')) + '</div></div>' +
          '<div class="table-wrap"><table class="table pl-res"><thead><tr><th colspan="3">' + esc(SP.t('quiz.plTotal')) + '</th><th colspan="3">' + esc(SP.t('quiz.plRight')) + '</th><th rowspan="2">' + esc(SP.t('quiz.plMark')) + '</th></tr>' +
          '<tr>' + th('quiz.plEasy') + th('quiz.plMid') + th('quiz.plHard') + th('quiz.plEasy') + th('quiz.plMid') + th('quiz.plHard') + '</tr></thead>' +
          '<tbody><tr><td>' + cnt[1] + '</td><td>' + cnt[2] + '</td><td>' + cnt[3] + '</td><td>' + rc[1] + '</td><td>' + rc[2] + '</td><td>' + rc[3] + '</td><td><b>' + pct + '</b></td></tr></tbody></table></div>' +
          '<p class="small muted">' + esc(SP.t('quiz.plWeighted')) + '</p></section>';
      }
      var wrong = base.filter(function (i) { return !ans[i] || !ans[i].ok; }).map(function (i) { return quiz[i]; });
      var errs = base.map(function (i) { return { q: quiz[i], i: i, a: ans[i] }; }).filter(function (x) { return !x.a || !x.a.ok; }).map(function (x) {
        var right = E.isKb(x.q) ? x.q.answer : x.q.opts.filter(function (o) { return o.right; }).map(function (o) { return o.t; }).join('; ');
        return '<div class="err-item"><div class="row"><span class="badge ' + (x.a ? 'badge-danger' : '') + '">' + (x.i + 1) + '</span>' + (x.a ? '' : '<span class="small subtle">' + esc(SP.t('quiz.skipped')) + '</span>') + '</div>' + E.richHtml(x.q.q, true) + '<div class="small"><b class="text-success">' + esc(SP.t('quiz.correct')) + ':</b> ' + esc(right) + '</div></div>';
      }).join('');
      var tone = pct >= 90 ? 'success' : pct >= 50 ? 'warning' : 'danger';
      host.innerHTML = '<div class="quiz stack">' +
        '<section class="card result-card"><div class="result-score ' + tone + '"><span class="result-pct">' + pct + '%</span><span class="small">' + esc(SP.t(pct >= 90 ? 'quiz.great' : pct >= 50 ? 'quiz.good' : 'quiz.tryAgain')) + '</span></div>' +
        '<div class="result-stats"><div><b class="text-success">' + okN + '</b><span>' + esc(SP.t('quiz.statRight')) + '</span></div><div><b class="text-danger">' + bad + '</b><span>' + esc(SP.t('quiz.statWrong')) + '</span></div><div><b>' + skip + '</b><span>' + esc(SP.t('quiz.statSkip')) + '</span></div><div><b>' + base.length + '</b><span>' + esc(SP.t('quiz.statTotal')) + '</span></div></div>' +
        '<p class="muted small">' + esc(round > 1 ? SP.t('quiz.round', { n: round }) + '. ' : '') + esc(wrong.length ? SP.t('quiz.canRedo') : SP.t('quiz.perfect')) + '</p>' +
        '<div class="btn-group">' + (wrong.length ? '<button type="button" class="btn btn-primary" id="rRedo">' + SP.icon('rotate-ccw') + '<span>' + esc(SP.t('quiz.redo', { n: wrong.length })) + '</span></button>' : '') +
        (round > 1 ? '<button type="button" class="btn" id="rFull">' + SP.icon('list-checks') + '<span>' + esc(SP.t('quiz.fullAgain')) + '</span></button>' : '') +
        '<button type="button" class="btn" id="rAgain">' + SP.icon('refresh-cw') + '<span>' + esc(SP.t('quiz.again')) + '</span></button>' +
        '<button type="button" class="btn" id="rReview">' + SP.icon('eye') + '<span>' + esc(SP.t('quiz.review')) + '</span></button>' +
        '<button type="button" class="btn btn-ghost" id="rHome">' + SP.icon('house') + '<span>' + esc(SP.t('quiz.toStart')) + '</span></button></div></section>' +
        plHtml + (errs ? '<section class="card"><div class="card-head"><div class="card-title">' + SP.icon('triangle-alert') + esc(SP.t('quiz.errors')) + '</div></div><div class="stack">' + errs + '</div></section>' : '') + '</div>';
      var $ = function (s) { return SP.$(s, host); };
      var rd = $('#rRedo'); if (rd) rd.onclick = function () { round++; reset(fresh(wrong)); };
      var rf = $('#rFull'); if (rf) rf.onclick = function () { round = 1; reset(fresh(full)); };
      $('#rAgain').onclick = function () { reset(fresh(quiz.filter(function (q) { return !q._rep; }))); };
      $('#rReview').onclick = function () { cur = 0; show(); };
      $('#rHome').onclick = function () { if (opts.onExit) opts.onExit(); };
      if (opts.onFinish) opts.onFinish({ pct: pct, ok: okN, bad: bad, total: quiz.length });
      var first = rd || $('#rAgain'); if (first) first.focus();
      E.math(host);
    }

    /* Горячие клавиши, пока тест на экране: ← → вопросы, 1–9 вариант, Enter ответ/дальше, Esc снять фокус.
       В полях ввода не работают; при Ctrl/Alt/Meta и в чужих модальных окнах — тоже. */
    function onKey(e) {
      if (!host.isConnected || host.offsetParent === null || finished) return;
      if (SP.settings.get('hotkeys') === false) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var t = e.target; if (t && t.closest && t.closest('input,textarea,select,[contenteditable],[contenteditable="true"]')) return;
      if (document.querySelector('.modal-backdrop') && !host.closest('.modal-backdrop')) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        var nb = e.key === 'ArrowLeft' ? SP.$('#qBack:not([disabled])', host) : SP.$('#qNext', host);
        if (nb) { e.preventDefault(); nb.click(); }
      }
      else if (e.key === 'Escape') { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); }
      else if (/^[1-9]$/.test(e.key)) { var o = SP.$('.opt[data-o="' + (+e.key - 1) + '"]', host); if (o && !o.disabled) { e.preventDefault(); o.click(); } }
      else if (e.key === 'Enter' && (!t || t === document.body)) {
        var b = SP.$('#qOk:not([disabled])', host) || SP.$('#qNext', host) || SP.$('#qFin', host); if (b) { e.preventDefault(); b.click(); }
      }
    }
    document.addEventListener('keydown', onKey);
    show();
    return { destroy: function () { document.removeEventListener('keydown', onKey); unfocus(); } };
  };
})();
