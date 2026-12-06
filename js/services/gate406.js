/* Экран «Ошибка 406»: вход по паролю администрации.
   В коде хранится только отпечаток пароля (SHA-256), не сам пароль.
   Gate406.ok() — уже вводили на этом устройстве; Gate406.ask(fn) — показать экран, fn — после верного пароля.
   С data-auto="1" на <script> экран показывается сам при загрузке страницы. */
(function () {
  var KEY = 'adm406-v1', H = '7edd4c14c6f91554e8adceebf4fd5c92a8d6c3debb473cc9f7c04b2bec901f26', box = null;
  function ok() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function sha(s) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  function keys(e) { if (!box) return; e.stopImmediatePropagation(); if (!box.contains(e.target)) e.preventDefault(); }
  function ask(done) {
    if (box) return;
    box = document.createElement('div');
    box.id = 'gate406';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'g406t');
    box.innerHTML = '<style>#gate406{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at 50% 30%,#2a0d12,#0b0709 70%);color:#f3e9ea;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}' +
      '#gate406 .g-c{width:100%;max-width:430px;background:#160c0f;border:1px solid #5c1c26;border-radius:16px;padding:28px 26px;box-shadow:0 20px 60px rgba(0,0,0,.6);text-align:center}' +
      '#gate406 .g-k{font:700 64px/1 ui-monospace,Consolas,monospace;color:#ff4d5e;letter-spacing:2px;text-shadow:0 0 24px rgba(255,77,94,.45)}' +
      '#gate406 .g-s{font:600 13px ui-monospace,Consolas,monospace;color:#c98a92;letter-spacing:3px;margin:6px 0 16px}' +
      '#gate406 h1{font-size:20px;margin:0 0 8px}#gate406 p{margin:0 0 18px;color:#cdb9bc;font-size:14.5px}' +
      '#gate406 input{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:10px;border:1px solid #5c1c26;background:#0d0709;color:#fff;font-size:16px;outline:none;text-align:center;letter-spacing:2px}' +
      '#gate406 input:focus{border-color:#ff4d5e;box-shadow:0 0 0 3px rgba(255,77,94,.25)}' +
      '#gate406 button{margin-top:12px;width:100%;padding:12px;border:0;border-radius:10px;background:#d92f45;color:#fff;font-weight:700;font-size:16px;cursor:pointer}#gate406 button:hover{background:#ef3c54}' +
      '#gate406 .g-e{min-height:20px;margin-top:10px;color:#ff6b7a;font-size:14px}#gate406 .g-f{margin-top:14px;font-size:12px;color:#7d6266}' +
      '#gate406 .g-c.shake{animation:g406s .35s}@keyframes g406s{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}</style>' +
      '<form class="g-c" novalidate><div class="g-k">406</div><div class="g-s">NOT ACCEPTABLE</div>' +
      '<h1 id="g406t">Ошибка 406 — доступ ограничен</h1>' +
      '<p>Администрация приносит извинения: сайт был взломан, вход временно закрыт. Чтобы войти, введите пароль администрации.</p>' +
      '<input type="password" id="g406p" autocomplete="off" placeholder="Пароль администрации" aria-label="Пароль администрации">' +
      '<button type="submit">Войти</button><div class="g-e" role="alert"></div>' +
      '<div class="g-f">© Администрация · код ошибки 406</div></form>';
    document.body.appendChild(box);
    var f = box.querySelector('form'), inp = box.querySelector('#g406p'), er = box.querySelector('.g-e');
    setTimeout(function () { inp.focus(); }, 50);
    f.onsubmit = function (e) {
      e.preventDefault();
      sha(inp.value.trim().toUpperCase()).then(function (h) {
        if (h !== H) { er.textContent = 'Неверный пароль'; f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); inp.select(); return; }
        try { localStorage.setItem(KEY, '1'); } catch (x) { }
        box.remove(); box = null;
        if (done) done();
      }).catch(function () { er.textContent = 'Браузер не поддерживает проверку. Откройте сайт по https.'; });
    };
  }
  ['keydown', 'keyup', 'keypress'].forEach(function (t) { window.addEventListener(t, keys, true); });
  window.Gate406 = { ok: ok, ask: ask };
  var me = document.currentScript;
  if (me && me.getAttribute('data-auto') && !ok()) {
    if (document.body) ask(); else document.addEventListener('DOMContentLoaded', function () { ask(); });
  }
})();
