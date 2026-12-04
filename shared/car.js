/* 車両イメージ（ボディタイプ×カラー）：斜め前から見た立体のイラスト
   横から見た輪郭（角は丸める）を車幅方向に押し出した小さな3Dモデルを、光の向きで面ごとに陰影をつけて描く。
   ・上の窓まわりは内側へすぼめ、前後の角も上から見て丸める
   ・タイヤはホイールハウスの奥に入り、アルミホイールは5つ穴
   ・ガラスは水色のグラデーション＋映り込み */
(function(){
// 輪郭：前下 → 前 → ボンネット → [g]フロントガラス → 屋根 → 後ろ（[l, h, 角の丸み, 'g'=次の面はガラス]）
const SHAPES = {
  compact: { L:170, W:92, sill:12, r:19, wheels:[33,137], ci:9, win:2,
    top:[[0,16,4],[-1,30,10],[4,43,14],[46,49,18,'g'],[84,81,20],[144,80,18],[166,58,12],[170,22,6]] },
  kei:     { L:146, W:84, sill:12, r:16, wheels:[28,118], ci:7, win:2,
    top:[[0,16,4],[-1,30,8],[3,42,12],[28,47,12,'g'],[56,90,16],[139,90,14],[145,58,10],[146,20,5]] },
  sedan:   { L:186, W:92, sill:12, r:19, wheels:[38,152], ci:10, win:2, sedan:true,
    top:[[0,16,4],[-1,30,8],[3,42,14],[58,47,18,'g'],[94,79,20],[134,79,20,'g'],[162,52,12],[182,50,10],[186,24,6]] },
  suv:     { L:182, W:98, sill:18, r:23, wheels:[37,148], ci:9, win:3,
    top:[[0,22,5],[-1,40,10],[3,55,14],[46,60,16,'g'],[80,95,18],[170,94,14],[181,64,10],[182,26,6]] },
  minivan: { L:190, W:96, sill:13, r:20, wheels:[36,156], ci:8, win:3,
    top:[[0,17,4],[-1,32,10],[3,46,14],[34,51,16,'g'],[78,97,20],[181,96,16],[189,58,10],[190,22,6]] },
  van:     { L:190, W:96, sill:14, r:20, wheels:[34,158], ci:4, win:4,
    top:[[0,18,4],[-1,34,8],[2,50,10],[10,56,8,'g'],[25,101,12],[187,101,10],[190,60,6],[190,22,4]] },
};
SHAPES.other = SHAPES.sedan;

/* ---------- 投影・光 ---------- */
const P = (l, w, h) => [l - 0.72*w, -0.42*l - 0.38*w - h];
const VIEW = [-0.511, -0.71, 0.484];                 // 見ている向き（面がこちらを向いているか）
const LIGHT = [-0.287, -0.493, 0.821];               // 左前の上から当たる光
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const f1 = (n) => n.toFixed(1);
const pstr = (list) => list.map(p => f1(p[0]) + ',' + f1(p[1])).join(' ');
function hex2rgb(h){ const n = parseInt(h.slice(1), 16); return [(n>>16)&255, (n>>8)&255, n&255]; }
function rgb2hex(c){ return '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
function mix(a, b, t){ const x = hex2rgb(a), y = hex2rgb(b); return rgb2hex(x.map((v, i) => v + (y[i] - v) * t)); }
function lum(hex){ const [r,g,b] = hex2rgb(hex); return 0.299*r + 0.587*g + 0.114*b; }
// 明るさ b（0.35〜1）→ 色。暗い側は紺へ、明るい側は白へ寄せる
function lit(base, b, bias){
  const t = b + (bias || 0), dark = mix(base, '#0f1834', 0.55);
  return t < 0.62 ? mix(dark, base, Math.max(0, (t - 0.35) / 0.27)) : mix(base, '#ffffff', Math.min(0.75, (t - 0.62) / 0.38 * 0.65));
}
const bright = (n) => 0.35 + 0.65 * Math.max(0, dot(n, LIGHT));

/* ---------- 輪郭を丸めて点列にする ---------- */
function rounded(ctrl){
  const out = [];
  ctrl.forEach((c, i) => {
    const p = [c[0], c[1]], prev = ctrl[i-1], next = ctrl[i+1];
    const kIn = prev ? (prev[3] || 'body') : 'body', kOut = c[3] || 'body';
    if (!prev || !next || !c[2]){ out.push({ l: p[0], h: p[1], k: kOut }); return; }
    const d1 = Math.hypot(prev[0]-p[0], prev[1]-p[1]), d2 = Math.hypot(next[0]-p[0], next[1]-p[1]);
    const r = Math.min(c[2], d1/2, d2/2);
    const a = [p[0] + (prev[0]-p[0])/d1*r, p[1] + (prev[1]-p[1])/d1*r], b = [p[0] + (next[0]-p[0])/d2*r, p[1] + (next[1]-p[1])/d2*r];
    const N = 6;
    for (let s = 0; s <= N; s++){
      const t = s / N, u = 1 - t;
      out.push({ l: u*u*a[0] + 2*u*t*p[0] + t*t*b[0], h: u*u*a[1] + 2*u*t*p[1] + t*t*b[1], k: t < 0.5 ? kIn : kOut });
    }
  });
  return out;
}

let seq = 0;
function svg(type, hex, opts){
  opts = opts || {};
  const s = SHAPES[type] || SHAPES.other;
  const base = hex || '#9aa3b5';
  const bias = lum(base) > 200 ? -0.14 : lum(base) < 60 ? 0.08 : 0;   // 白は陰を強め、黒は少し明るく
  const id = 'cv' + (++seq);
  const { L, W, sill, r, ci, top } = s;
  const roofH = Math.max(...top.map(c => c[1]));
  const hoodEnd = top[3];
  const rearTop = s.sedan ? top[top.length - 3] : top[top.length - 2];
  const beltF = hoodEnd[1], beltR = rearTop[1] - 2;
  const belt = (l) => l <= hoodEnd[0] ? beltF : beltF + (beltR - beltF) * (l - hoodEnd[0]) / (L - hoodEnd[0]);
  // 車幅方向の内側への寄り（窓まわりのすぼまり＋前後の角の丸み）
  const inset = (l, h) => {
    const t = Math.max(0, Math.min(1, (h - belt(l)) / (roofH - belt(l) || 1)));
    const k = 14, e = l < k ? Math.pow((k - l) / k, 2) * 8 : l > L - k ? Math.pow((l - (L - k)) / k, 2) * 8 : 0;
    return ci * t + e;
  };
  const near = (p) => P(p.l, inset(p.l, p.h), p.h), far = (p) => P(p.l, W - inset(p.l, p.h), p.h);

  // 上側の輪郭（見える面）と、下側（ホイールハウスの切り欠き）
  const upper = rounded(top);
  const under = [];
  under.push({ l: L - 6, h: sill, k: 'under' });
  [s.wheels[1], s.wheels[0]].forEach(wl => {
    const R = r + 4, th0 = Math.asin(Math.max(-1, Math.min(1, (sill - r) / R)));
    for (let i = 0; i <= 14; i++){ const th = th0 + (Math.PI - 2*th0) * i / 14; under.push({ l: wl + R*Math.cos(th), h: r + R*Math.sin(th), k: 'under' }); }
  });
  under.push({ l: 4, h: sill, k: 'under' });
  const loop = upper.concat(under);

  // 上面・正面（こちらを向いている面だけ）。続いている帯はひとつの面にまとめ、明るさはグラデーションでなめらかにつなぐ
  const groups = [];
  for (let i = 0; i < upper.length - 1; i++){
    const a = upper[i], b = upper[i+1];
    const dl = b.l - a.l, dh = b.h - a.h, len = Math.hypot(dl, dh); if (len < 0.01) continue;
    const n = [-dh/len, 0, dl/len];
    if (dot(n, VIEW) <= 0.02) continue;
    const glass = a.k === 'g', col = lit(base, bright(n), bias);
    const g = groups[groups.length - 1];
    if (g && g.end === i && g.glass === glass){ g.end = i + 1; g.cols.push(col); }
    else groups.push({ start: i, end: i + 1, glass, cols: [col] });
  }
  const mid = (p) => { const a = near(p), b = far(p); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  let surf = '', surfDefs = '', glassClip = '';
  groups.sort((x, y) => (upper[y.start].l + upper[y.end].l) - (upper[x.start].l + upper[x.end].l)).forEach((g, gi) => {   // 奥（後ろ）から描く
    const chain = upper.slice(g.start, g.end + 1);
    const pts = chain.map(near).concat(chain.slice().reverse().map(far));
    const m0 = mid(chain[0]), m1 = mid(chain[chain.length - 1]), ax = [m1[0] - m0[0], m1[1] - m0[1]], al = ax[0]*ax[0] + ax[1]*ax[1];
    const gid = `${id}f${gi}`;
    let stops;
    if (g.glass) stops = `<stop offset="0" stop-color="#93acd6"/><stop offset=".55" stop-color="#bfd1ee"/><stop offset="1" stop-color="#e4edfa"/>`;
    else {
      let last = 0;
      stops = g.cols.map((c, j) => { const p = mid(chain[j]), q = mid(chain[j + 1]); const c2 = [(p[0] + q[0]) / 2 - m0[0], (p[1] + q[1]) / 2 - m0[1]];
        last = Math.max(last, al > 1 ? Math.min(1, Math.max(0, (c2[0]*ax[0] + c2[1]*ax[1]) / al)) : 0); return `<stop offset="${last.toFixed(3)}" stop-color="${c}"/>`; }).join('');
    }
    surfDefs += `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${f1(m0[0])}" y1="${f1(m0[1])}" x2="${f1(m1[0])}" y2="${f1(m1[1])}">${stops}</linearGradient>`;
    const fill = al > 1 ? `url(#${gid})` : g.cols[0];
    surf += `<polygon points="${pstr(pts)}" fill="${fill}" stroke="${g.glass ? '#93acd6' : g.cols[0]}" stroke-width=".6" stroke-linejoin="round"/>`;
    if (g.glass) glassClip += `<polygon points="${pstr(pts)}"/>`;
  });
  // フロントガラスの映り込み
  const wsA = P(hoodEnd[0] + 4, W * 0.5, hoodEnd[1] + 4), wsB = P(top[4][0] - 4, W * 0.5, top[4][1] - 4);
  const wsRefl = glassClip ? `<g clip-path="url(#${id}gc)"><polygon points="${pstr([[wsA[0] - 30, wsA[1] + 6], [wsA[0] - 12, wsA[1] + 6], [wsB[0] + 10, wsB[1] - 10], [wsB[0] - 8, wsB[1] - 10]])}" fill="#fff" opacity=".42"/><polygon points="${pstr([[wsA[0] - 4, wsA[1] + 6], [wsA[0] + 2, wsA[1] + 6], [wsB[0] + 24, wsB[1] - 10], [wsB[0] + 18, wsB[1] - 10]])}" fill="#fff" opacity=".3"/></g>` : '';

  // 横の窓：ベルトラインより上の輪郭を内側へ寄せ、柱で区切る
  const i0 = upper.findIndex(p => p.l >= hoodEnd[0] + 2);
  const gh = upper.filter((p, i) => i >= i0 && p.l <= rearTop[0] + (s.sedan ? 0 : 2) && p.h > belt(p.l) + 5);
  let wins = '', winClip = '';
  if (gh.length > 2){
    const lMin = gh[0].l, lMax = gh[gh.length-1].l;
    const poly = gh.map(p => ({ l: p.l, h: p.h })).concat([{ l: lMax, h: belt(lMax) + 3 }, { l: lMin, h: belt(lMin) + 3 }]);
    const shrunk = offset(poly, 3.2);
    const n = s.win, pillar = n > 2 ? 5 : 6, span = (lMax - lMin) / n;
    for (let k = 0; k < n; k++){
      const a = lMin + span * k + (k ? pillar/2 : 0), b = lMin + span * (k + 1) - (k < n - 1 ? pillar/2 : 0);
      const piece = clipL(shrunk, a, b); if (piece.length < 3) continue;
      const d = 'M' + piece.map(p => { const q = P(p.l, inset(p.l, p.h) - 0.3, p.h); return f1(q[0]) + ',' + f1(q[1]); }).join(' L') + 'Z';
      wins += `<path d="${d}" fill="url(#${id}w)" stroke="${mix(base, '#0f1834', 0.35)}" stroke-width="1" stroke-linejoin="round"/>`;
      winClip += `<path d="${d}"/>`;
    }
  }
  // 窓の映り込み（斜めの白い帯）
  const gb = P(hoodEnd[0] + 30, 0, roofH - 6);
  const refl = winClip ? `<g clip-path="url(#${id}c)"><polygon points="${pstr([[gb[0]-6, gb[1]-40], [gb[0]+12, gb[1]-40], [gb[0]-20, gb[1]+50], [gb[0]-38, gb[1]+50]])}" fill="#fff" opacity=".45"/><polygon points="${pstr([[gb[0]+22, gb[1]-40], [gb[0]+28, gb[1]-40], [gb[0]-4, gb[1]+50], [gb[0]-10, gb[1]+50]])}" fill="#fff" opacity=".35"/></g>` : '';

  // 側面
  const side = loop.map(near);
  const sideTopY = Math.min(...side.map(p => p[1])), sideBotY = Math.max(...side.map(p => p[1]));
  const sideCol = (b) => lit(base, b, bias);
  // ドアの線・取っ手
  const doorL = hoodEnd[0] + (rearTop[0] - hoodEnd[0]) * (s.win > 2 ? 0.36 : 0.5);
  const door = `<polyline points="${pstr([P(doorL, inset(doorL, belt(doorL) + 6), belt(doorL) + 6), P(doorL, 0, belt(doorL)), P(doorL, 0, sill + 3)])}" fill="none" stroke="${mix(base, '#0f1834', 0.45)}" stroke-opacity=".55" stroke-width="1"/>`;
  const handle = (l) => `<polygon points="${pstr([P(l, -0.2, belt(l) - 6), P(l + 9, -0.2, belt(l + 9) - 6), P(l + 9, -0.2, belt(l + 9) - 4), P(l, -0.2, belt(l) - 4)])}" fill="${mix(base, '#0f1834', 0.4)}" opacity=".7"/>`;
  // 前後の灯火・グリル・ミラー
  const frontL = (h) => { for (let i = 0; i < upper.length - 1; i++){ const a = upper[i], b = upper[i+1]; if ((a.h - h) * (b.h - h) <= 0 && a.h !== b.h) return a.l + (b.l - a.l) * (h - a.h) / (b.h - a.h); } return 0; };
  const hlH0 = beltF - 9, hlH1 = beltF - 4;
  const hlNear = roundPath([P(frontL(hlH0) - 0.2, 6, hlH0 + 0.5), P(frontL(hlH0) - 0.2, 24, hlH0 + 3), P(frontL(hlH1) - 0.2, 24, hlH1), P(frontL(hlH1) - 0.2, 6, hlH1)], 2);
  const hlFar = roundPath([P(frontL(hlH0) - 0.2, W - 24, hlH0 + 3), P(frontL(hlH0) - 0.2, W - 6, hlH0 + 0.5), P(frontL(hlH1) - 0.2, W - 6, hlH1), P(frontL(hlH1) - 0.2, W - 24, hlH1)], 2);
  const hlSide = roundPath([P(frontL(hlH0) + 1.5, inset(4, hlH0) - 0.2, hlH0), P(frontL(hlH0) + 15, inset(15, hlH0) - 0.2, hlH0 + 2), P(frontL(hlH1) + 10, inset(10, hlH1) - 0.2, hlH1), P(frontL(hlH1) + 1.5, inset(2, hlH1) - 0.2, hlH1)], 2);
  const grH0 = sill + 5, grH1 = sill + 13;
  const grille = roundPath([P(frontL(grH0) - 0.2, W*0.3, grH0), P(frontL(grH0) - 0.2, W*0.7, grH0), P(frontL(grH1) - 0.2, W*0.68, grH1), P(frontL(grH1) - 0.2, W*0.32, grH1)], 3);
  const rearL = (h) => { for (let i = upper.length - 1; i > 0; i--){ const a = upper[i], b = upper[i-1]; if ((a.h - h) * (b.h - h) <= 0 && a.h !== b.h) return a.l + (b.l - a.l) * (h - a.h) / (b.h - a.h); } return L; };
  const tlH0 = beltR - 13, tlH1 = beltR - 4;
  const tail = roundPath([P(rearL(tlH0) - 11, inset(L - 11, tlH0) - 0.2, tlH0), P(rearL(tlH0) - 0.5, inset(L, tlH0) - 0.2, tlH0), P(rearL(tlH1) - 0.5, inset(L, tlH1) - 0.2, tlH1), P(rearL(tlH1) - 9, inset(L - 9, tlH1) - 0.2, tlH1)], 2);
  const mb = hoodEnd[0] + 4, mh = beltF + 2;
  const mirror = roundPath([P(mb, inset(mb, mh) - 0.5, mh), P(mb + 10, -7, mh + 1), P(mb + 11, -7, mh + 8), P(mb + 2, inset(mb, mh + 7) - 0.5, mh + 7)], 3);

  // タイヤ（側面の平面に描く）。奥の2本は下だけ見える
  const wheel = (wl, w, isNear) => {
    const [x, y] = P(wl, w, 0), m = `matrix(1,-0.42,0,-1,${f1(x)},${f1(y)})`;
    if (!isNear) return `<g transform="${m}"><circle cx="0" cy="${r}" r="${r}" fill="#161b27"/></g>`;
    const [ox, oy] = [0.72 * 3, 0.38 * 3];      // 手前に少し出して厚みを見せる
    const holes = [0,1,2,3,4].map(k => { const a = -Math.PI/2 + k * 2*Math.PI/5, rr = r * 0.36, cx = Math.cos(a)*rr, cy = r + Math.sin(a)*rr; return `<ellipse cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(r*0.12)}" ry="${f1(r*0.17)}" transform="rotate(${f1(a*180/Math.PI + 90)} ${f1(cx)} ${f1(cy)})" fill="#5d6677"/>`; }).join('');
    return `<g transform="${m}"><circle cx="0" cy="${r}" r="${r}" fill="#1d2230"/></g>
      <g transform="matrix(1,-0.42,0,-1,${f1(x + ox)},${f1(y + oy)})"><circle cx="0" cy="${r}" r="${r}" fill="url(#${id}t)"/><circle cx="0" cy="${r}" r="${f1(r*0.62)}" fill="url(#${id}m)"/>${holes}<circle cx="0" cy="${r}" r="${f1(r*0.16)}" fill="#9aa3b2"/><circle cx="0" cy="${r}" r="${f1(r*0.62)}" fill="none" stroke="#8792a5" stroke-width=".8"/></g>`;
  };
  const well = (wl) => {
    const R = r + 4, th0 = Math.asin(Math.max(-1, Math.min(1, (sill - r) / R)));
    const pts = []; for (let i = 0; i <= 16; i++){ const th = th0 + (Math.PI - 2*th0) * i / 16; pts.push(P(wl + R*Math.cos(th), 6, r + R*Math.sin(th))); }
    return `<polygon points="${pstr(pts)}" fill="${mix(base, '#0b1122', 0.82)}"/>`;
  };

  // 大きさ（はみ出さないように全部の点から求める）
  const all = side.concat(loop.map(far), [P(0, 0, 0), P(L, 0, 0), P(0, W, 0), P(L, W, 0), P(s.wheels[0] + 4, -4, -2), P(s.wheels[1] + 4, -4, -2), P(mb + 11, -8, mh + 8)]);
  const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const pad = 10, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad + 8;
  const foot = [P(6, 2, 0), P(L - 4, 2, 0), P(L - 4, W - 2, 0), P(6, W - 2, 0)];
  const bodyDark = mix(base, '#0f1834', 0.5);

  return `<svg viewBox="${f1(x0)} ${f1(y0)} ${f1(x1 - x0)} ${f1(y1 - y0)}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${opts.label || '車両イメージ'}" style="overflow:visible">
<defs>
  <linearGradient id="${id}s" gradientUnits="userSpaceOnUse" x1="0" y1="${f1(sideTopY)}" x2="0" y2="${f1(sideBotY)}"><stop offset="0" stop-color="${sideCol(0.8)}"/><stop offset=".45" stop-color="${sideCol(0.7)}"/><stop offset=".62" stop-color="${sideCol(0.6)}"/><stop offset="1" stop-color="${sideCol(0.44)}"/></linearGradient>
  <linearGradient id="${id}w" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stop-color="#eef4fd"/><stop offset=".5" stop-color="#c2d4ee"/><stop offset="1" stop-color="#8ea6cf"/></linearGradient>
  <radialGradient id="${id}t" cx=".45" cy=".4" r=".7"><stop offset=".6" stop-color="#2a3142"/><stop offset="1" stop-color="#141824"/></radialGradient>
  <radialGradient id="${id}m" cx=".38" cy=".35" r=".8"><stop offset="0" stop-color="#f4f6fa"/><stop offset=".7" stop-color="#c9d0dc"/><stop offset="1" stop-color="#a3adbf"/></radialGradient>
  <filter id="${id}b" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="6"/></filter>
  <filter id="${id}b2" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="2.2"/></filter>
  ${winClip ? `<clipPath id="${id}c">${winClip}</clipPath>` : ''}${glassClip ? `<clipPath id="${id}gc">${glassClip}</clipPath>` : ''}${surfDefs}
  <linearGradient id="${id}h" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#e6edf8"/><stop offset="1" stop-color="#a9bad6"/></linearGradient>
</defs>
<polygon points="${pstr(foot)}" fill="#17244a" opacity=".3" filter="url(#${id}b)"/>
<polygon points="${pstr(foot)}" fill="#17244a" opacity=".16" filter="url(#${id}b2)"/>
${wheel(s.wheels[0], W - inset(s.wheels[0], r) - 6, false)}${wheel(s.wheels[1], W - inset(s.wheels[1], r) - 6, false)}
${surf}${wsRefl}
<path d="M${pstr(side).replace(/ /g, ' L')}Z" fill="url(#${id}s)"/>
<polyline points="${pstr(side.slice(0, upper.length))}" fill="none" stroke="#fff" stroke-opacity="${lum(base) > 200 ? .95 : .55}" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"/>
<polyline points="${pstr([P(6, 0, beltF - 15), P(L * 0.6, 0, belt(L * 0.6) - 13), P(L - 6, 0, beltR - 15)])}" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3" stroke-linecap="round" filter="url(#${id}b2)"/>
${wins}${refl}${door}${handle(doorL + 6)}${s.win > 2 ? handle(doorL - 26) : handle(hoodEnd[0] + 10)}
<path d="${grille}" fill="${bodyDark}" opacity=".75"/>
<path d="${hlFar}" fill="url(#${id}h)" stroke="${bodyDark}" stroke-opacity=".55" stroke-width="1.1"/>
<path d="${hlNear}" fill="url(#${id}h)" stroke="${bodyDark}" stroke-opacity=".55" stroke-width="1.1"/><path d="${hlSide}" fill="url(#${id}h)" stroke="${bodyDark}" stroke-opacity=".45" stroke-width=".9"/>
<path d="${tail}" fill="#e5484d"/>
<path d="${mirror}" fill="${lit(base, 0.62, bias)}" stroke="${bodyDark}" stroke-opacity=".3" stroke-width=".6"/>
${well(s.wheels[0])}${well(s.wheels[1])}
${wheel(s.wheels[0], 3, true)}${wheel(s.wheels[1], 3, true)}
</svg>`;
}
/* 多角形を内側へ d だけ寄せる（窓の枠） */
function offset(poly, d){
  const n = poly.length, area = poly.reduce((s, p, i) => { const q = poly[(i+1) % n]; return s + p.l*q.h - q.l*p.h; }, 0), sgn = area > 0 ? 1 : -1;
  return poly.map((p, i) => {
    const a = poly[(i - 1 + n) % n], b = poly[(i + 1) % n];
    const e1 = norm([p.l - a.l, p.h - a.h]), e2 = norm([b.l - p.l, b.h - p.h]);
    const n1 = [-e1[1]*sgn, e1[0]*sgn], n2 = [-e2[1]*sgn, e2[0]*sgn];
    const m = norm([n1[0] + n2[0], n1[1] + n2[1]]), c = Math.max(0.35, m[0]*n1[0] + m[1]*n1[1]);
    return { l: p.l + m[0] * d / c, h: p.h + m[1] * d / c };
  });
}
function norm(v){ const l = Math.hypot(v[0], v[1]) || 1; return [v[0]/l, v[1]/l]; }
/* l の範囲で多角形を切り取る */
function clipL(poly, a, b){
  const cut = (pts, inside, at) => { const out = []; for (let i = 0; i < pts.length; i++){ const p = pts[i], q = pts[(i+1) % pts.length], pi = inside(p), qi = inside(q);
    if (pi) out.push(p); if (pi !== qi){ const t = (at - p.l) / (q.l - p.l); out.push({ l: at, h: p.h + (q.h - p.h) * t }); } } return out; };
  return cut(cut(poly, p => p.l >= a, a), p => p.l <= b, b);
}
/* 画面上の点列の角を丸めたパス */
function roundPath(pts, r){
  const n = pts.length; let d = '';
  for (let i = 0; i < n; i++){
    const p = pts[i], a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const d1 = Math.hypot(a[0]-p[0], a[1]-p[1]) || 1, d2 = Math.hypot(b[0]-p[0], b[1]-p[1]) || 1, rr = Math.min(r, d1/2, d2/2);
    const s = [p[0] + (a[0]-p[0])/d1*rr, p[1] + (a[1]-p[1])/d1*rr], e = [p[0] + (b[0]-p[0])/d2*rr, p[1] + (b[1]-p[1])/d2*rr];
    d += (i ? ' L' : 'M') + f1(s[0]) + ',' + f1(s[1]) + ' Q' + f1(p[0]) + ',' + f1(p[1]) + ' ' + f1(e[0]) + ',' + f1(e[1]);
  }
  return d + 'Z';
}

// 小さい選択用アイコン（線画・横から）
const ICONS = {
  kei:'M30 78V58q2-9 14-10l14-2 12-26q4-6 16-6h88q12 0 14 12l4 32v20q0 4-6 4H36q-6 0-6-4z',
  compact:'M16 78V62q3-10 20-12l26-2 22-20q6-4 18-4h62q14 0 20 10l16 22q4 6 4 14v8q0 4-6 4H22q-6 0-6-4z',
  sedan:'M12 78V64q4-9 24-11l34-3 22-17q6-4 18-4h42q14 0 22 7l20 15 26 4q10 2 12 10v13q0 4-6 4H18q-6 0-6-4z',
  suv:'M14 78V60q2-10 20-12l24-2 18-20q4-4 16-4h88q10 0 14 6l16 20 12 4q6 2 6 10v16q0 4-6 4H20q-6 0-6-4z',
  minivan:'M12 78V58q2-10 18-14l26-20q6-6 18-6h122q18 0 24 12l8 22v26q0 4-6 4H18q-6 0-6-4z',
  van:'M14 78V40q0-16 16-22l14-4h166q16 0 16 16v48q0 4-6 4H20q-6 0-6-4z',
};
const ICON_WHEELS = { kei:[[62,80,15],[166,80,15]], compact:[[56,80,15],[172,80,15]], sedan:[[58,80,15],[190,80,15]], suv:[[60,80,17],[184,80,17]], minivan:[[56,80,16],[188,80,16]], van:[[56,80,16],[188,80,16]] };
function icon(type){
  const k = ICONS[type] ? type : 'sedan';
  return `<svg viewBox="0 0 240 100" aria-hidden="true"><path d="${ICONS[k]}" fill="currentColor" opacity=".16" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>${ICON_WHEELS[k].map(([x,y,r])=>`<circle cx="${x}" cy="${y}" r="${r}" fill="var(--white)" stroke="currentColor" stroke-width="5"/>`).join('')}</svg>`;
}
window.TCar = { svg, icon };
})();
