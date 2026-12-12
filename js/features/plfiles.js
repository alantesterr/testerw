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
   ===================================================================== */
(function () {
  'use strict';
  var esc = SP.esc, IDB = SP.idb('studyplay-plfiles'), KEY = 'sp-plfiles-v1';
  var MAXB = 95 * 1048576;   /* GitHub не принимает файлы больше 100 МБ */
  var rerender = function () { };
  var busy = false;

  function idx() { var x = SP.store.get(SP.gkey(KEY), null); return x && Array.isArray(x.files) ? x : null; }
  function saveIdx(x) { SP.store.set(SP.gkey(KEY), x); }
  var arr = function (v) { return v == null ? [] : [].concat(v); };
  var nfc = function (s) { return String(s || '').normalize ? String(s || '').normalize('NFC') : String(s || ''); };
  var safe = function (n) { return String(n || '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'file'; };
  var lcName = function (n) { return SP.lc(String(n || '').replace(/\(_[^)]*\)\s*$/, '')); };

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
  function folderHtml(s) {
    var list = filesFor(s); if (!list.length) return '';
    var x = idx(), dev = !!(SP.devCore && SP.devCore.hasKey());
    var nNew = list.filter(function (f) { return !inGroup(s, f); }).length;
    var open = (SP.store.get('sp-plf-open', {}) || {})[s.id] !== false;
    var rows = list.map(function (f) {
      var meta = [f.size ? SP.formatSize(f.size) : '', arr(f.sections).join(', ')].filter(Boolean).join(' · ');
      return '<div class="list-row">' +
        '<button type="button" class="list-row-main" data-plopen="' + esc(f.sha256) + '">' + SP.fileIcon(f.name, '', false) +
        '<span class="meta"><b>' + esc(f.name) + '</b><small>' + esc(meta) + '</small></span></button>' +
        (inGroup(s, f) ? '<span class="badge" data-tip="' + esc(SP.t('plf.inGroupTip')) + '">' + SP.icon('users') + esc(SP.t('plf.inGroup')) + '</span>' : '') +
        '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-pldl="' + esc(f.sha256) + '" aria-label="' + esc(SP.t('common.download')) + '" data-tip="' + esc(SP.t('common.download')) + '">' + SP.icon('download') + '</button></div>';
    }).join('');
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
    var dt = q('details.plf'); if (dt) dt.addEventListener('toggle', function () { var o = SP.store.get('sp-plf-open', {}) || {}; o[s.id] = dt.open; SP.store.set('sp-plf-open', o); });
    SP.$$('[data-plopen]', root).forEach(function (b) { b.onclick = function () { openFile(s, b.getAttribute('data-plopen'), false); }; });
    SP.$$('[data-pldl]', root).forEach(function (b) { b.onclick = function () { openFile(s, b.getAttribute('data-pldl'), true); }; });
  }
  function byHash(s, h) { return filesFor(s).filter(function (f) { return f.sha256 === h; })[0]; }
  var VIEW = /\.(pdf|png|jpe?g|gif|webp|txt|mp4|webm)$/i;
  function openFile(s, h, dl) {
    var f = byHash(s, h); if (!f) return;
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
      { label: SP.t('plf.fromProgram'), icon: 'download', onClick: function () { location.href = 'studyplay-grades:files'; SP.toast(SP.t('plf.programStarted'), 'info', { ms: 9000 }); } },
      { label: SP.t('plf.pickFolder'), icon: 'folder-open', onClick: pickFolder },
      '-',
      { label: SP.t('plf.howTo'), icon: 'circle-help', onClick: howTo }
    ]);
  }
  function howTo() {
    SP.modal({ title: SP.t('plf.howTitle'), body: SP.t('plf.howBody'), actions: [{ label: SP.t('plf.pickFolder'), icon: 'folder-open', kind: 'primary', onClick: function () { setTimeout(pickFolder, 50); } }] });
  }
  function pickFolder() {
    var inp = SP.el('<input type="file" webkitdirectory directory multiple hidden>');
    document.body.appendChild(inp);
    inp.onchange = function () { var files = Array.prototype.slice.call(inp.files); inp.remove(); importFolder(files); };
    inp.click();
  }
  function importFolder(files) {
    var ixf = files.filter(function (f) { return f.name === 'studyplay-files.json'; })[0];
    if (!ixf) { SP.toast(SP.t('plf.noIndex'), 'danger', { ms: 9000 }); return; }
    var root = nfc((ixf.webkitRelativePath || ixf.name).slice(0, -ixf.name.length));
    var byPath = {}; files.forEach(function (f) { byPath[nfc(f.webkitRelativePath || f.name)] = f; });
    ixf.text().then(function (t) {
      var j = JSON.parse(t.replace(/^﻿/, ''));
      if (j.format !== 'studyplay-files' || !Array.isArray(j.files)) throw new Error(SP.t('plf.badIndex'));
      var old = idx(), had = {}, list = [], miss = 0, n = 0;
      if (old) old.files.forEach(function (f) { had[f.sha256] = 1; });
      var tst = SP.toast(SP.t('plf.importing', { n: 0, all: j.files.length }), 'info', { ms: 600000 });
      var body = SP.$('#toastRegion .toast:last-child .toast-body');
      return j.files.reduce(function (p, e) {
        return p.then(function () {
          var file = byPath[root + nfc(e.path)];
          if (!file || !e.sha256) { miss++; return; }
          var rec = { subject: String(e.subject || ''), name: String(e.name || file.name), size: file.size, sha256: String(e.sha256).toLowerCase(), sections: arr(e.sections), titles: arr(e.titles) };
          return (had[rec.sha256] ? Promise.resolve() : IDB.put(rec.sha256, file)).then(function () { list.push(rec); had[rec.sha256] = 2; n++; if (body) body.textContent = SP.t('plf.importing', { n: n, all: j.files.length }); });
        });
      }, Promise.resolve()).then(function () {
        tst.close();
        /* файлы, которых больше нет в учебной аудитории, стираем из браузера */
        var keep = {}; list.forEach(function (f) { keep[f.sha256] = 1; });
        if (old) old.files.forEach(function (f) { if (!keep[f.sha256]) IDB.del(f.sha256).catch(function () { }); });
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { });
        var x = { taken: j.taken || new Date().toISOString(), year: j.year || '', term: j.term || '', map: (old && old.map) || {}, pushed: (old && old.pushed) || {}, subjects: arr(j.subjects), files: list };
        saveIdx(x);
        SP.toast(SP.t('plf.imported', { n: list.length }) + (miss ? ' ' + SP.t('plf.missing', { n: miss }) : ''), miss ? 'warning' : 'success', { ms: 7000 });
        var subs = uniqSubjects(x);
        if (subs.some(function (pl) { return target(x, pl) === null; })) mapDialog(); else rerender();
      });
    }).catch(function (e) { SP.toast(SP.t('plf.importFail') + ' ' + (e.message || e), 'danger', { ms: 9000 }); });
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
        rerender();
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
        rerender();
      });
    }).catch(function (e) { SP.toast(SP.t('plf.pushFail') + ' ' + (e.message || e), 'danger', { ms: 10000 }); throw e; })
      .then(function (r) { busy = false; return r; }, function (e) { busy = false; throw e; });
  }

  SP.plFiles = { importFiles: importFolder, actsHtml: actsHtml, folderHtml: folderHtml, wire: wire, count: function (s) { return filesFor(s).length; }, mapDialog: mapDialog, pickFolder: pickFolder };
})();
