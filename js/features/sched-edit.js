/* =====================================================================
   ПРАВКА РАСПИСАНИЯ ПРЯМО НА САЙТЕ (для всех, особенно для группы «Гости»).
   Кнопка «Изменить» в «Расписании» → дни недели и пары списком;
   нажали на пару → окно: Название (обязательно), Кабинет, Преподаватель.
   Уже введённые названия предлагаются кнопками — нажал и готово.
   Сохраняется как «Своё» расписание (SP.hub.setOwn) на этом устройстве.
   Если сейчас показано расписание курса или Timetable — при первой правке
   оно копируется в «Своё», и дальше меняется уже копия.
   ===================================================================== */
(function () {
  'use strict';
  var SP = window.SP, esc = SP.esc;
  var E = SP.schedEdit = { on: false, day: null };
  var DAYS = function () { return SP.t('se.days').split(','); };
  var hhmm = function (t) { return String(t || '').slice(0, 5); };
  var toMin = function (t) { var m = String(t || '').match(/(\d+):(\d+)/); return m ? +m[1] * 60 + +m[2] : 0; };

  function slots() {
    var d = SP.hub.data(), s = (d.timeSlots && d.timeSlots.length ? d.timeSlots : SP.hub.defaultSlots()).slice();
    return s.sort(function (a, b) { return toMin(a.start) - toMin(b.start); });
  }
  function lessons() { return SP.hub.data().schedule || []; }
  function subj(l) { return SP.hub.getSubject(l.subjectId); }
  function nameOf(l) { var s = subj(l); return SP.hub.cleanName(l.name || (s && s.name) || ''); }
  function teacherOf(l) { var s = subj(l); return String(l.teacher || (s && s.teacher) || '').trim(); }
  function at(day, slotId) { return lessons().filter(function (l) { return Number(l.day) === day && String(l.slotId) === String(slotId); })[0] || null; }

  /* Список для подсказок: уже введённые предметы (сначала из расписания, потом все папки) */
  function known() {
    var seen = {}, out = [];
    var add = function (n, t, r) { n = SP.hub.cleanName(n || '').trim(); if (!n || seen[SP.lc(n)]) return; seen[SP.lc(n)] = 1; out.push({ n: n, t: t || '', r: r || '' }); };
    lessons().forEach(function (l) { add(nameOf(l), teacherOf(l), l.room); });
    SP.hub.data().subjects.forEach(function (s) { add(s.name, s.teacher, ''); });
    return out;
  }

  /* Своё расписание: если его ещё нет — копия того, что сейчас на экране */
  function ownCopy() {
    var d = SP.hub.data();
    if (d.source === 'own' && d.own) return { slots: d.own.timeSlots && d.own.timeSlots.length ? d.own.timeSlots : slots(), list: d.own.schedule.slice() };
    return { slots: slots(), list: lessons().map(function (l) { var x = Object.assign({}, l), n = nameOf(l); x.subjectId = ownSubject(n, teacherOf(l)).id; x.name = n; x.teacher = teacherOf(l); return x; }) };
  }
  /* Папка предмета с таким названием (или новая) — чтобы урок открывал папку */
  function ownSubject(name, teacher) {
    var d = SP.hub.data(), m = SP.hub.findMine({ name: name, code: '' });
    if (!m) { m = { id: SP.hub.uid(), name: name, code: '', teacher: teacher || '', materials: [], tests: [], notes: '' }; d.subjects.push(m); }
    else { delete m.base; if (!m.teacher && teacher) m.teacher = teacher; }
    return m;
  }
  function put(day, slotId, val) {
    var c = ownCopy();
    c.list = c.list.filter(function (l) { return !(Number(l.day) === day && String(l.slotId) === String(slotId)); });
    if (val) {
      var s = ownSubject(val.name, val.teacher);
      c.list.push({ id: SP.hub.uid(), day: day, slotId: slotId, subjectId: s.id, name: val.name, teacher: val.teacher, room: val.room, building: '', kind: val.kind || '' });
    }
    SP.hub.setOwn(c.slots, c.list);
  }

  /* ---------- Вид: дни сверху, пары списком ---------- */
  E.html = function () {
    var td = (new Date().getDay() + 6) % 7;
    if (E.day == null) E.day = td > 5 ? 0 : td;
    var days = DAYS();
    var h = '<section class="card se-card"><div class="se-head"><div><h2 class="se-title">' + SP.icon('square-pen') + esc(SP.t('se.title')) + '</h2>' +
      '<p class="small muted">' + esc(SP.t('se.hint')) + '</p></div>' +
      '<button type="button" class="btn btn-primary" id="seDone">' + SP.icon('check') + '<span>' + esc(SP.t('se.done')) + '</span></button></div>' +
      '<div class="segmented se-days" role="tablist">' + days.map(function (d, i) {
        var n = lessons().filter(function (l) { return Number(l.day) === i; }).length;
        return '<button type="button" role="tab" data-seday="' + i + '" aria-selected="' + (i === E.day) + '" aria-pressed="' + (i === E.day) + '">' + esc(d) + (n ? '<b class="se-n">' + n + '</b>' : '') + '</button>';
      }).join('') + '</div><ul class="se-list">';
    slots().forEach(function (s, i) {
      var l = at(E.day, s.id);
      h += '<li><button type="button" class="se-slot' + (l ? ' has' : '') + '" data-seslot="' + esc(s.id) + '"><span class="se-time"><b>' + (i + 1) + '</b>' + esc(hhmm(s.start)) + '<br>' + esc(hhmm(s.end)) + '</span>' +
        (l ? '<span class="se-body"><b>' + esc(nameOf(l)) + '</b><span class="small muted">' + esc([l.room ? SP.t('se.roomShort') + ' ' + l.room : '', teacherOf(l)].filter(Boolean).join(' · ')) + '</span></span>' + SP.icon('pencil', 'ic-sm')
          : '<span class="se-body se-empty">' + SP.icon('plus', 'ic-sm') + esc(SP.t('se.add')) + '</span>') + '</button></li>';
    });
    return h + '</ul></section>';
  };
  E.wire = function (root, rerender) {
    var d = SP.$('#seDone', root); if (d) d.onclick = function () { E.on = false; rerender(); window.scrollTo(0, 0); };
    SP.$$('[data-seday]', root).forEach(function (b) { b.onclick = function () { E.day = +b.getAttribute('data-seday'); rerender(); var n = SP.$('[data-seday="' + E.day + '"]', root); if (n) n.focus(); }; });
    SP.$$('[data-seslot]', root).forEach(function (b) { b.onclick = function () { cell(E.day, b.getAttribute('data-seslot'), rerender); }; });
  };
  E.start = function (rerender) { E.on = true; rerender(); window.scrollTo(0, 0); };

  /* ---------- Окно одной пары ---------- */
  function cell(day, slotId, rerender) {
    var l = at(day, slotId), s = slots().filter(function (x) { return String(x.id) === String(slotId); })[0] || {};
    var cur = l ? { n: nameOf(l), r: l.room || '', t: teacherOf(l) } : { n: '', r: '', t: '' };
    var sug = known().filter(function (k) { return !l || SP.lc(k.n) !== SP.lc(cur.n); }).slice(0, 10);
    var f = function (id, label, val, ph, req) {
      return '<div class="field"><label class="label" for="' + id + '">' + esc(label) + (req ? ' <span class="text-danger">*</span>' : '') + '</label>' +
        '<input class="input" id="' + id + '" value="' + esc(val) + '" placeholder="' + esc(ph) + '" autocomplete="off"></div>';
    };
    var body = '<form class="stack" id="seForm" novalidate>' +
      f('seName', SP.t('se.name'), cur.n, SP.t('se.namePh'), true) +
      '<span class="error-text" id="seErr" role="alert"></span>' +
      (sug.length ? '<div class="se-sug"><span class="xsmall subtle">' + esc(SP.t('se.pick')) + '</span><div class="se-chips">' + sug.map(function (k, i) { return '<button type="button" class="chip" data-sug="' + i + '">' + esc(k.n) + '</button>'; }).join('') + '</div></div>' : '') +
      '<div class="se-two">' + f('seRoom', SP.t('se.room'), cur.r, SP.t('se.roomPh')) + f('seTeach', SP.t('se.teacher'), cur.t, SP.t('se.teacherPh')) + '</div>' +
      '<button type="submit" hidden></button></form>';
    var acts = [];
    if (l) acts.push({ label: SP.t('common.delete'), icon: 'trash-2', kind: 'danger-outline', onClick: function () { put(day, slotId, null); rerender(); SP.toast(SP.t('se.deleted'), 'success'); } });
    acts.push({ label: SP.t('common.save'), icon: 'check', kind: 'primary', onClick: function () { return ok(); } });
    var m = SP.modal({ title: DAYS()[day] + ' · ' + hhmm(s.start) + '–' + hhmm(s.end), body: body, actions: acts });
    var q = function (x) { return SP.$(x, m.el); };
    function ok() {
      var n = q('#seName').value.trim();
      if (!n) { q('#seErr').textContent = SP.t('se.needName'); q('#seName').setAttribute('aria-invalid', 'true'); q('#seName').focus(); return false; }
      put(day, slotId, { name: n, room: q('#seRoom').value.trim(), teacher: q('#seTeach').value.trim() });
      rerender(); SP.toast(SP.t('se.saved'), 'success');
    }
    SP.$$('[data-sug]', m.el).forEach(function (b) {
      b.onclick = function () {
        var k = sug[+b.getAttribute('data-sug')];
        q('#seName').value = k.n; q('#seErr').textContent = ''; q('#seName').removeAttribute('aria-invalid');
        if (!q('#seTeach').value.trim() && k.t) q('#seTeach').value = k.t;
        if (!q('#seRoom').value.trim() && k.r) q('#seRoom').value = k.r;
        SP.$$('[data-sug]', m.el).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      };
    });
    q('#seForm').onsubmit = function (e) { e.preventDefault(); if (ok() !== false) m.close(); };
    q('#seName').addEventListener('input', function () { q('#seErr').textContent = ''; q('#seName').removeAttribute('aria-invalid'); });
    setTimeout(function () { if (!cur.n) q('#seName').focus(); }, 60);
  }
})();
