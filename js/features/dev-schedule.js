/* =====================================================================
   РАЗДЕЛ «РАЗРАБОТЧИК», вкладка «Расписание»: расписание каждой группы для всех.
   Редактор наглядный: неделя выглядит как у студента (вид «Компьютер» — как
   Timetable, вид «Телефон» — как Shokan). «＋» в пустой клетке — новая пара,
   нажал на пару — окно «изменить / удалить», пару можно перетащить на другое
   время или день (js/core/drag.js). Под сеткой — время пар и предметы.
   Правится файл data/<группа>/schedule.json:
     timeSlots — время пар, subjects — предметы и преподаватели,
     schedule  — пары: день (0 = пн … 5 = сб), пара, предмет, тип, кабинет.
   Можно начать с сохранённой страницы Timetable (.html) или чужого
   schedule.json, или скопировать расписание другой группы.
   Черновик каждой группы хранится в браузере (sp-dev-sched:<папка>), пока не опубликован.
   ===================================================================== */
(function () {
  'use strict';
  var SP = window.SP, esc = SP.esc;
  var DRAFT = 'sp-dev-sched', DAYS = ['day.mon', 'day.tue', 'day.wed', 'day.thu', 'day.fri', 'day.sat'];
  /* «Практика, семинар» — у студентов в Timetable «СПЗ», в Shokan «Практики, семинары» */
  var KINDS = ['Лекция', 'Практика', 'Лабораторная', 'Семинар', 'Практика, семинар', 'СРСП'];
  var DEF_SLOTS = [['08:30', '09:20'], ['09:30', '10:20'], ['10:30', '11:20'], ['11:30', '12:20'], ['12:30', '13:20'], ['13:40', '14:30']];
  var dir = '', S = null, orig = '', loading = false, err = '', box = null, core = null, lastSubj = '', lastKind = KINDS[0];
  var view = SP.store.get(DRAFT + '-view', '') || (window.innerWidth < 768 ? 'phone' : 'pc');
  var uid = function (p) { return p + Math.random().toString(36).slice(2, 8); };
  var hm = function (t) { return String(t || '').slice(0, 5); };
  var ISO = /^\d{4}-\d{2}-\d{2}$/, EV = { rk1: 'РК 1', rk2: 'РК 2', session: 'Сессия' };
  var p2 = SP.pad2, isoD = function (d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  var monD = function (d) { var x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  var dmS = function (s) { return s.slice(8, 10) + '.' + s.slice(5, 7); };
  var wk = '';   /* '' — правим образец (каждая неделя); 'YYYY-MM-DD' — только эту неделю (S.tpl — образец) */

  function empty() { return { version: '', timeSlots: DEF_SLOTS.map(function (x, i) { return { id: 'p' + (i + 1), start: x[0], end: x[1] }; }), subjects: [], schedule: [] }; }
  function norm(x) {
    x = x || {};
    var s = { version: String(x.version || ''), timeSlots: [], subjects: [], schedule: [], period: SP.period ? SP.period.clean(x.period) : null };
    s.timeSlots = (Array.isArray(x.timeSlots) && x.timeSlots.length ? x.timeSlots : empty().timeSlots).map(function (t) { return { id: String(t.id || uid('p')), start: hm(t.start), end: hm(t.end) }; });
    s.subjects = (Array.isArray(x.subjects) ? x.subjects : []).filter(function (j) { return j && j.name; }).map(function (j) { return { id: String(j.id || uid('s')), code: j.code || '', name: String(j.name), teacher: j.teacher || '' }; });
    var les = function (arr) {
      return (Array.isArray(arr) ? arr : []).filter(function (l) { return l && l.day >= 0 && l.day <= 5; }).map(function (l) {
        return { id: String(l.id || uid('lesson-')), day: +l.day, slotId: String(l.slotId || ''), subjectId: String(l.subjectId || ''), kind: l.kind || '', room: l.room || '', building: l.building || '' };
      });
    };
    s.schedule = les(x.schedule);
    /* правки отдельных недель: { 'YYYY-MM-DD' (понедельник): [пары] } — вместо образца на эту неделю */
    s.weeks = {}; if (x.weeks && typeof x.weeks === 'object') Object.keys(x.weeks).forEach(function (k) { if (ISO.test(k)) s.weeks[k] = les(x.weeks[k]); });
    /* РК 1, РК 2, сессия — даты для всех */
    s.events = (Array.isArray(x.events) ? x.events : []).filter(function (e) { return e && EV[e.key] && ISO.test(e.from || ''); }).map(function (e) { return { key: e.key, kind: e.key === 'session' ? 'session' : 'rk', name: EV[e.key], from: e.from, to: ISO.test(e.to || '') && e.to >= e.from ? e.to : e.from }; });
    /* экзамены и консультации: дата, время, предмет, тип, кабинет */
    s.exams = (Array.isArray(x.exams) ? x.exams : []).filter(function (e) { return e && ISO.test(e.date || ''); }).map(function (e) { return { id: String(e.id || uid('ex')), date: e.date, start: hm(e.start) || '09:00', subjectId: String(e.subjectId || ''), kind: e.kind === 'cons' ? 'cons' : 'exam', room: e.room || '' }; });
    /* праздники — выходной на один день: пар в этот день у студентов нет */
    s.holidays = (Array.isArray(x.holidays) ? x.holidays : []).filter(function (e) { return e && ISO.test(e.date || ''); }).map(function (e) { return { date: e.date, name: String(e.name || '') }; });
    return s;
  }
  /* правка недели: S.schedule — пары этой недели, образец лежит в S.tpl */
  function sync() { if (wk && S && S.tpl) S.weeks[wk] = S.schedule; }
  var lkey = function (a) { return JSON.stringify(a.map(function (l) { return [l.day, l.slotId, l.subjectId, l.kind, l.room, l.building]; }).sort()); };
  function canon() {
    sync(); var tpl = wk && S.tpl ? S.tpl : S.schedule, c = Object.assign({}, S, { schedule: tpl, weeks: {} }), kt = lkey(tpl); delete c.tpl;
    Object.keys(S.weeks || {}).sort().forEach(function (k) { if (lkey(S.weeks[k]) !== kt) c.weeks[k] = S.weeks[k]; });
    return c;
  }
  function setWeek(iso) {
    sync(); if (wk && S.tpl) { S.schedule = S.tpl; delete S.tpl; } wk = '';
    if (iso) { if (!S.weeks[iso]) S.weeks[iso] = JSON.parse(JSON.stringify(S.schedule)); S.tpl = S.schedule; S.schedule = S.weeks[iso]; wk = iso; }
    paint();
  }
  /* список недель: по учебному периоду (и 4 недели после — сессия) или 24 недели от сегодня */
  function weekList() {
    var out = [], p = S.period && SP.period.clean(S.period);
    if (p) {
      var w = monD(new Date(p.start + 'T12:00:00')), after = 0;
      for (var k = 0; k < 80 && after < 4; k++) { var i = SP.period.week(p, w); if (i.off === 'after') after++; out.push({ iso: isoD(w), n: i.n || 0, off: i.off || '' }); w.setDate(w.getDate() + 7); }
    } else { var m = monD(new Date()); m.setDate(m.getDate() - 14); for (var j = 0; j < 24; j++) { out.push({ iso: isoD(m), n: 0, off: '' }); m.setDate(m.getDate() + 7); } }
    return out;
  }
  function wLabel(x) {
    var e = new Date(x.iso + 'T12:00:00'); e.setDate(e.getDate() + 5);
    return (x.n ? SP.t('dev.s.wkN', { n: x.n }) : x.off === 'break' ? SP.t('dev.s.wkBreak') : x.off === 'after' ? SP.t('dev.s.wkAfter') : SP.t('dev.s.wkWeek')) + ' · ' + dmS(x.iso) + '–' + dmS(isoD(e));
  }
  function text() { return JSON.stringify(canon()); }
  /* черновик у каждой группы свой: sp-dev-sched:<папка> */
  function dkey(d) { return DRAFT + ':' + (d || dir); }
  function saveDraft() { SP.store.set(dkey(), { dir: dir, data: canon(), orig: orig }); SP.store.set(DRAFT + '-dir', dir); }
  function isDirty() { return !!S && text() !== orig; }

  function load(d, force) {
    dir = d; err = ''; S = null; wk = ''; loading = true; paint();
    var dr = SP.store.get(dkey(d), null);
    if (!force && dr && dr.dir === d && dr.data) { S = norm(dr.data); orig = dr.orig || ''; loading = false; paint(); return; }
    core.remoteFile('data/' + d + '/schedule.json').then(function (j) {
      if (j === undefined) err = SP.t('dev.loadErr');
      S = norm(j || empty()); orig = j ? text() : ''; SP.store.del(dkey());
    }).catch(function (e) { err = e.message; S = norm(empty()); orig = ''; }).then(function () { loading = false; paint(); });
  }
  function select(d) { if (d && d !== dir) { if (isDirty()) saveDraft(); dir = d; S = null; } }

  /* итоговый schedule.json: имя, преподаватель и код пары берутся из предмета */
  function outJson() {
    var sj = {}, C = canon(); S.subjects.forEach(function (j) { sj[j.id] = j; });
    var fmt = function (list, pre) {
      return list.filter(function (l) { return sj[l.subjectId]; }).sort(function (a, b) { return a.day - b.day || slotIdx(a.slotId) - slotIdx(b.slotId); }).map(function (l, i) {
        var j = sj[l.subjectId];
        return { id: pre + (i + 1), day: l.day, slotId: l.slotId, subjectId: l.subjectId, code: j.code || '', name: j.name, kind: l.kind, room: l.room, building: l.building, teacher: j.teacher || '' };
      });
    };
    var weeks = {}; Object.keys(C.weeks).forEach(function (k) { weeks[k] = fmt(C.weeks[k], 'w' + k.replace(/-/g, '') + '-'); });
    var o = {
      version: core.nextVersion(S.version), updatedAt: new Date().toISOString(), period: S.period || undefined, timeSlots: S.timeSlots, subjects: S.subjects,
      schedule: fmt(C.schedule, 'lesson-'),
      weeks: Object.keys(weeks).length ? weeks : undefined,
      events: S.events.length ? S.events : undefined,
      holidays: S.holidays.length ? S.holidays : undefined,
      exams: S.exams.length ? S.exams.filter(function (e) { return sj[e.subjectId]; }).sort(function (a, b) { return (a.date + a.start).localeCompare(b.date + b.start); }).map(function (e) {
        var j = sj[e.subjectId]; return { id: e.id, date: e.date, start: e.start, subjectId: e.subjectId, name: j.name, teacher: j.teacher || '', kind: e.kind, room: e.room };
      }) : undefined
    };
    return o;
  }
  function slotIdx(id) { for (var i = 0; i < S.timeSlots.length; i++) if (S.timeSlots[i].id === id) return i; return 99; }
  function subj(id) { return S.subjects.filter(function (j) { return j.id === id; })[0]; }
  function at(d, slotId) { return S.schedule.filter(function (l) { return l.day === d && l.slotId === slotId; }); }
  /* как пару покажет Расписание: название, тип (Л, П…), цвет, кабинет */
  function look(l) {
    var j = subj(l.subjectId) || {};
    var x = SP.schedule && SP.schedule.look ? SP.schedule.look({ name: j.name || '?', kind: l.kind, room: l.room, building: l.building, teacher: j.teacher || ' ', subjectId: '' }) : { name: j.name || '?', ab: '', cls: 'k-oth', kind: l.kind, room: l.room, building: l.building, teacher: j.teacher };
    x.teacher = j.teacher || ''; return x;
  }

  /* карточка «Сохранить для всех» — перерисовывается отдельно, чтобы не сбивать ввод в полях */
  function saveCard(has) {
    var h = '';
    var dirty = isDirty();
    h += '<section class="card dev-changes' + (dirty ? ' has' : '') + '"><div class="card-head"><div><h2 class="card-title">' + SP.icon('upload') + esc(SP.t('dev.s.save')) + '</h2><div class="card-sub">' +
      esc(dirty ? SP.t('dev.s.dirty', { n: S.schedule.length }) : SP.t('dev.noChanges')) + '</div></div>' +
      (dirty ? '<button type="button" class="btn btn-ghost btn-sm" id="dsReset">' + SP.icon('rotate-ccw', 'ic-sm') + '<span>' + esc(SP.t('dev.reset')) + '</span></button>' : '') + '</div>' +
      '<div class="dev-ways"><div class="dev-way"><b>' + esc(SP.t('dev.wayB')) + '</b><small>' + esc(SP.t(has ? 'dev.s.pubText' : 'dev.wayBNoKey')) + '</small><button type="button" class="btn btn-primary" id="dsPub"' + (dirty && has ? '' : ' disabled') + '>' + SP.icon('upload') + '<span>' + esc(SP.t('dev.publish')) + '</span></button></div></div></section>';
    return h;
  }

  /* ---------- Сетка недели: как у студента ---------- */
  function addBtn(d, t) { return '<button type="button" class="ds-add" data-addat="' + d + ':' + esc(t.id) + '" aria-label="' + esc(SP.t('dev.s.addAt', { d: SP.t(DAYS[d]), t: t.start })) + '">' + SP.icon('plus') + '</button>'; }
  /* вид «Компьютер» — как Timetable */
  function gridPc() {
    var h = '<div class="tt-wrap ds-tt"><div class="tt-scroll"><table class="tt-table"><tbody><tr><td class="tt-corner"></td>';
    DAYS.forEach(function (dk, d) { h += '<td class="tt-head ds-dayh"><b>' + esc(SP.t(dk)) + '</b>' + dayBtn(d) + '</td>'; });
    h += '</tr>';
    S.timeSlots.forEach(function (t) {
      h += '<tr><td class="tt-time">' + esc(t.start) + '<br>' + esc(t.end) + '</td>';
      DAYS.forEach(function (dk, d) {
        var ls = at(d, t.id);
        h += '<td class="tt-cell ds-cell' + (ls.length > 1 ? ' ds-clash' : '') + '" data-day="' + d + '" data-slot="' + esc(t.id) + '"><div class="tt-box">' + ls.map(function (l) {
          var x = look(l);
          return '<button type="button" class="tt-l ds-les ' + x.cls + '" data-li="' + S.schedule.indexOf(l) + '"><b>' + esc(x.name) + '</b>' + (x.ab ? ' <span class="tt-ab">' + esc(x.ab) + '</span>' : '') +
            (x.room || x.building ? '<span class="tt-line">' + esc(x.room) + (x.building ? ' (' + esc(x.building) + ')' : '') + '</span>' : '') +
            '<span class="tt-line' + (x.teacher ? '' : ' ds-warn') + '">' + esc(x.teacher || SP.t('dev.s.noTeacherShort')) + '</span></button>';
        }).join('') + addBtn(d, t) + '</div></td>';
      });
      h += '</tr>';
    });
    return h + '</tbody></table></div></div>';
  }
  /* вид «Телефон» — как Shokan «Неделя» */
  function gridPhone() {
    var letters = SP.t('shk.letters').split(',');
    var h = '<div class="ds-phone"><div class="shk"><div class="shk-week"><table class="shk-grid" style="--cols:6"><thead><tr><th class="shk-tcol"></th>' +
      DAYS.map(function (dk, d) { return '<th class="ds-dayh"><span class="shk-dl">' + esc(letters[d]) + '</span>' + dayBtn(d) + '</th>'; }).join('') + '</tr></thead><tbody>';
    S.timeSlots.forEach(function (t) {
      h += '<tr><th class="shk-tcol" scope="row"><span class="shk-t1">' + esc(t.start) + '</span><span class="shk-t2">' + esc(t.end) + '</span></th>';
      DAYS.forEach(function (dk, d) {
        var ls = at(d, t.id);
        if (!ls.length) { h += '<td class="shk-empty ds-cell" data-day="' + d + '" data-slot="' + esc(t.id) + '">' + addBtn(d, t) + '</td>'; return; }
        var x = look(ls[0]);
        h += '<td class="shk-fill ds-cell' + (ls.length > 1 ? ' ds-clash' : '') + '" data-day="' + d + '" data-slot="' + esc(t.id) + '"><button type="button" class="shk-wl ds-les ' + x.cls + '" data-li="' + S.schedule.indexOf(ls[0]) + '"' + (ls.length > 1 ? ' data-many="1"' : '') + '><span class="shk-wn">' + esc(x.name) + '</span><span class="shk-wk">' + esc(x.kind || x.ab) + (ls.length > 1 ? ' +' + (ls.length - 1) : '') + '</span></button></td>';
      });
      h += '</tr>';
    });
    return h + '</tbody></table></div></div></div>';
  }
  function dayBtn(d) { return '<button type="button" class="btn btn-ghost btn-icon btn-sm ds-daym" data-daym="' + d + '" aria-label="' + esc(SP.t('dev.s.dayMenu', { d: SP.t(DAYS[d]) })) + '" data-tip="' + esc(SP.t('dev.s.dayMenu', { d: SP.t(DAYS[d]) })) + '">' + SP.icon('ellipsis') + '</button>'; }

  /* подсказки: две пары в одно время, предметы без преподавателя */
  function warnings() {
    var out = [], seen = {};
    S.schedule.forEach(function (l) {
      var k = l.day + ':' + l.slotId; if (seen[k]) return;
      if (at(l.day, l.slotId).length > 1) { seen[k] = 1; var t = S.timeSlots[slotIdx(l.slotId)]; out.push(SP.t(DAYS[l.day]) + ' ' + (t ? t.start : '')); }
    });
    var h = '';
    if (out.length) h += '<div class="alert alert-warning">' + SP.icon('triangle-alert') + '<div class="alert-body">' + esc(SP.t('dev.s.clash', { list: out.join(', ') })) + '</div></div>';
    var noT = S.subjects.filter(function (j) { return !j.teacher; }).length;
    if (noT) h += '<div class="alert alert-info">' + SP.icon('info') + '<div class="alert-body">' + esc(SP.t('dev.s.noTeacher', { n: noT })) + '</div></div>';
    return h;
  }

  /* ---------- Отрисовка ---------- */
  function opt(v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; }
  function paint() {
    if (!box || !box.isConnected) return;
    var groups = core.groups(), has = core.hasKey(), g = groups.filter(function (x) { return x.folder === dir; })[0];
    var h = '<div class="row dev-bar"><label class="row row-nowrap"><span class="small muted">' + esc(SP.t('dev.group')) + '</span><select class="input" id="dsGroup">' + groups.map(function (x) { return opt(x.folder, x.name, dir); }).join('') + '</select></label>' +
      /* расписание, которое принесла программа «Мои оценки» (Platonus → Timetable) на этом устройстве */
      '<button type="button" class="btn btn-primary" id="dsTt">' + SP.icon('refresh-cw') + '<span>' + esc(SP.t('dev.s.fromTt')) + '</span></button>' +
      '<button type="button" class="btn" id="dsFile">' + SP.icon('upload') + '<span>' + esc(SP.t('dev.s.file')) + '</span></button>' +
      (groups.length > 1 ? '<button type="button" class="btn" id="dsCopy">' + SP.icon('copy') + '<span>' + esc(SP.t('dev.s.copy')) + '</span></button>' : '') +
      '<button type="button" class="btn btn-ghost" id="dsReload">' + SP.icon('refresh-cw') + '<span>' + esc(SP.t('dev.reload')) + '</span></button>' +
      '<span class="small muted grow">' + esc(SP.t('dev.version', { v: (S && S.version) || '—' })) + '</span></div>';
    if (loading || !S) { box.innerHTML = h + '<p class="muted">' + SP.icon('loader-circle', 'spin') + ' ' + esc(SP.t('dev.loading')) + '</p>'; wireBar(); return; }
    if (err) h += '<div class="alert alert-danger">' + SP.icon('triangle-alert') + '<div class="alert-body">' + esc(err) + '</div></div>';
    if (!orig && !isDirty()) h += '<div class="alert alert-info">' + SP.icon('info') + '<div class="alert-body">' + esc(SP.t('dev.s.none', { g: g ? g.name : dir })) + '</div></div>';

    /* сохранить */
    h += saveCard(has);

    /* учебный период группы: вне его и в каникулы у студентов пустые недели (period.js) */
    h += '<section class="card ds-period' + (S.period ? '' : ' none') + '"><div class="card-head"><div><h2 class="card-title">' + SP.icon('calendar-days') + esc(SP.t('per.title')) + '</h2>' +
      '<div class="card-sub">' + esc(S.period ? SP.period.label(S.period) : SP.t('per.devNone')) + '</div></div>' +
      '<button type="button" class="btn' + (S.period ? '' : ' btn-primary') + '" id="dsPeriod">' + SP.icon(S.period ? 'pencil' : 'plus') + '<span>' + esc(SP.t(S.period ? 'common.change' : 'per.setShort')) + '</span></button></div>' +
      (S.period && S.period.breaks.length ? '<div class="ds-brs">' + S.period.breaks.map(function (b) { return '<span class="hw-chip">' + SP.icon('sun', 'ic-sm') + esc((b.name ? b.name + ': ' : '') + b.from.slice(8, 10) + '.' + b.from.slice(5, 7) + '–' + b.to.slice(8, 10) + '.' + b.to.slice(5, 7)) + '</span>'; }).join('') + '</div>' : '') + '</section>';

    if (wk && !S.tpl) wk = '';
    /* РК 1, РК 2, сессия — даты (студенты видят их над расписанием) */
    var evOf = function (k) { return S.events.filter(function (e) { return e.key === k; })[0] || { from: '', to: '' }; };
    h += '<section class="card ds-ctl"><div class="card-head"><div><h2 class="card-title">' + SP.icon('calendar-days') + esc(SP.t('dev.s.ctl')) + '</h2><div class="card-sub">' + esc(SP.t('dev.s.ctlSub')) + '</div></div></div><div class="ds-rows">' +
      Object.keys(EV).map(function (k) { var e = evOf(k); return '<div class="ds-row ds-ev"><b class="ds-evn">' + esc(EV[k]) + '</b><input class="input" type="date" data-ev="' + k + '" data-ek="from" value="' + esc(e.from) + '" aria-label="' + esc(EV[k] + ' — ' + SP.t('per.from')) + '"><span>–</span><input class="input" type="date" data-ev="' + k + '" data-ek="to" value="' + esc(e.to) + '" aria-label="' + esc(EV[k] + ' — ' + SP.t('per.to')) + '"></div>'; }).join('') + '</div></section>';
    /* праздники: один день без пар */
    h += '<section class="card ds-ctl"><div class="card-head"><div><h2 class="card-title">' + SP.icon('sun') + esc(SP.t('dev.s.hol')) + ' <span class="count">' + S.holidays.length + '</span></h2><div class="card-sub">' + esc(SP.t('dev.s.holSub')) + '</div></div></div><div class="ds-rows">' +
      (S.holidays.length ? S.holidays.map(function (e, i) {
        return '<div class="ds-row ds-hol"><input class="input" type="date" data-hol="' + i + '" data-hk="date" value="' + esc(e.date) + '" aria-label="' + esc(SP.t('dev.s.exDate')) + '">' +
          '<input class="input" data-hol="' + i + '" data-hk="name" value="' + esc(e.name) + '" placeholder="' + esc(SP.t('dev.s.holName')) + '" aria-label="' + esc(SP.t('dev.s.holName')) + '">' +
          '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-delhol="' + i + '" aria-label="' + esc(SP.t('common.delete')) + '">' + SP.icon('trash-2') + '</button></div>';
      }).join('') : '<p class="small subtle">' + esc(SP.t('dev.s.holNone')) + '</p>') + '</div>' +
      '<div class="row"><button type="button" class="btn btn-sm" id="dsAddHol">' + SP.icon('plus', 'ic-sm') + '<span>' + esc(SP.t('dev.s.holAdd')) + '</span></button></div></section>';
    /* экзамены и консультации */
    h += '<section class="card ds-ctl"><div class="card-head"><div><h2 class="card-title">' + SP.icon('graduation-cap') + esc(SP.t('dev.s.exams')) + ' <span class="count">' + S.exams.length + '</span></h2><div class="card-sub">' + esc(SP.t('dev.s.examsSub')) + '</div></div></div><div class="ds-rows">' +
      (S.exams.length ? S.exams.map(function (e, i) {
        return '<div class="ds-row ds-ex"><input class="input" type="date" data-ex="' + i + '" data-xk="date" value="' + esc(e.date) + '" aria-label="' + esc(SP.t('dev.s.exDate')) + '">' +
          '<input class="input" type="time" data-ex="' + i + '" data-xk="start" value="' + esc(e.start) + '" aria-label="' + esc(SP.t('dev.s.start')) + '">' +
          '<select class="input" data-ex="' + i + '" data-xk="subjectId" aria-label="' + esc(SP.t('dev.fSubject')) + '">' + (e.subjectId ? '' : opt('', '—', '')) + S.subjects.map(function (j) { return opt(j.id, j.name || '—', e.subjectId); }).join('') + '</select>' +
          '<select class="input" data-ex="' + i + '" data-xk="kind" aria-label="' + esc(SP.t('dev.s.kind')) + '">' + opt('exam', SP.t('dev.s.exExam'), e.kind) + opt('cons', SP.t('dev.s.exCons'), e.kind) + '</select>' +
          '<input class="input" data-ex="' + i + '" data-xk="room" value="' + esc(e.room) + '" placeholder="' + esc(SP.t('dev.s.exRoom')) + '" aria-label="' + esc(SP.t('dev.s.exRoom')) + '">' +
          '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-delex="' + i + '" aria-label="' + esc(SP.t('common.delete')) + '">' + SP.icon('trash-2') + '</button></div>';
      }).join('') : '<p class="small subtle">' + esc(SP.t('dev.s.exNone')) + '</p>') + '</div>' +
      '<div class="row"><button type="button" class="btn btn-sm" id="dsAddEx"' + (S.subjects.length ? '' : ' disabled') + '>' + SP.icon('plus', 'ic-sm') + '<span>' + esc(SP.t('dev.s.exAdd')) + '</span></button></div></section>';

    /* неделя — как у студента; можно выбрать одну неделю и поменять только её */
    var wl = weekList();
    var wsel = '<div class="ds-wbar"><label class="row row-nowrap"><span class="small muted">' + esc(SP.t('dev.s.wkWhich')) + '</span><select class="input" id="dsWeek">' + opt('', SP.t('dev.s.wkTpl'), wk) +
      wl.map(function (x) { return opt(x.iso, wLabel(x) + (S.weeks[x.iso] && (x.iso === wk || lkey(S.weeks[x.iso]) !== lkey(wk ? S.tpl : S.schedule)) ? ' ✎' : ''), wk); }).join('') + '</select></label>' +
      (wk ? '<button type="button" class="btn btn-sm" id="dsWeekReset">' + SP.icon('rotate-ccw', 'ic-sm') + '<span>' + esc(SP.t('dev.s.wkReset')) + '</span></button>' : '') + '</div>' +
      (wk ? '<div class="alert alert-warning">' + SP.icon('pencil') + '<div class="alert-body">' + esc(SP.t('dev.s.wkEditing', { w: wLabel(wl.filter(function (x) { return x.iso === wk; })[0] || { iso: wk, n: 0 }) })) + '</div></div>' : '');
    h += '<section class="card ds-week"><div class="card-head"><div><h2 class="card-title">' + SP.icon('calendar-days') + esc(SP.t('dev.s.week')) + '</h2><div class="card-sub">' + esc(SP.t('dev.s.gridHint')) + '</div></div>' +
      '<div class="segmented" role="group" aria-label="' + esc(SP.t('dev.s.viewAs')) + '">' + [['pc', 'monitor'], ['phone', 'smartphone']].map(function (v) {
        return '<button type="button" data-dsview="' + v[0] + '" aria-pressed="' + (view === v[0]) + '">' + SP.icon(v[1], 'ic-sm') + '<span>' + esc(SP.t('dev.s.view.' + v[0])) + '</span></button>';
      }).join('') + '</div></div>' + wsel + warnings() +
      (S.subjects.length ? '' : '<div class="alert alert-info">' + SP.icon('info') + '<div class="alert-body">' + esc(SP.t('dev.s.firstSubj')) + '</div></div>') +
      '<div id="dsGrid">' + (view === 'phone' ? gridPhone() : gridPc()) + '</div></section>';

    /* предметы */
    h += '<details class="card ds-more"' + (S.subjects.length ? '' : ' open') + '><summary class="card-head"><div><h2 class="card-title">' + SP.icon('folder') + esc(SP.t('dev.s.subjects')) + ' <span class="count">' + S.subjects.length + '</span></h2><div class="card-sub">' + esc(SP.t('dev.s.subjectsSub')) + '</div></div>' + SP.icon('chevron-down', 'ds-chev') + '</summary>' +
      '<div class="ds-rows">' + (S.subjects.length ? S.subjects.map(function (j, i) {
        return '<div class="ds-row ds-subj"><input class="input" data-subj="' + i + '" data-k="name" value="' + esc(j.name) + '" placeholder="' + esc(SP.t('dev.subjName')) + '" aria-label="' + esc(SP.t('dev.subjName')) + '">' +
          '<input class="input' + (j.teacher ? '' : ' ds-need') + '" data-subj="' + i + '" data-k="teacher" value="' + esc(j.teacher) + '" placeholder="' + esc(SP.t('dev.s.teacher')) + '" aria-label="' + esc(SP.t('dev.s.teacher')) + '">' +
          '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-delsubj="' + i + '" aria-label="' + esc(SP.t('common.delete')) + '">' + SP.icon('trash-2') + '</button></div>';
      }).join('') : '<p class="small subtle">' + esc(SP.t('dev.s.noSubj')) + '</p>') + '</div>' +
      '<div class="row"><button type="button" class="btn btn-sm" id="dsAddSubj">' + SP.icon('plus', 'ic-sm') + '<span>' + esc(SP.t('dev.addSubject')) + '</span></button></div></details>';

    /* время пар */
    h += '<details class="card ds-more"><summary class="card-head"><div><h2 class="card-title">' + SP.icon('clock') + esc(SP.t('dev.s.slots')) + ' <span class="count">' + S.timeSlots.length + '</span></h2><div class="card-sub">' + esc(SP.t('dev.s.slotsSub')) + '</div></div>' + SP.icon('chevron-down', 'ds-chev') + '</summary><div class="ds-rows">' +
      S.timeSlots.map(function (t, i) {
        return '<div class="ds-row ds-slot"><b class="ds-n">' + (i + 1) + '</b><input class="input" type="time" data-slot="' + i + '" data-k="start" value="' + esc(t.start) + '" aria-label="' + esc(SP.t('dev.s.start')) + '"><span>–</span><input class="input" type="time" data-slot="' + i + '" data-k="end" value="' + esc(t.end) + '" aria-label="' + esc(SP.t('dev.s.end')) + '">' +
          '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-delslot="' + i + '" aria-label="' + esc(SP.t('common.delete')) + '">' + SP.icon('trash-2') + '</button></div>';
      }).join('') + '</div><div class="row"><button type="button" class="btn btn-sm" id="dsAddSlot">' + SP.icon('plus', 'ic-sm') + '<span>' + esc(SP.t('dev.s.addSlot')) + '</span></button></div></details>';
    box.innerHTML = h;
    wireBar(); wire();
  }

  /* ---------- Окно пары: предмет, тип, кабинет; сверху — как её увидят студенты ---------- */
  function lessonDialog(l, isNew) {
    var cur = Object.assign({}, l);
    var body = '<div class="stack">' +
      '<div class="ds-prev"><div class="small muted">' + esc(SP.t('dev.s.preview')) + '</div><div class="ds-prev-box" id="dlPrev"></div></div>' +
      '<div class="field"><label class="label" for="dlS">' + esc(SP.t('dev.fSubject')) + '</label><select class="input" id="dlS">' + S.subjects.map(function (j) { return opt(j.id, j.name, cur.subjectId); }).join('') + opt('__new', SP.t('dev.s.newSubj'), '') + '</select></div>' +
      '<div class="ds-newsubj" id="dlNew" hidden><div class="field"><label class="label" for="dlSN">' + esc(SP.t('dev.subjName')) + '</label><input class="input" id="dlSN"></div>' +
      '<div class="field"><label class="label" for="dlST">' + esc(SP.t('dev.s.teacher')) + '</label><input class="input" id="dlST"></div></div>' +
      '<div class="field"><span class="label">' + esc(SP.t('dev.s.kind')) + '</span><div class="ds-kinds" role="radiogroup">' + KINDS.concat(KINDS.indexOf(cur.kind) < 0 && cur.kind ? [cur.kind] : []).map(function (k) {
        return '<button type="button" class="ds-chip" role="radio" data-kind="' + esc(k) + '" aria-checked="' + (k === cur.kind) + '">' + esc(k) + '</button>';
      }).join('') + '</div></div>' +
      '<div class="ds-two"><div class="field"><label class="label" for="dlR">' + esc(SP.t('dev.s.room')) + '</label><input class="input" id="dlR" value="' + esc(cur.room) + '"></div>' +
      '<div class="field"><label class="label" for="dlB">' + esc(SP.t('dev.s.building')) + '</label><input class="input" id="dlB" value="' + esc(cur.building) + '" list="dlBl"><datalist id="dlBl">' + buildings().map(function (b) { return '<option value="' + esc(b) + '">'; }).join('') + '</datalist></div></div>' +
      '<div class="field"><label class="label" for="dlT">' + esc(SP.t('dev.s.when')) + '</label><div class="ds-two"><select class="input" id="dlD">' + DAYS.map(function (dk, d) { return opt(String(d), SP.t(dk), String(cur.day)); }).join('') + '</select>' +
      '<select class="input" id="dlT">' + S.timeSlots.map(function (t, k) { return opt(t.id, (k + 1) + ' · ' + t.start + '–' + t.end, cur.slotId); }).join('') + '</select></div></div></div>';
    var acts = [];
    if (!isNew) acts.push({ label: SP.t('common.delete'), icon: 'trash-2', kind: 'danger-outline', onClick: function () { S.schedule.splice(S.schedule.indexOf(l), 1); changed(true); SP.toast(SP.t('dev.s.deleted'), 'success'); } });
    acts.push({ label: SP.t('common.cancel') });
    acts.push({ label: SP.t(isNew ? 'dev.s.addLesson' : 'common.save'), kind: 'primary', icon: 'check', onClick: function (m) {
      read(m);
      if (cur.subjectId === '__new') {
        var n = SP.$('#dlSN', m.el).value.trim(); if (!n) { SP.$('#dlSN', m.el).focus(); return false; }
        var j = { id: uid('s'), code: '', name: n, teacher: SP.$('#dlST', m.el).value.trim() }; S.subjects.push(j); cur.subjectId = j.id;
      }
      Object.assign(l, cur); if (isNew) S.schedule.push(l);
      lastSubj = cur.subjectId; lastKind = cur.kind; changed(true);
    } });
    var m = SP.modal({ title: SP.t(isNew ? 'dev.s.newLesson' : 'dev.s.lesson'), body: body, actions: acts });
    function read(mm) {
      cur.subjectId = SP.$('#dlS', mm.el).value; cur.room = SP.$('#dlR', mm.el).value.trim(); cur.building = SP.$('#dlB', mm.el).value.trim();
      cur.day = +SP.$('#dlD', mm.el).value; cur.slotId = SP.$('#dlT', mm.el).value;
    }
    function prev() {
      read(m);
      var nw = cur.subjectId === '__new'; SP.$('#dlNew', m.el).hidden = !nw;
      var j = nw ? { name: SP.$('#dlSN', m.el).value.trim() || SP.t('dev.subjName'), teacher: SP.$('#dlST', m.el).value.trim() } : (subj(cur.subjectId) || {});
      var x = SP.schedule.look({ name: j.name || '?', kind: cur.kind, room: cur.room, building: cur.building, teacher: j.teacher || ' ', subjectId: '' });
      var t = S.timeSlots[slotIdx(cur.slotId)] || {};
      SP.$('#dlPrev', m.el).innerHTML = '<div class="tt-l ' + x.cls + '"><b>' + esc(x.name) + '</b>' + (x.ab ? ' <span class="tt-ab">' + esc(x.ab) + '</span>' : '') +
        (x.room || x.building ? '<span class="tt-line">' + esc(x.room) + (x.building ? ' (' + esc(x.building) + ')' : '') + '</span>' : '') +
        '<span class="tt-line' + (j.teacher ? '' : ' ds-warn') + '">' + esc(j.teacher || SP.t('dev.s.noTeacherShort')) + '</span></div>' +
        '<div class="small muted">' + esc(SP.t(DAYS[cur.day]) + ', ' + (t.start || '') + '–' + (t.end || '') + (x.kind ? ' · ' + x.kind : '')) + '</div>';
      var clash = S.schedule.some(function (o) { return o !== l && o.day === cur.day && o.slotId === cur.slotId; });
      if (clash) SP.$('#dlPrev', m.el).insertAdjacentHTML('beforeend', '<div class="small ds-warn">' + SP.icon('triangle-alert', 'ic-sm') + ' ' + esc(SP.t('dev.s.clashOne')) + '</div>');
    }
    m.el.addEventListener('input', prev); m.el.addEventListener('change', prev);
    SP.$$('[data-kind]', m.el).forEach(function (b) { b.onclick = function () { cur.kind = b.getAttribute('data-kind'); SP.$$('[data-kind]', m.el).forEach(function (x) { x.setAttribute('aria-checked', x === b); }); prev(); }; });
    prev();
    var first = SP.$(S.subjects.length ? '#dlS' : '#dlSN', m.el); if (!S.subjects.length) { SP.$('#dlS', m.el).value = '__new'; prev(); }
    if (first) first.focus();
  }
  function buildings() { var o = []; S.schedule.forEach(function (l) { if (l.building && o.indexOf(l.building) < 0) o.push(l.building); }); return o; }
  function newAt(d, slotId) {
    var sid = subj(lastSubj) ? lastSubj : (S.subjects[0] && S.subjects[0].id) || '__new';
    lessonDialog({ id: uid('lesson-'), day: d, slotId: slotId, subjectId: sid, kind: lastKind, room: '', building: buildings()[0] || '' }, true);
  }
  function openLesson(b) {
    var l = S.schedule[+b.getAttribute('data-li')]; if (!l) return;
    if (!b.hasAttribute('data-many')) { lessonDialog(l, false); return; }
    /* в виде «Телефон» в клетке видно одну пару — выбрать, какую открыть */
    SP.menu(b, at(l.day, l.slotId).map(function (x) { var k = look(x); return { label: k.name + (k.ab ? ' · ' + k.ab : ''), icon: 'pencil', onClick: function () { lessonDialog(x, false); } }; })
      .concat(['-', { label: SP.t('dev.s.addLesson'), icon: 'plus', onClick: function () { newAt(l.day, l.slotId); } }]));
  }
  function dayMenu(b) {
    var d = +b.getAttribute('data-daym'), n = S.schedule.filter(function (l) { return l.day === d; }).length, name = SP.t(DAYS[d]);
    SP.menu(b, [
      { label: SP.t('dev.s.copyDay', { d: name }), icon: 'copy', disabled: !n, onClick: function () { copyDay(d); } },
      { label: SP.t('dev.s.clearDay', { d: name }), icon: 'trash-2', danger: true, disabled: !n, onClick: function () {
        SP.confirm({ title: SP.t('dev.s.clearDay', { d: name }), text: SP.t('dev.s.clearDayText', { n: n }), danger: true }).then(function (ok) { if (ok) { S.schedule = S.schedule.filter(function (l) { return l.day !== d; }); changed(true); } });
      } }
    ]);
  }
  function copyDay(d) {
    var m = SP.modal({ title: SP.t('dev.s.copyDay', { d: SP.t(DAYS[d]) }), body: '<p class="small muted">' + esc(SP.t('dev.s.copyDayText')) + '</p><div class="ds-kinds">' +
      DAYS.map(function (dk, k) { return k === d ? '' : '<label class="ds-chip"><input type="checkbox" data-cpd="' + k + '"> ' + esc(SP.t(dk)) + '</label>'; }).join('') + '</div>',
      actions: [{ label: SP.t('common.cancel') }, { label: SP.t('common.copy'), kind: 'primary', icon: 'copy', onClick: function () {
        var to = SP.$$('[data-cpd]:checked', m.el).map(function (c) { return +c.getAttribute('data-cpd'); }); if (!to.length) return false;
        var src = S.schedule.filter(function (l) { return l.day === d; }), n = 0;
        to.forEach(function (k) { src.forEach(function (l) { S.schedule.push(Object.assign({}, l, { id: uid('lesson-'), day: k })); n++; }); });
        changed(true); SP.toast(SP.t('dev.s.copied', { n: n }), 'success');
      } }] });
  }

  /* ---------- Действия ---------- */
  function changed(redraw) {
    saveDraft();
    if (redraw) { var y = window.scrollY; paint(); window.scrollTo(0, y); return; }
    var c = SP.$('.dev-changes', box); if (!c) return;
    c.outerHTML = saveCard(core.hasKey()); wire();
  }
  function wireBar() {
    var on = function (s, fn) { var el = SP.$(s, box); if (el) el.onclick = fn; };
    var gs = SP.$('#dsGroup', box); if (gs) gs.onchange = function () { var v = gs.value; if (isDirty()) saveDraft(); load(v, false); };
    on('#dsReload', function () {
      if (!isDirty()) { load(dir, true); return; }
      SP.confirm({ title: SP.t('dev.reload'), text: SP.t('dev.s.reloadText'), okLabel: SP.t('dev.reload'), danger: true }).then(function (ok) { if (ok) { SP.store.del(dkey()); load(dir, true); } });
    });
    on('#dsFile', fromFile);
    on('#dsTt', fromTimetable);
    on('#dsCopy', copyDialog);
  }
  function wire() {
    var on = function (s, fn) { var el = SP.$(s, box); if (el) el.onclick = fn; };
    on('#dsReset', function () { SP.confirm({ title: SP.t('dev.reset'), text: SP.t('dev.s.reloadText'), okLabel: SP.t('dev.reset'), danger: true }).then(function (ok) { if (ok) { SP.store.del(dkey()); load(dir, true); } }); });
    on('#dsPub', publish);
    var ws = SP.$('#dsWeek', box); if (ws) ws.onchange = function () { setWeek(ws.value); };
    on('#dsWeekReset', function () { var k = wk; setWeek(''); delete S.weeks[k]; changed(true); SP.toast(SP.t('dev.s.wkResetOk'), 'success'); });
    on('#dsAddEx', function () { var last = S.exams[S.exams.length - 1]; S.exams.push({ id: uid('ex'), date: last ? last.date : isoD(new Date()), start: last ? last.start : '09:00', subjectId: (S.subjects[0] || {}).id || '', kind: 'exam', room: '' }); changed(true); });
    on('#dsAddHol', function () { S.holidays.push({ date: isoD(new Date()), name: '' }); changed(true); });
    SP.$$('[data-delhol]', box).forEach(function (b) { b.onclick = function () { S.holidays.splice(+b.getAttribute('data-delhol'), 1); changed(true); }; });
    SP.$$('[data-delex]', box).forEach(function (b) { b.onclick = function () { S.exams.splice(+b.getAttribute('data-delex'), 1); changed(true); }; });
    on('#dsPeriod', function () { SP.period.dialog(S.period, { text: SP.t('per.devText'), onSave: function (p) { S.period = p; changed(true); }, onClear: function () { S.period = null; changed(true); } }); });
    on('#dsAddSlot', function () { var last = S.timeSlots[S.timeSlots.length - 1]; S.timeSlots.push({ id: uid('p'), start: last ? last.end : '08:30', end: '' }); changed(true); keepOpen(1); });
    on('#dsAddSubj', function () { S.subjects.push({ id: uid('s'), code: '', name: '', teacher: '' }); changed(true); keepOpen(0); var l = SP.$$('[data-subj][data-k="name"]', box); if (l.length) l[l.length - 1].focus(); });
    SP.$$('[data-dsview]', box).forEach(function (b) { b.onclick = function () { view = b.getAttribute('data-dsview'); SP.store.set(DRAFT + '-view', view); paint(); }; });
    SP.$$('[data-addat]', box).forEach(function (b) {
      b.onclick = function () { if (!S.subjects.length && !b) return; var p = b.getAttribute('data-addat').split(':'); newAt(+p[0], p.slice(1).join(':')); };
    });
    SP.$$('.ds-les', box).forEach(function (b) { b.onclick = function () { openLesson(b); }; });
    SP.$$('[data-daym]', box).forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); dayMenu(b); }; });
    /* перетащить пару в другую клетку — другое время или день */
    SP.dragSort(SP.$('#dsGrid', box), { item: '.ds-les', key: 'data-li', target: '.ds-cell', onDrop: function (tg, el) {
      var l = S.schedule[+el.getAttribute('data-li')]; if (!l) return;
      l.day = +tg.getAttribute('data-day'); l.slotId = tg.getAttribute('data-slot'); changed(true);
      var t = S.timeSlots[slotIdx(l.slotId)]; SP.toast(SP.t('dev.s.moved', { d: SP.t(DAYS[l.day]), t: t ? t.start : '' }), 'success');
    } });
    SP.$$('[data-delslot]', box).forEach(function (b) { b.onclick = function () { var t = S.timeSlots[+b.getAttribute('data-delslot')], used = S.schedule.filter(function (l) { return l.slotId === t.id; }).length; var go = function () { S.timeSlots.splice(S.timeSlots.indexOf(t), 1); S.schedule = S.schedule.filter(function (l) { return l.slotId !== t.id; }); changed(true); keepOpen(1); }; if (used) SP.confirm({ title: SP.t('common.delete'), text: SP.t('dev.s.delUsed', { n: used }), danger: true }).then(function (ok) { if (ok) go(); }); else go(); }; });
    SP.$$('[data-delsubj]', box).forEach(function (b) { b.onclick = function () { var j = S.subjects[+b.getAttribute('data-delsubj')], used = S.schedule.filter(function (l) { return l.subjectId === j.id; }).length; var go = function () { S.subjects.splice(S.subjects.indexOf(j), 1); S.schedule = S.schedule.filter(function (l) { return l.subjectId !== j.id; }); changed(true); keepOpen(0); }; if (used) SP.confirm({ title: SP.t('common.delete'), text: SP.t('dev.s.delUsed', { n: used }), danger: true }).then(function (ok) { if (ok) go(); }); else go(); }; });
    /* поля: сохраняем при изменении; сетку перерисовываем, раскрытый блок остаётся раскрытым */
    box.onchange = function (e) {
      var t = e.target, k = t.getAttribute('data-k');
      if (t.hasAttribute('data-ev')) {
        var key = t.getAttribute('data-ev'), ev = S.events.filter(function (x) { return x.key === key; })[0];
        if (!ev) { ev = { key: key, kind: key === 'session' ? 'session' : 'rk', name: EV[key], from: '', to: '' }; S.events.push(ev); }
        ev[t.getAttribute('data-ek')] = t.value;
        if (ev.from && (!ev.to || ev.to < ev.from)) ev.to = ev.from;
        if (!ev.from) S.events.splice(S.events.indexOf(ev), 1);
        changed(true); return;
      }
      if (t.hasAttribute('data-hol')) { var hd = S.holidays[+t.getAttribute('data-hol')]; if (hd) { hd[t.getAttribute('data-hk')] = t.hasAttribute('type') ? t.value : t.value.trim(); if (!hd.date) S.holidays.splice(S.holidays.indexOf(hd), 1); S.holidays.sort(function (a, b) { return a.date < b.date ? -1 : 1; }); changed(true); } return; }
      if (t.hasAttribute('data-ex')) { var x = S.exams[+t.getAttribute('data-ex')]; if (x) { x[t.getAttribute('data-xk')] = t.value; changed(false); } return; }
      if (!k) return;
      if (t.hasAttribute('data-slot')) { S.timeSlots[+t.getAttribute('data-slot')][k] = t.value; changed(true); keepOpen(1); }
      else if (t.hasAttribute('data-subj')) { S.subjects[+t.getAttribute('data-subj')][k] = t.value.trim(); changed(true); keepOpen(0); }
    };
  }
  /* после перерисовки снова раскрыть «Предметы» (0) или «Время пар» (1) */
  function keepOpen(i) { var d = SP.$$('.ds-more', box)[i]; if (d) d.open = true; }
  /* «Из моего Timetable»: что программа взяла с Platonus/Timetable — черновиком курса; «Опубликовать» — у всех */
  function fromTimetable() {
    var tt = SP.data && SP.data.timetable(), d = SP.hub.data();
    var src = tt && Array.isArray(tt.schedule) && tt.schedule.length ? tt : (d.source === 'own' && d.own && d.own.schedule.length ? { timeSlots: d.own.timeSlots, schedule: d.own.schedule, subjects: d.subjects } : null);
    if (!src) { SP.toast(SP.t('dev.s.ttNone'), 'warning', { ms: 8000 }); return; }
    var ids = {}; src.schedule.forEach(function (l) { ids[l.subjectId] = 1; });
    var subs = (src.subjects || []).filter(function (j) { return ids[j.id]; }).map(function (j) { return { id: j.id, code: j.code || '', name: SP.hub.cleanName(j.name), teacher: j.teacher || '' }; });
    var n = norm({ timeSlots: src.timeSlots, subjects: subs, schedule: src.schedule, period: S.period });
    if (!n.schedule.length) { SP.toast(SP.t('dev.s.ttNone'), 'warning', { ms: 8000 }); return; }
    n.version = S.version; S = n; changed(true);
    SP.toast(SP.t('dev.s.ttOk', { n: S.schedule.length }), 'success', { ms: 8000 });
  }
  function fromFile() {
    var inp = SP.el('<input type="file" accept=".json,.html,.htm,application/json,text/html" hidden>'); document.body.appendChild(inp);
    inp.onchange = function () {
      var f = inp.files[0]; inp.remove(); if (!f) return;
      f.text().then(function (t) {
        var x = /^\s*</.test(t) ? SP.hub.parseScheduleHtml(t) : JSON.parse(t);
        if (x && x.format === 'studyplay-timetable') throw new Error(SP.t('dev.s.fileBad'));
        if (!x || !Array.isArray(x.schedule) || !x.schedule.length) throw new Error(SP.t('dev.s.fileBad'));
        var n = norm(x); n.version = S.version; S = n; changed(true);
        SP.toast(SP.t('dev.s.fileOk', { n: S.schedule.length }), 'success');
      }).catch(function (e) { SP.toast(e.message || SP.t('dev.s.fileBad'), 'danger', { ms: 8000 }); });
    };
    inp.click();
  }
  function copyDialog() {
    var others = core.groups().filter(function (g) { return g.folder !== dir; });
    var m = SP.modal({
      title: SP.t('dev.s.copy'),
      body: '<div class="stack"><p class="small muted">' + esc(SP.t('dev.s.copyText')) + '</p><select class="input" id="dsFrom">' + others.map(function (g) { return opt(g.folder, g.name, ''); }).join('') + '</select></div>',
      actions: [{ label: SP.t('common.cancel') }, { label: SP.t('dev.s.copy'), kind: 'primary', onClick: function () {
        var from = SP.$('#dsFrom', m.el).value;
        core.remoteFile('data/' + from + '/schedule.json').then(function (j) {
          if (!j) throw new Error(SP.t('dev.s.copyNone'));
          var n = norm(j); n.version = S.version; S = n; changed(true); SP.toast(SP.t('dev.s.fileOk', { n: S.schedule.length }), 'success');
        }).catch(function (e) { SP.toast(e.message, 'danger'); });
      } }]
    });
  }
  function publish() {
    var bad = S.subjects.filter(function (j) { return !j.name; }).length + S.timeSlots.filter(function (t) { return !t.start || !t.end; }).length;
    if (bad) { SP.toast(SP.t('dev.s.fixEmpty'), 'warning', { ms: 7000 }); return; }
    var g = core.groups().filter(function (x) { return x.folder === dir; })[0];
    SP.confirm({ title: SP.t('dev.publish'), text: SP.t('dev.s.pubConfirm', { g: g ? g.name : dir, n: S.schedule.length }), okLabel: SP.t('dev.publish'), icon: 'upload' }).then(function (ok) {
      if (!ok) return;
      var btn = SP.$('#dsPub', box); SP.busy(btn, true);
      var o = outJson();
      core.commitFiles([{ path: 'data/' + dir + '/schedule.json', content: JSON.stringify(o, null, 2) + '\n' }], SP.t('dev.s.msg', { g: g ? g.name : dir })).then(function () {
        S = norm(o); orig = text(); SP.store.del(dkey()); paint();
        SP.toast(SP.t('dev.published'), 'success', { ms: 9000 });
      }).catch(function (e) { SP.toast(e.message, 'danger', { ms: 10000 }); SP.busy(btn, false); });
    });
  }

  function mount(el, c) {
    box = el; core = c;
    if (!dir) load(SP.store.get(DRAFT + '-dir', '') || c.groupDir(), false);
    else if (!S && !loading) load(dir, false);
    else paint();
  }
  SP.devSchedule = { mount: mount, select: select };
})();
