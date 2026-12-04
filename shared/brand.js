/* ブランド（T2 長め・細身）。マーク＝奥へ続くテールランプの帰り道。
   色：夜の紺 #17244A ／灯りのオレンジ #FF6A00 */
(function(){
const NAVY = '#17244A', ORANGE = '#FF6A00', SLATE = '#A6B0C9';
let seq = 0;
const BACK = '<g opacity=".82"><rect x="158" y="261" width="73" height="30" rx="15"/><rect x="245" y="261" width="73" height="30" rx="15"/></g><g opacity=".66"><rect x="266" y="179" width="55" height="24" rx="12"/><rect x="325" y="179" width="55" height="24" rx="12"/></g><g opacity=".52"><rect x="364" y="110" width="80" height="19" rx="9.5"/></g>';
const FRONT = '<rect x="62" y="351" width="90" height="36" rx="18"/><rect x="180" y="351" width="90" height="36" rx="18"/>';
// マーク本体（512座標）。glow=手前2灯のにじみ（暗い背景用）
function markBody(glow, color){
  const c = color || ORANGE, id = 'tg' + (++seq);
  return (glow ? `<defs><filter id="${id}" x="-170%" y="-170%" width="440%" height="440%"><feGaussianBlur stdDeviation="18"/></filter></defs>` : '')
    + `<g fill="${c}">${BACK}</g>` + (glow ? `<g filter="url(#${id})" fill="${c}" opacity=".9">${FRONT}</g>` : '') + `<g fill="${c}">${FRONT}</g>`;
}
// マーク単体（余白を詰めた viewBox）
function mark(opts){
  opts = opts || {};
  return `<svg class="${opts.cls || 'brand-mark'}" viewBox="40 80 430 330" role="img" aria-label="${opts.label || 'タダイマ'}"${opts.size ? ` width="${opts.size}"` : ''}>${markBody(opts.glow, opts.color)}</svg>`;
}
// ロゴタイプ付き（横組み）。theme: 'light'（白地）/'dark'（紺地）
function lockup(opts){
  opts = opts || {};
  const dark = opts.theme === 'dark';
  const txt = dark ? '#FFFFFF' : NAVY;
  const sub = dark ? SLATE : '#56617A';
  const h = opts.tagline ? 260 : 220;
  return `<svg class="${opts.cls || 'brand-lockup'}" viewBox="0 0 ${opts.tagline ? 900 : 860} ${h}" role="img" aria-label="TADAIMA${opts.tagline ? ' 帰り道を、まっすぐに。' : ''}">
    <g transform="translate(14,${opts.tagline ? 20 : 2}) scale(0.43)">${markBody(dark, ORANGE)}</g>
    <text x="262" y="${opts.tagline ? 128 : 150}" font-family="'Helvetica Neue','Hiragino Sans','Noto Sans JP',Arial,sans-serif" font-size="${opts.tagline ? 72 : 96}" font-weight="300" letter-spacing="${opts.tagline ? 17 : 20}" fill="${txt}">TADAIMA</text>
    ${opts.tagline ? `<text x="268" y="186" font-family="'Hiragino Sans','Noto Sans JP',sans-serif" font-size="22" font-weight="300" letter-spacing="9" fill="${sub}">帰り道を、まっすぐに。</text>` : ''}
  </svg>`;
}
window.TBrand = { mark, lockup, markBody, NAVY, ORANGE };
})();
