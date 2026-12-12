/* =====================================================================
   ФАЙЛЫ ИЗ PLATONUS (учебная аудитория) — в папке предмета, вкладка «Файлы».
   Откуда: программа «Мои оценки» для Windows (tools/platonus-grades) → «+ файлы курсов»
   или кнопка «Скачать из Platonus» здесь (ссылка studyplay-grades:files). Программа кладёт
   рядом с собой папку «Файлы курсов»: <Предмет>/<файл> и список studyplay-files.json —
   одинаковые файлы (по SHA-256) там уже один раз, у каждого — разделы (Лекции, Практика, СРС…).
   Здесь: «Загрузить папку» → файлы в IndexedDB этого браузера (studyplay-plfiles, ключ — sha256),
   список — localStorage (SP.gkey('sp-plfiles-v1')): { taken, year, term, map: {предмет Platonus: папка сайта | ''}, files: [...] }.
   «Залить группе» (нужен ключ GitHub) — файлы в data/<группа>/files/<Предмет>/ и записи в manifest.json
   (kind 'material', sections, sha256, from 'platonus') одним коммитом; одинаковые с уже залитыми не грузятся.
   Раздел #/platonus — все предметы сразу. Ничего не теряется: файл, который убрали из Platonus, остаётся
   (gone — дата, когда пропал); удалить можно только самому (корзина; deleted — больше не подтягивать).
   Новое с прошлого раза — fresh (значок «новое» + уведомление), «Просмотрено» снимает.
   Папку «Файлы курсов» (Chrome/Edge) запоминаем (studyplay-plfiles-meta → 'dir'): при возвращении на сайт и
   после «Скачать новое» сайт сам перечитывает её и показывает уведомление, если программа скачала новое.
   ===================================================================== */
