/* 共通UI: 誤操作ガード・独自ダイアログ・トースト・アイコン
   操作系要件定義（酔った利用者前提）を1か所で実装し、個別のボタンでは実装しない */
(function(){
const LONG_MS = 500, DOUBLE_MS = 300;
let down = null; const lastClick = new WeakMap();
// 長押し（500ms以上）は無反応。ボタン外で離した場合はブラウザがclickを出さない
document.addEventListener('pointerdown', e => { down = { t: performance.now(), el: e.target }; }, true);
document.addEventListener('click', e => {
  const el = e.target.closest('button,[data-act],a,.chip,.tile');
  if (!el) return;
  const t = performance.now();
  const pressed = down; down = null;
  if (e.detail !== 0 && pressed && t - pressed.t > LONG_MS && !el.closest('[data-allow-long]')){ e.preventDefault(); e.stopImmediatePropagation(); return; }
  const prev = lastClick.get(el);
  if (prev && t - prev < DOUBLE_MS){ e.preventDefault(); e.stopImmediatePropagation(); return; } // ダブルタップ＝1回
  lastClick.set(el, t);
}, true);
document.addEventListener('contextmenu', e => { if (!e.target.closest('.copyable')) e.preventDefault(); });
document.addEventListener('dblclick', e => e.preventDefault());
document.addEventListener('gesturestart', e => { if (!e.target.closest('.leaflet-container')) e.preventDefault(); });

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

/* 送信系ボタン：押した瞬間に無効化し、応答まで戻さない。冪等キーは成功するまで同じものを使い回す */
async function submit(btn, fn){
  if (!btn || btn.classList.contains('is-busy')) return;
  const key = btn.dataset.idem || (btn.dataset.idem = T.uid('idem'));
  btn.classList.add('is-busy'); btn.setAttribute('aria-busy', 'true'); btn.setAttribute('aria-disabled','true');
  let done = false;
  const timer = setTimeout(() => { if (!done){ toast('送信できませんでした', 'もう一度お試しください'); release(); } }, 30000);
  function release(){ btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy'); btn.removeAttribute('aria-disabled'); }
  try { const r = await fn(key); done = true; delete btn.dataset.idem; return r; }
  catch(e){ console.error(e); toast('送信できませんでした', 'もう一度お試しください'); }
  finally { clearTimeout(timer); release(); }
}

/* ダイアログ（ブラウザ標準の confirm/prompt は使わない）。外側タップ＝閉じる＝何もしない */
function dialog({ title, body = '', html = '', actions = [{ label:'閉じる', value:null, kind:'ghost' }], dismissValue = null }){
  return new Promise(resolve => {
    const prevFocus = document.activeElement;
    const scrim = document.createElement('div'); scrim.className = 'scrim';
    const id = 'dlg' + Math.random().toString(36).slice(2,7);
    scrim.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="${id}">
      <h2 id="${id}">${esc(title)}</h2>${body ? `<p class="d-body">${esc(body)}</p>` : ''}${html}
      <div class="d-actions">${actions.map((a,i) => `<button type="button" class="btn btn-block btn-${a.kind||'ghost'} ${a.lg?'btn-lg':''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(scrim);
    const dlg = scrim.firstElementChild;
    const close = (v) => { scrim.remove(); document.removeEventListener('keydown', onKey, true); if (prevFocus && prevFocus.focus) prevFocus.focus(); resolve(v); };
    scrim.addEventListener('click', e => {
      if (e.target === scrim) return close(dismissValue);
      const b = e.target.closest('[data-i]'); if (!b) return;
      const a = actions[+b.dataset.i];
      if (a.collect){ const v = a.collect(dlg); if (v === false) return; return close(v); }
      close(a.value);
    });
    function onKey(e){
      if (e.key === 'Escape'){ e.preventDefault(); close(dismissValue); }
      if (e.key === 'Tab'){ const f = dlg.querySelectorAll('button,input,select,textarea,[tabindex]:not([tabindex="-1"])'); const a = f[0], z = f[f.length-1];
        if (e.shiftKey && document.activeElement === a){ e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z){ e.preventDefault(); a.focus(); } }
    }
    document.addEventListener('keydown', onKey, true);
    (dlg.querySelector('input,select,textarea') || dlg.querySelector('.d-actions button')).focus();
  });
}
function confirm2(title, body, okLabel, kind){
  return dialog({ title, body, actions: [{ label: okLabel || 'はい', value: true, kind: kind || 'primary' }, { label: 'いいえ', value: false, kind: 'ghost' }], dismissValue: false });
}

let toastBox;
function toast(text, sub, opts){
  opts = opts || {};
  if (!toastBox){ toastBox = document.createElement('div'); toastBox.className = 'toasts'; toastBox.setAttribute('role','status'); toastBox.setAttribute('aria-live','polite'); document.body.appendChild(toastBox); }
  const t = document.createElement('div'); t.className = 'toast' + (opts.sms ? ' is-sms' : '');
  t.innerHTML = (opts.sms ? `<svg class="ico" viewBox="0 0 24 24" style="color:var(--brand-mid)"><path d="M4 5h16v11H8l-4 4z"/></svg>` : '') + `<div>${esc(text)}${sub ? `<span class="t-sub">${esc(sub)}</span>` : ''}</div>`;
  toastBox.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, opts.ms || (opts.sms ? 6000 : 3200));
}

const P = {
  menu:'<path d="M4 7h16M4 12h16M4 17h16"/>', close:'<path d="M6 6l12 12M18 6L6 18"/>', back:'<path d="M15 5l-7 7 7 7"/>',
  chev:'<path d="M9 5l7 7-7 7"/>', pin:'<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  home:'<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>', phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', star:'<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>', history:'<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>', map:'<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>', building:'<path d="M5 21V4h10v17M15 9h4v12"/><path d="M8 8h4M8 12h4M8 16h4"/>',
  key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2 2M14 9l2 2"/>', flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>', search:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.01"/>', car:'<path d="M3 16v-3l2-5h14l2 5v3"/><path d="M3 16h18v2H3z"/><circle cx="7" cy="16" r="2"/><circle cx="17" cy="16" r="2"/>',
  people:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>', target:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  doc:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>', yen:'<path d="M6 4l6 8 6-8M12 12v8M8 13h8M8 16.5h8"/>', alert:'<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.01"/>',
  power:'<path d="M12 3v8"/><path d="M6.3 7a8 8 0 1 0 11.4 0"/>', gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', qr:'<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><path d="M14 14h2v2h-2zM18 14h2v2M14 18h2v2M18 18h2v2h-2"/>',
  send:'<path d="M4 12l16-8-6 16-2.5-6.5z"/>', logout:'<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', heart:'<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.5 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
};
const ico = (n, cls) => `<svg class="ico ${cls||''}" viewBox="0 0 24 24" aria-hidden="true">${P[n]||''}</svg>`;

// 迎車ピン（地図用）
const pinSvg = `<svg class="map-pin" viewBox="0 0 44 52" aria-hidden="true"><path d="M22 50s16-14.6 16-27A16 16 0 0 0 6 23c0 12.4 16 27 16 27z" fill="#17244a"/><circle cx="22" cy="22" r="7" fill="#ff6a00"/></svg>`;

window.UI = { esc, submit, dialog, confirm2, toast, ico, pinSvg };
})();