(function () {
  'use strict';
  var esc = SP.esc, IDB = SP.idb('studyplay-plfiles'), META = SP.idb('studyplay-plfiles-meta'), KEY = 'sp-plfiles-v1';
  var HAS_FS = typeof window.showDirectoryPicker === 'function';
  var MAXB = 95 * 1048576;   /* GitHub не принимает файлы больше 100 МБ */
  var rerender = function () { };
  var busy = false;

  function idx() { var x = SP.store.get(SP.gkey(KEY), null); return x && Array.isArray(x.files) ? x : null; }
  function saveIdx(x) { SP.store.set(SP.gkey(KEY), x); }
  var arr = function (v) { return v == null ? [] : [].concat(v); };
  var nfc = function (s) { return String(s || '').normalize ? String(s || '').normalize('NFC') : String(s || ''); };
  var safe = function (n) { return String(n || '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'file'; };
  var lcName = function (n) { return SP.lc(String(n || '').replace(/\(_[^)]*\)\s*$/, '')); };
  var cleanPl = function (n) { return String(n || '').replace(/\s*\(_[^)]*\)\s*$/, ''); };
  var keyOf = function (f) { return f.subject + '|' + f.sha256; };
  function byKey(k) { var x = idx(); return x ? x.files.filter(function (f) { return keyOf(f) === k; })[0] : null; }
  function siteSubjectFor(x, pl) { var t = target(x, pl); if (!t) return null; return SP.hub.data().subjects.filter(function (s) { return lcName(s.name) === lcName(t); })[0] || null; }
  function freshCount() { var x = idx(); return x ? x.files.filter(function (f) { return f.fresh; }).length : 0; }

  /* ---------- предмет Platonus → папка сайта ---------- */
  function words(n) {
    return lcName(n).replace(/\+/g, ' ').replace(/[^0-9a-zа-яёәіңғүұқөһ]+/gi, ' ').split(' ').filter(function (w) { return w.length > 0; });
  }
  function score(a, b) {
    if (lcName(a) === lcName(b)) return 1;
    var A = words(a), B = words(b); if (!A.length || !B.length) return 0;
    var common = A.filter(function (w) { return B.indexOf(w) >= 0; }).length;
    return common / (A.length + B.length - common);
  }
  function siteSubjects() { return (SP.hub.data().subjects || []).filter(function (s) { return lcName(s.name) !== 'экзамен'; }); }
  function guess(pl) {
    var best = null, bs = 0.3;
    siteSubjects().forEach(function (s) { var k = score(pl, s.name); if (k > bs) { bs = k; best = s; } });
    return best ? best.name : null;
  }
  /* в какую папку сайта идёт предмет Platonus: имя папки, '' — не показывать, null — ещё не решено */
  function target(x, pl) { var m = x.map || {}; return Object.prototype.hasOwnProperty.call(m, pl) ? m[pl] : null; }
  function filesFor(s) {
    var x = idx(); if (!x) return [];
    return x.files.filter(function (f) { var t = target(x, f.subject); return t && lcName(t) === lcName(s.name); });
  }
  /* такой же файл уже есть у группы (залит раньше): тот же sha256 или то же имя с тем же размером */
  function inGroup(s, f) {
    var x = idx(), pushed = (x && x.pushed) || {};
    if (pushed[f.sha256 + '|' + lcName(s.name)]) return true;
    return (s.materials || []).some(function (m) { return m.base && ((m.sha256 && m.sha256 === f.sha256) || (m.name === f.name && (m.size || 0) === (f.size || 0))); });
  }

  /* ---------- папка предмета ---------- */
  function actsHtml() {
    return '<button type="button" class="btn btn-sm" id="plfLoad" data-tip="' + esc(SP.t('plf.loadTip')) + '">' + SP.icon('graduation-cap', 'ic-sm') + '<span>' + esc(SP.t('plf.btn')) + '</span></button>';
  }
  /* строка файла: значки «новое» / «убран из Platonus» / «у группы», скачать, удалить */
  function rowHtml(f, s) {
    var meta = [f.size ? SP.formatSize(f.size) : '', arr(f.sections).join(', ')].filter(Boolean).join(' · ');
    var k = esc(keyOf(f));
    return '<div class="list-row' + (f.gone ? ' plf-gone' : '') + '">' +
      '<button type="button" class="list-row-main" data-plopen="' + k + '">' + SP.fileIcon(f.name, '', false) +
      '<span class="meta"><b>' + esc(f.name) + '</b><small>' + esc(meta) + '</small></span></button>' +
      (f.fresh ? '<span class="badge plf-new" data-tip="' + esc(SP.t('plf.newTip', { d: f.first ? SP.fmtDateTime(Date.parse(f.first)) : '—' })) + '">' + SP.icon('sparkles') + esc(SP.t('plf.new')) + '</span>' : '') +
      (f.gone ? '<span class="badge plf-gone-b" data-tip="' + esc(SP.t('plf.goneTip', { d: SP.fmtDateTime(Date.parse(f.gone)) })) + '">' + SP.icon('triangle-alert') + esc(SP.t('plf.gone')) + '</span>' : '') +
      (s && inGroup(s, f) ? '<span class="badge" data-tip="' + esc(SP.t('plf.inGroupTip')) + '">' + SP.icon('users') + esc(SP.t('plf.inGroup')) + '</span>' : '') +
      '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-pldl="' + k + '" aria-label="' + esc(SP.t('common.download')) + '" data-tip="' + esc(SP.t('common.download')) + '">' + SP.icon('download') + '</button>' +
      '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-pldel="' + k + '" aria-label="' + esc(SP.t('plf.del')) + '" data-tip="' + esc(SP.t('plf.delTip')) + '">' + SP.icon('trash-2') + '</button></div>';
  }
  function folderHtml(s) {
    var list = filesFor(s); if (!list.length) return '';
    var x = idx(), dev = !!(SP.devCore && SP.devCore.hasKey());
    var nNew = list.filter(function (f) { return !inGroup(s, f); }).length;
    var open = (SP.store.get('sp-plf-open2', {}) || {})[s.id] === true;   /* по умолчанию свёрнут */
    var rows = list.map(function (f) { return rowHtml(f, s); }).join('');
    return '<details class="sj-konsp plf" data-plf="' + esc(s.id) + '"' + (open ? ' open' : '') + '><summary>' +
      '<span class="sj-k-ic">' + SP.icon('graduation-cap') + '</span>' +
      '<span class="meta"><b>' + esc(SP.t('plf.title')) + '</b><small>' + esc(SP.t('plf.sub', { n: list.length, d: x.taken ? SP.fmtDateTime(Date.parse(x.taken)) : '—' })) + '</small></span></summary>' +
      '<div class="plf-acts row">' +
      (dev ? '<button type="button" class="btn btn-sm btn-primary" id="plfPush"' + (nNew ? '' : ' disabled') + '>' + SP.icon('upload', 'ic-sm') + '<span>' + esc(nNew ? SP.t('plf.push', { n: nNew }) : SP.t('plf.pushedAll')) + '</span></button>' : '') +
      '<button type="button" class="btn btn-sm btn-ghost" id="plfMap">' + SP.icon('folder-input', 'ic-sm') + '<span>' + esc(SP.t('plf.mapBtn')) + '</span></button></div>' +
      '<div class="list">' + rows + '</div></details>';
  }
  function wire(s, root, render) {
    rerender = render || rerender;
    var q = function (sel) { return SP.$(sel, root); };
    var ld = q('#plfLoad'); if (ld) ld.onclick = function () { loadMenu(ld); };
    var mp = q('#plfMap'); if (mp) mp.onclick = function () { mapDialog(); };
    var pu = q('#plfPush'); if (pu) pu.onclick = function () { pushDialog(s); };
    var dt = q('details.plf'); if (dt) dt.addEventListener('toggle', function () { var o = SP.store.get('sp-plf-open2', {}) || {}; o[s.id] = dt.open; SP.store.set('sp-plf-open2', o); });
    wireRows(root);
  }
  function wireRows(root) {
    SP.$$('[data-plopen]', root).forEach(function (b) { b.onclick = function () { openFile(b.getAttribute('data-plopen'), false); }; });
    SP.$$('[data-pldl]', root).forEach(function (b) { b.onclick = function () { openFile(b.getAttribute('data-pldl'), true); }; });
    SP.$$('[data-pldel]', root).forEach(function (b) { b.onclick = function () { delFile(b.getAttribute('data-pldel')); }; });
  }
  /* удалить файл можно только самому; программа его больше не «вернёт» (deleted) */
  function delFile(k) {
    var x = idx(); if (!x) return;
    var at = -1; x.files.forEach(function (f, i) { if (keyOf(f) === k) at = i; }); if (at < 0) return;
    var f = x.files[at];
    x.files.splice(at, 1); x.deleted = x.deleted || {}; x.deleted[k] = Date.now(); saveIdx(x); refreshAll();
    SP.undo(SP.t('plf.deleted', { name: f.name }), function () {
      var y = idx(); if (!y) return; delete (y.deleted || {})[k]; y.files.splice(Math.min(at, y.files.length), 0, f); saveIdx(y); refreshAll();
    }, function () {
      var y = idx(); if (y && !y.files.some(function (g) { return g.sha256 === f.sha256; })) IDB.del(f.sha256).catch(function () { });
    });
  }
  function refreshAll() { rerender(); if (vroot && SP.views.current() === 'platonus') renderView(); }
  var VIEW = /\.(pdf|png|jpe?g|gif|webp|txt|mp4|webm)$/i;
  function openFile(k, dl) {
    var f = byKey(k); if (!f) return; var h = f.sha256;
    /* окно открываем сразу (по нажатию), иначе браузер посчитает его всплывающим */
    var w = !dl && VIEW.test(f.name) ? window.open('', '_blank') : null;
    IDB.get(h).then(function (b) {
      if (!b) throw new Error(SP.t('plf.noBlob'));
      if (w) { w.location.href = URL.createObjectURL(b); return; }
      SP.download(b, f.name);
    }).catch(function (e) { if (w) w.close(); SP.toast(e.message || SP.t('plf.noBlob'), 'danger'); });
  }

  /* ---------- откуда взять файлы ---------- */
  function loadMenu(btn) {
    SP.menu(btn, [
      { label: SP.t('plf.openView'), icon: 'graduation-cap', onClick: function () { SP.navigate('platonus'); } },
      { label: SP.t('plf.fromProgram'), icon: 'download', onClick: runProgram },
      { label: HAS_FS ? SP.t('plf.check') : SP.t('plf.pickFolder'), icon: 'folder-open', onClick: function () { checkFolder(true); } },
      '-',
      { label: SP.t('plf.howTo'), icon: 'circle-help', onClick: howTo }
    ]);
  }
  /* «Скачать новое из Platonus»: запускаем программу и ждём, пока она обновит папку */
  function runProgram() {
    var go = function () {
      location.href = 'studyplay-grades:files';
      SP.toast(SP.t(HAS_FS ? 'plf.programWatch' : 'plf.programStarted'), 'info', { ms: 12000 });
      watch();
    };
    if (!HAS_FS) return go();
    /* разрешение на чтение папки спрашиваем сейчас (нужно нажатие), чтобы потом прочитать её самим */
    META.get('dir').then(function (h) { return h && h.requestPermission ? h.requestPermission({ mode: 'read' }).catch(function () { }) : null; }).catch(function () { }).then(go, go);
  }
  var watchTimer = null;
  function watch() {
    var until = Date.now() + 25 * 60000;
    clearInterval(watchTimer);
    watchTimer = setInterval(function () {
      if (Date.now() > until) { clearInterval(watchTimer); return; }
      autoCheck().then(function (r) { if (r && r.changed) clearInterval(watchTimer); });
    }, 10000);
  }
  function howTo() {
    SP.modal({ title: SP.t('plf.howTitle'), body: SP.t('plf.howBody'), actions: [{ label: SP.t('plf.pickFolder'), icon: 'folder-open', kind: 'primary', onClick: function () { setTimeout(pickFolder, 50); } }] });
  }
  /* выбрать папку «Файлы курсов»: в Chrome/Edge запоминаем её, чтобы потом перечитывать самим */
  function pickFolder() {
    if (HAS_FS) {
      window.showDirectoryPicker({ id: 'plfiles', mode: 'read' }).then(function (h) {
        return META.put('dir', h).catch(function () { }).then(function () { return readHandle(h); });
      }).then(function (ents) { return importEntries(ents, {}); })
        .catch(function (e) { if (e && e.name === 'AbortError') return; SP.toast(SP.t('plf.importFail') + ' ' + (e.message || e), 'danger', { ms: 9000 }); });
      return;
    }
    var inp = SP.el('<input type="file" webkitdirectory directory multiple hidden>');
    document.body.appendChild(inp);
    inp.onchange = function () {
      var ents = Array.prototype.slice.call(inp.files).map(function (f) { return { f: f, p: nfc(f.webkitRelativePath || f.name) }; }); inp.remove();
      importEntries(ents, {}).catch(function (e) { SP.toast(SP.t('plf.importFail') + ' ' + (e.message || e), 'danger', { ms: 9000 }); });
    };
    inp.click();
  }
  /* все файлы запомненной папки: [{f: File, p: 'Предмет/имя'}] (папку .tmp пропускаем) */
  function readHandle(h) {
    var out = [];
    function walk(dir, pre) {
      var it = dir.values();
      function next() {
        return it.next().then(function (r) {
          if (r.done) return;
          var c = r.value;
          if (c.kind === 'directory') return (c.name === '.tmp' ? Promise.resolve() : walk(c, pre + c.name + '/')).then(next);
          return c.getFile().then(function (f) { out.push({ f: f, p: nfc(pre + c.name) }); }).then(next);
        });
      }
      return next();
    }
    return walk(h, '').then(function () { return out; });
  }
  /* «Проверить папку»: перечитать запомненную; нет её — выбрать */
  function checkFolder(gesture) {
    if (!HAS_FS) { pickFolder(); return Promise.resolve(); }
    return META.get('dir').catch(function () { return null; }).then(function (h) {
      if (!h) { pickFolder(); return; }
      return h.queryPermission({ mode: 'read' }).then(function (p) {
        if (p === 'granted') return p;
        return gesture ? h.requestPermission({ mode: 'read' }) : p;
      }).then(function (p) {
        if (p !== 'granted') { if (gesture) pickFolder(); return; }
        return readHandle(h).then(function (ents) { return importEntries(ents, { check: true }); });
      });
    }).catch(function (e) {
      if (e && e.name === 'NotFoundError') { META.del('dir').catch(function () { }); pickFolder(); return; }
      SP.toast(SP.t('plf.importFail') + ' ' + (e.message || e), 'danger', { ms: 9000 });
    });
  }
  /* тихая проверка (вернулись на сайт, программа работает): только если разрешение уже есть */
  var lastAuto = 0, autoBusy = false;
  function autoCheck() {
    if (!HAS_FS || autoBusy || busy) return Promise.resolve(null);
    autoBusy = true; lastAuto = Date.now();
    return META.get('dir').then(function (h) {
      if (!h) return null;
      return h.queryPermission({ mode: 'read' }).then(function (p) {
        if (p !== 'granted') return null;
        return readHandle(h).then(function (ents) { return importEntries(ents, { quiet: true }); });
      });
    }).catch(function () { return null; }).then(function (r) { autoBusy = false; return r; });
  }
  /* загрузить список программы: ничего не теряем, новое помечаем, убранное из Platonus оставляем */
  function importEntries(ents, opt) {
    opt = opt || {};
    var ixe = ents.filter(function (e) { return e.f.name === 'studyplay-files.json'; }).sort(function (a, b) { return a.p.length - b.p.length; })[0];
    if (!ixe) { if (!opt.quiet) SP.toast(SP.t('plf.noIndex'), 'danger', { ms: 9000 }); return Promise.resolve(null); }
    var root = ixe.p.slice(0, ixe.p.length - ixe.f.name.length);
    var byPath = {}; ents.forEach(function (e) { byPath[e.p] = e.f; });
    return ixe.f.text().then(function (t) {
      var j = JSON.parse(t.replace(/^﻿/, ''));
      if (j.format !== 'studyplay-files' || !Array.isArray(j.files)) throw new Error(SP.t('plf.badIndex'));
      var old = idx();
      if (old && j.taken && old.taken === j.taken) {
        if (!opt.quiet) SP.toast(SP.t(opt.check ? 'plf.nothingNew' : 'plf.same'), 'info', { ms: 6000 });
        return { changed: false };
      }
      var deleted = (old && old.deleted) || {}, oldBy = {}, had = {};
      if (old) old.files.forEach(function (f) { oldBy[keyOf(f)] = f; had[f.sha256] = 1; });
      var now = new Date().toISOString().slice(0, 19), list = [], seen = {}, miss = 0, added = [], goneNow = 0, n = 0;
      var todo = j.files.filter(function (e) { return e && e.sha256 && !deleted[e.subject + '|' + String(e.sha256).toLowerCase()]; });
      var need = todo.filter(function (e) { return !had[String(e.sha256).toLowerCase()]; }).length;
      var tst = need ? SP.toast(SP.t('plf.importing', { n: 0, all: need }), 'info', { ms: 600000 }) : null;
      var body = tst && SP.$('#toastRegion .toast:last-child .toast-body');
      return todo.reduce(function (p, e) {
        return p.then(function () {
          var sha = String(e.sha256).toLowerCase(), k = String(e.subject || '') + '|' + sha, o = oldBy[k], file = byPath[root + nfc(e.path)];
          if (seen[k]) return;
          if (!file && !(o && had[sha])) { miss++; return; }
          var rec = { subject: String(e.subject || ''), name: String(e.name || (file && file.name) || (o && o.name) || 'file'), size: file ? file.size : (o.size || 0), sha256: sha,
            sections: arr(e.sections), titles: arr(e.titles), first: e.first || (o && o.first) || j.taken || now, gone: e.gone || '' };
          if (o ? o.fresh : old) rec.fresh = true;
          if (rec.gone && !(o && o.gone)) goneNow++;
          if (!o && old) added.push(rec);
          var put = had[sha] || !file ? Promise.resolve() : IDB.put(sha, file).then(function () { had[sha] = 2; n++; if (body) body.textContent = SP.t('plf.importing', { n: n, all: need }); });
          return put.then(function () { seen[k] = 1; list.push(rec); });
        });
      }, Promise.resolve()).then(function () {
        if (tst) tst.close();
        /* чего нет в новом списке — оставляем (файл в браузере есть), помечаем «убран из Platonus» */
        if (old) old.files.forEach(function (f) {
          var k = keyOf(f); if (seen[k] || deleted[k]) return;
          var g = {}; Object.keys(f).forEach(function (q) { g[q] = f[q]; });
          if (!g.gone) { g.gone = j.taken || now; goneNow++; }
          list.push(g);
        });
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { });
        var x = { taken: j.taken || now, year: j.year || '', term: j.term || '', map: (old && old.map) || {}, pushed: (old && old.pushed) || {}, deleted: deleted, subjects: arr(j.subjects), files: list };
        saveIdx(x);
        notify(x, added, goneNow, miss, opt, !old);
        var subs = uniqSubjects(x);
        if (subs.some(function (pl) { return target(x, pl) === null; })) mapDialog();
        refreshAll();
        if (SP.emit) SP.emit('plfiles');
        return { changed: true, added: added.length, gone: goneNow };
      });
    });
  }
  /* уведомление: что нового скачала программа */
  function notify(x, added, goneNow, miss, opt, first) {
    if (first) { SP.toast(SP.t('plf.imported', { n: x.files.length }) + (miss ? ' ' + SP.t('plf.missing', { n: miss }) : ''), miss ? 'warning' : 'success', { ms: 7000 }); return; }
    if (!added.length && !goneNow) { if (!opt.quiet) SP.toast(SP.t('plf.nothingNew'), 'info', { ms: 6000 }); return; }
    var h = '';
    if (added.length) {
      h += '<b>' + esc(SP.t('plf.newCount', { n: added.length })) + '</b><ul class="plf-toast-list">' + added.slice(0, 5).map(function (f) { return '<li>' + esc(cleanPl(f.subject)) + ': ' + esc(f.name) + '</li>'; }).join('') +
        (added.length > 5 ? '<li>…</li>' : '') + '</ul>';
    }
    if (goneNow) h += '<div>' + esc(SP.t('plf.goneCount', { n: goneNow })) + '</div>';
    SP.toast(h + '<a class="btn btn-sm plf-toast-go" href="#/platonus">' + esc(SP.t('plf.openView')) + '</a>', added.length ? 'success' : 'info', { html: true, ms: 20000 });
  }
  function uniqSubjects(x) { var out = []; x.files.forEach(function (f) { if (out.indexOf(f.subject) < 0) out.push(f.subject); }); return out; }

  /* ---------- какой предмет в какую папку ---------- */
  function mapDialog() {
    var x = idx(); if (!x) return;
    var subs = uniqSubjects(x), sites = siteSubjects();
    var cnt = function (pl) { return x.files.filter(function (f) { return f.subject === pl; }).length; };
    var body = '<p class="small muted">' + esc(SP.t('plf.mapHint')) + '</p>' + subs.map(function (pl, i) {
      var cur = target(x, pl); if (cur === null) cur = guess(pl);
      var opts = sites.map(function (s) { return '<option value="s:' + esc(s.name) + '"' + (cur && lcName(cur) === lcName(s.name) ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') +
        '<option value="new"' + (cur === null || (cur && !sites.some(function (s) { return lcName(s.name) === lcName(cur); })) ? ' selected' : '') + '>' + esc(SP.t('plf.mapNew', { s: pl })) + '</option>' +
        '<option value="hide"' + (cur === '' ? ' selected' : '') + '>' + esc(SP.t('plf.mapHide')) + '</option>';
      return '<div class="field"><label class="label" for="plfM' + i + '">' + esc(pl) + ' <span class="muted small">· ' + esc(SP.t('plf.nFiles', { n: cnt(pl) })) + '</span></label><select class="input" id="plfM' + i + '">' + opts + '</select></div>';
    }).join('');
    SP.modal({ title: SP.t('plf.mapTitle'), body: body, actions: [
      { label: SP.t('common.cancel') },
      { label: SP.t('common.save'), kind: 'primary', icon: 'check', onClick: function (m) {
        var map = x.map || {}, made = 0;
        subs.forEach(function (pl, i) {
          var v = SP.$('#plfM' + i, m.el).value;
          if (v === 'hide') { map[pl] = ''; return; }
          if (v.indexOf('s:') === 0) { map[pl] = v.slice(2); return; }
          /* новая папка с названием из Platonus */
          if (!SP.hub.data().subjects.some(function (s) { return lcName(s.name) === lcName(pl); })) {
            var info = arr(x.subjects).filter(function (s) { return s && s.name === pl; })[0] || {};
            SP.hub.data().subjects.push({ id: SP.hub.uid(), name: pl, code: info.code || '', teacher: '', materials: [], tests: [], notes: '' }); made++;
          }
          map[pl] = pl;
        });
        x.map = map; saveIdx(x); if (made) SP.hub.save();
        refreshAll();
      } }
    ] });
  }

  /* ---------- «Залить группе» ---------- */
  function pushDialog(s) {
    var core = SP.devCore;
    if (!core || !core.hasKey()) { SP.toast(SP.t('plf.needKey'), 'warning', { ms: 9000 }); return; }
    if (busy) return;
    var dir = window.SP_GROUP_DIR || core.groupDir(), mpath = 'data/' + dir + '/manifest.json';
    var cands = filesFor(s).filter(function (f) { return !inGroup(s, f); });
    if (!cands.length) { SP.toast(SP.t('plf.pushedAll'), 'info'); return; }
    var body = '<p class="small muted">' + esc(SP.t('plf.pushHint', { g: dir, s: s.name })) + '</p><div class="plf-pick">' + cands.map(function (f, i) {
      var big = f.size > MAXB;
      return '<label class="row row-nowrap plf-pick-row"><input type="checkbox" data-plpick="' + i + '"' + (big ? ' disabled' : ' checked') + '>' + SP.fileIcon(f.name, '', false) +
        '<span class="meta grow"><b>' + esc(f.name) + '</b><small>' + esc([SP.formatSize(f.size), arr(f.sections).join(', '), big ? SP.t('plf.tooBig') : ''].filter(Boolean).join(' · ')) + '</small></span></label>';
    }).join('') + '</div><p class="small" id="plfTotal"></p>';
    var m = SP.modal({ title: SP.t('plf.pushTitle', { s: s.name }), body: body, size: 'lg', actions: [
      { label: SP.t('common.cancel') },
      { label: SP.t('plf.pushGo'), kind: 'primary', icon: 'upload', close: false, onClick: function (api, btn) {
        var pick = SP.$$('[data-plpick]', api.el).filter(function (c) { return c.checked; }).map(function (c) { return cands[+c.getAttribute('data-plpick')]; });
        if (!pick.length) return false;
        btn.disabled = true; push(s, pick, core, dir, mpath, btn).then(function () { api.close(); }, function () { btn.disabled = false; });
        return false;
      } }
    ] });
    var total = function () {
      var sum = 0, n = 0; SP.$$('[data-plpick]', m.el).forEach(function (c) { if (c.checked) { sum += cands[+c.getAttribute('data-plpick')].size; n++; } });
      SP.$('#plfTotal', m.el).textContent = SP.t('plf.total', { n: n, size: SP.formatSize(sum) }) + (sum > 100 * 1048576 ? ' ' + SP.t('plf.totalBig') : '');
    };
    SP.$$('[data-plpick]', m.el).forEach(function (c) { c.onchange = total; }); total();
  }
  function label(btn, text) { var sp = btn && btn.querySelector('span'); if (sp) sp.textContent = text; }
  function push(s, pick, core, dir, mpath, btn) {
    busy = true;
    var folder = 'data/' + dir + '/files/' + safe(s.name) + '/', blobs = [];
    return core.remoteFile(mpath).then(function (man) {
      man = man && Array.isArray(man.files) ? man : { files: [] };
      var used = {}; man.files.forEach(function (f) { if (f.path) used[f.path] = f; });
      /* имя занято другим файлом — «имя (2)» */
      var plan = pick.map(function (f) {
        var nm = safe(f.name), dot = nm.lastIndexOf('.'), b = dot > 0 ? nm.slice(0, dot) : nm, ext = dot > 0 ? nm.slice(dot) : '', k = 1, p = folder + nm;
        while (used[p] && used[p].sha256 !== f.sha256) { k++; nm = b + ' (' + k + ')' + ext; p = folder + nm; }
        used[p] = { sha256: f.sha256 };
        return { f: f, name: nm, path: p };
      });
      return plan.reduce(function (pr, x, i) {
        return pr.then(function () {
          label(btn, SP.t('plf.uploading', { n: i + 1, all: plan.length }));
          return IDB.get(x.f.sha256).then(function (b) {
            if (!b) throw new Error(SP.t('plf.noBlob') + ' ' + x.f.name);
            return SP.readAsDataURL(b);
          }).then(function (u) { return core.gh('POST', '/git/blobs', { content: u.slice(u.indexOf(',') + 1), encoding: 'base64' }); })
            .then(function (r) { blobs.push({ path: x.path, sha: r.sha }); });
        });
      }, Promise.resolve()).then(function () {
        label(btn, SP.t('plf.committing'));
        /* manifest берём свежий ещё раз — вдруг кто-то опубликовал, пока шла загрузка */
        return core.remoteFile(mpath).then(function (m2) {
          m2 = m2 && typeof m2 === 'object' ? m2 : {};
          var files = Array.isArray(m2.files) ? m2.files : [];
          plan.forEach(function (x) {
            var rec = { subject: s.name, kind: 'material', name: x.name, path: x.path, size: x.f.size, sections: arr(x.f.sections), sha256: x.f.sha256, from: 'platonus' };
            var at = -1; files.forEach(function (f, k) { if (f.path === x.path) at = k; });
            if (at >= 0) files[at] = rec; else files.push(rec);
          });
          var out = { version: core.nextVersion(m2.version) }; if (Array.isArray(m2.include) && m2.include.length) out.include = m2.include; out.files = files;
          Object.keys(m2).forEach(function (k) { if (!(k in out)) out[k] = m2[k]; });
          return core.commitFiles(blobs.concat([{ path: mpath, content: JSON.stringify(out, null, 2) + '\n' }]), SP.t('plf.commit', { g: dir, s: s.name, n: plan.length }), { noTag: true });
        });
      }).then(function () {
        var x = idx(); if (x) { x.pushed = x.pushed || {}; plan.forEach(function (p) { x.pushed[p.f.sha256 + '|' + lcName(s.name)] = Date.now(); }); saveIdx(x); }
        SP.toast(SP.t('plf.pushed', { n: plan.length }), 'success', { ms: 9000 });
        refreshAll();
      });
    }).catch(function (e) { SP.toast(SP.t('plf.pushFail') + ' ' + (e.message || e), 'danger', { ms: 10000 }); throw e; })
      .then(function (r) { busy = false; return r; }, function (e) { busy = false; throw e; });
  }

  /* ---------- раздел «Файлы Platonus» (#/platonus) ---------- */
  var vroot = null, vfilter = 'all';
  var vopen = function () { return SP.store.get('sp-plfv-open', {}) || {}; };
  function renderView() {
    if (!vroot) return;
    var x = idx(), dev = !!(SP.devCore && SP.devCore.hasKey());
    var size = 0; if (x) x.files.forEach(function (f) { size += f.size || 0; });
    var nf = freshCount(), ng = x ? x.files.filter(function (f) { return f.gone; }).length : 0;
    var html = SP.pageHead({ title: SP.t('plf.viewTitle'), sub: esc(x ? SP.t('plf.viewSub', { n: x.files.length, size: SP.formatSize(size), d: SP.fmtDateTime(Date.parse(x.taken)) }) : SP.t('plf.viewSubEmpty')) });
    html += '<div class="row plf-top"><button type="button" class="btn btn-primary" id="plvRun">' + SP.icon('download') + '<span>' + esc(SP.t('plf.runBtn')) + '</span></button>' +
      '<button type="button" class="btn" id="plvCheck">' + SP.icon('refresh-cw') + '<span>' + esc(SP.t(HAS_FS ? 'plf.check' : 'plf.pickFolder')) + '</span></button>' +
      (HAS_FS ? '<button type="button" class="btn btn-ghost" id="plvPick">' + SP.icon('folder-open') + '<span>' + esc(SP.t('plf.otherFolder')) + '</span></button>' : '') +
      (x ? '<button type="button" class="btn btn-ghost" id="plvMap">' + SP.icon('folder-input') + '<span>' + esc(SP.t('plf.mapBtn')) + '</span></button>' : '') +
      '<button type="button" class="btn btn-ghost btn-icon" id="plvHow" aria-label="' + esc(SP.t('plf.howTo')) + '" data-tip="' + esc(SP.t('plf.howTo')) + '">' + SP.icon('circle-help') + '</button></div>';
    if (!x || !x.files.length) {
      html += '<section class="card"><div class="empty">' + SP.icon('graduation-cap', 'ic-xl') + '<h3>' + esc(SP.t('plf.emptyTitle')) + '</h3><div class="small plf-how">' + SP.t('plf.howBody') + '</div></div></section>';
      vroot.innerHTML = '<div class="page">' + html + '</div>'; wireView(); return;
    }
    if (nf) html += '<section class="card plf-fresh">' + SP.icon('sparkles') + '<span class="grow"><b>' + esc(SP.t('plf.newCount', { n: nf })) + '</b> <span class="muted small">' + esc(SP.t('plf.freshHint')) + '</span></span>' +
      '<button type="button" class="btn btn-sm" id="plvSeen">' + SP.icon('check', 'ic-sm') + '<span>' + esc(SP.t('plf.seen')) + '</span></button></section>';
    if (vfilter === 'new' && !nf) vfilter = 'all';
    if (vfilter === 'gone' && !ng) vfilter = 'all';
    var chip = function (id, label) { return '<button type="button" class="btn btn-sm' + (vfilter === id ? ' btn-soft' : ' btn-ghost') + '" data-plvf="' + id + '" aria-pressed="' + (vfilter === id) + '">' + esc(label) + '</button>'; };
    if (nf || ng) html += '<div class="row plf-chips">' + chip('all', SP.t('plf.fAll')) + (nf ? chip('new', SP.t('plf.fNew', { n: nf })) : '') + (ng ? chip('gone', SP.t('plf.fGone', { n: ng })) : '') + '</div>';
    uniqSubjects(x).forEach(function (pl) {
      var all = x.files.filter(function (f) { return f.subject === pl; });
      var list = all.filter(function (f) { return vfilter === 'all' || (vfilter === 'new' ? f.fresh : f.gone); });
      if (!list.length) return;
      var s = siteSubjectFor(x, pl), t = target(x, pl);
      var nNew = s ? all.filter(function (f) { return !inGroup(s, f); }).length : 0;
      var where = t === '' ? SP.t('plf.whereHidden') : s ? SP.t('plf.whereFolder', { s: SP.hub.cleanName(s.name) }) : SP.t('plf.whereNone');
      /* предмет свёрнут, пока его не раскроют (помним, что раскрыто); в фильтрах «Новые»/«Убраны» — раскрыт */
      var nFresh = all.filter(function (f) { return f.fresh; }).length;
      var isOpen = vfilter !== 'all' || !!vopen()[pl];
      html += '<details class="card plf-subj" data-plvo="' + esc(pl) + '"' + (isOpen ? ' open' : '') + '><summary class="plf-subj-head">' + SP.icon('chevron-right', 'plf-chev') +
        '<span class="grow"><b class="plf-subj-title">' + esc(cleanPl(pl)) + '</b><small class="card-sub">' + esc(SP.t('plf.nFiles', { n: all.length }) + ' · ' + where) + '</small></span>' +
        (nFresh ? '<span class="badge plf-new">' + esc(SP.t('plf.newShort', { n: nFresh })) + '</span>' : '') + '</summary><div class="row plf-subj-acts">' +
        (s ? '<a class="btn btn-sm btn-ghost" href="#/subjects/' + encodeURIComponent(s.id) + '">' + SP.icon('folder', 'ic-sm') + '<span>' + esc(SP.t('plf.toFolder')) + '</span></a>' : '') +
        (dev && s ? '<button type="button" class="btn btn-sm btn-primary" data-plvpush="' + esc(s.id) + '"' + (nNew ? '' : ' disabled') + '>' + SP.icon('upload', 'ic-sm') + '<span>' + esc(nNew ? SP.t('plf.push', { n: nNew }) : SP.t('plf.pushedAll')) + '</span></button>' : '') +
        '</div><div class="list">' + list.map(function (f) { return rowHtml(f, s); }).join('') + '</div></details>';
    });
    vroot.innerHTML = '<div class="page">' + html + '</div>';
    wireView();
  }
  function wireView() {
    var q = function (sel) { return SP.$(sel, vroot); }, b;
    if ((b = q('#plvRun'))) b.onclick = runProgram;
    if ((b = q('#plvCheck'))) b.onclick = function () { checkFolder(true); };
    if ((b = q('#plvPick'))) b.onclick = pickFolder;
    if ((b = q('#plvMap'))) b.onclick = function () { mapDialog(); };
    if ((b = q('#plvHow'))) b.onclick = howTo;
    if ((b = q('#plvSeen'))) b.onclick = function () { var x = idx(); if (!x) return; x.files.forEach(function (f) { delete f.fresh; }); saveIdx(x); refreshAll(); if (SP.emit) SP.emit('plfiles'); };
    SP.$$('details[data-plvo]', vroot).forEach(function (d) {
      d.addEventListener('toggle', function () { if (vfilter !== 'all') return; var o = vopen(), k = d.getAttribute('data-plvo'); if (d.open) o[k] = true; else delete o[k]; SP.store.set('sp-plfv-open', o); });
    });
    SP.$$('[data-plvf]', vroot).forEach(function (c) { c.onclick = function () { vfilter = c.getAttribute('data-plvf'); renderView(); }; });
    SP.$$('[data-plvpush]', vroot).forEach(function (c) { c.onclick = function () { var s = SP.hub.getSubject(c.getAttribute('data-plvpush')); if (s) pushDialog(s); }; });
    wireRows(vroot);
  }
  SP.views.register('platonus', { titleKey: 'plf.viewTitle', mount: function (el) { vroot = el; renderView(); }, show: renderView, refresh: renderView });

  /* вернулись на сайт (например, из окна программы) — тихо смотрим, не скачала ли она новое */
  window.addEventListener('focus', function () { if (Date.now() - lastAuto > 20000) autoCheck(); });
  setTimeout(function () { autoCheck(); }, 5000);

  SP.plFiles = { importFiles: importEntries, actsHtml: actsHtml, folderHtml: folderHtml, wire: wire, count: function (s) { return filesFor(s).length; }, mapDialog: mapDialog, pickFolder: pickFolder,
    total: function () { var x = idx(); return x ? x.files.length : 0; }, fresh: freshCount, open: function () { SP.navigate('platonus'); } };
})();
