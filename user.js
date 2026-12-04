/* 利用者画面 */
(function(){
const { esc, ico } = UI;
const D = T.D;
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);

/* ---------- 画面の状態（端末側。サーバーの状態は T.load() が正） ---------- */
const S = {
  view: 'home', back: null,
  here: { ...D.CENTER },
  flow: null,          // 依頼フローの下書き
  histId: null,
  seenEvents: {},      // 通知済みイベント
  watchId: null, rateStars: 0, rateTags: [], rateNote: '',
};
let map = null, unsub = null, tickTimer = null;

// 初回だけ、デモの利用履歴を2件この端末にひも付ける
(function seedDevice(){
  const dev = T.device.get();
  if (dev.seeded) return;
  const db = T.load();
  const done = db.requests.filter(r => r.history && r.status === 'done');
  const a = done.find(r => r.fare != null), b = done.find(r => r.fare == null && r.id !== (a && a.id));
  const p = done.find(r => r.parkingFee > 0);
  T.device.set({ seeded: true, history: [a, b, p].filter(Boolean).map(r => r.id),
    favPlaces: [{ id: 'fp1', name: '自宅', areaId: 'w-east', address: '' }], pickups: [] });
})();

/* ---------- 共通 ---------- */
const areaById = (id) => { for (const c of D.AREAS) for (const a of c.list) if (a.id === id) return { ...a, city: c.city }; return null; };
const bld = (id) => D.BUILDINGS.find(b => b.id === id);
const colorOf = (id) => D.COLORS.find(c => c.id === id) || D.COLORS[D.COLORS.length-1];
const bodyName = (id) => (D.BODY_TYPES.find(b => b.id === id) || {}).name || '';
const carLabel = (v) => v ? [v.model, colorOf(v.color).name, bodyName(v.body)].filter(Boolean).join('・') + (v.plate ? `（${v.plate}）` : '') : 'あとで乗務員に伝える';
const parkingLabel = { shop:'お店の駐車場', map:'地図で指定', tell:'乗務員に伝える' };
function shopLabel(s){ const b = bld(s.building); return `${b.name} ${s.floor} ${s.name}`; }
function liveOps(db, pickup){
  const req = { pickup, conds: (S.flow && S.flow.conds) || {} };
  return T.eligible(db, req).map(x => ({ ...T.livePos(x.car), eta: x.eta, id: x.op.id }));
}
function go(view, opts){
  if (map){ map.remove(); map = null; }
  S.view = view; Object.assign(S, opts || {});
  render(); window.scrollTo(0, 0);
  const h = app.querySelector('h1, h2'); if (h && view !== 'home'){ h.setAttribute('tabindex','-1'); h.focus({ preventScroll:true }); }
}
function topbar(title, backTo){
  return `<header class="topbar sub"><button class="icon-btn" data-act="go" data-arg="${backTo||'home'}" aria-label="戻る">${ico('back')}</button><h1>${esc(title)}</h1></header>`;
}
function activeReq(db){
  const dev = T.device.get(); if (!dev.active) return null;
  return db.requests.find(r => r.id === dev.active) || null;
}

/* ---------- ホーム ---------- */
function vHome(){
  const db = T.load();
  const ar = activeReq(db);
  const live = ar && !['done','cancelled','unmatched'].includes(ar.status);
  const ops = liveOps(db, S.here);
  const best = ops[0];
  const stLabel = ar ? ({ scheduled:`${T.hm(ar.scheduledAt || 0)}にお迎えを予約中`, searching:'代行を探しています', nominee_wait:'指名した代行の返事を待っています', nominee_declined:'指名した代行は受けられませんでした', matched:`${T.opName(db, ar.opId)}が向かっています`, key:'まもなくお車が到着します' })[ar.status] : '';
  const dev = T.device.get(); const myCar = dev.vehicles[0];
  return `
  <header class="topbar">${TBrand.lockup({ cls: "logo" })}
    <button class="hist-btn" data-act="go" data-arg="history">${ico('history')}履歴</button></header>
  ${live ? `<button class="active-card enter" data-act="go" data-arg="track"><span class="pulse"></span><span class="ac-main"><span class="ac-title">${esc(stLabel)}</span><br><span class="ac-sub">タップして進行状況を見る</span></span>${ico('chev')}</button>` : ''}
  <section class="hero light-hero">
    <p class="over">あなたと愛車を、一緒に家まで。</p>
    <h2>電話せずに、<br>代行を呼ぶ。</h2>
    <div class="hero-car" aria-hidden="true">${heroCar(myCar)}</div>
    ${best ? `<div class="eta-pill" aria-live="polite"><span class="dot"></span>近くの代行 最短<span>約<b>${best.eta}</b>分</span></div>` : `<div class="eta-pill"><span class="dot" style="background:var(--ink-muted);box-shadow:none"></span>いま受付中の代行が少なめです</div>`}
  </section>
  <div class="entries">
    <button class="btn btn-primary btn-block entry-main" data-act="start" data-arg="fast"><span>早く着く代行を探す</span><span class="arrow" aria-hidden="true">→</span></button>
    <button class="btn btn-ghost btn-block entry-sub" data-act="start" data-arg="nominate"><span>業者・お気に入りから選ぶ</span>${ico('chev')}</button>
    <div class="assure"><span>${ico('check')}会員登録不要</span><span>${ico('check')}依頼前に料金目安</span></div>
  </div>
  <div class="home-links">
    <details class="acc"><summary>はじめての方へ${ico('plus')}</summary><div class="acc-body">
      <ol class="guide-steps">
        <li><div><b>迎えに来てほしい場所とお車を選ぶ</b><span>地図のピンを合わせるだけ。お車の情報は2回目から自動で入ります。</span></div></li>
        <li><div><b>近い代行が受けてくれる</b><span>近い順に3社へ同時にお願いし、最初に受けた1社が向かいます。</span></div></li>
        <li><div><b>お店で待つだけ</b><span>到着が近づくとお知らせします。お支払いは乗務員へ直接どうぞ。</span></div></li>
      </ol></div></details>
    <details class="acc"><summary>料金・利用について${ico('plus')}</summary><div class="acc-body">
      <p>運賃は各代行会社の料金表どおりです。タダイマが運賃に上乗せすることはありません。</p>
      <p>成立した時だけ、手配料250円（税込）を運賃とは別に乗務員へお支払いください。代行会社がタダイマに代わってお預かりします。</p>
      <p>表示する金額は目安です。最終金額は代行会社が決定します。</p>
      <p>依頼から30秒以内なら、無料で取り消せます。</p></div></details>
  </div>
  <nav class="foot-links" aria-label="メニュー">
    <button data-act="go" data-arg="fav">${ico('star')}お気に入り</button><button data-act="go" data-arg="cars">${ico('car')}お車の情報</button>
    <button data-act="go" data-arg="contact">${ico('user')}連絡先</button><button data-act="go" data-arg="proxy">${ico('people')}代理で手配</button>
  </nav>
  <nav class="biz-links" aria-label="事業者の方">
    <a href="shop/?t=akari">飲食店の方（店舗配車のデモ）${ico('chev')}</a>
    <a href="op/">代行会社の方はこちら${ico('chev')}</a>
    <a href="driver/">乗務員の方はこちら${ico("chev")}</a>
    <a href="admin/">運営管理${ico('chev')}</a>
  </nav>
  <p class="foot-note">© タダイマ／株式会社ユイナス</p>`;
}
// ホームの大きな車（登録済みならお客様のお車、なければ青いコンパクトカー）
let heroArt = { k: '', svg: '' };
function heroCar(v){
  const k = v ? v.body + v.color + (v.model || '') : 'default';
  if (heroArt.k !== k) heroArt = { k, svg: TCar.pic(v || { model: 'MAZDA2', body: 'compact', color: 'blue' }) };
  return heroArt.svg;
}
function drawer(){
  const sc = document.createElement('div'); sc.className = 'drawer-scrim';
  const dr = document.createElement('nav'); dr.className = 'drawer'; dr.setAttribute('aria-label','メニュー');
  dr.innerHTML = `<div class="between" style="padding:0 0 var(--s2) var(--s3)">${TBrand.lockup({ cls: "logo-sm" })}<button class="icon-btn" data-d="close" aria-label="閉じる">${ico('close')}</button></div>
    <button class="d-item" data-d="history">${ico('history')}利用履歴</button>
    <button class="d-item" data-d="fav">${ico('star')}お気に入り（帰り先・代行会社）</button>
    <button class="d-item" data-d="cars">${ico('car')}お車の情報</button>
    <button class="d-item" data-d="contact">${ico('user')}連絡先</button>
    <hr>
    <button class="d-item" data-d="proxy">${ico('people')}自分以外の代行を手配する</button>
    <hr>
    <button class="d-item" data-d="guide">${ico('info')}はじめての方へ・料金</button>`;
  const close = () => { sc.remove(); dr.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  sc.addEventListener('click', close);
  dr.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; close(); if (b.dataset.d !== 'close') go(b.dataset.d); });
  document.addEventListener('keydown', onKey);
  document.body.append(sc, dr); dr.querySelector('.d-item').focus();
}

/* ---------- 依頼フロー ---------- */
function newFlow(mode, extra){
  const dev = T.device.get();
  const fav = dev.favPlaces[0];
  const area = fav ? areaById(fav.areaId) : null;
  return Object.assign({
    mode, step: 'pickup', nomineeId: null,
    pickup: null, pin: null, address: '', addrLoading: false, note: '', floor: null, searching: false, q: '', results: [],
    dest: area ? { areaId: area.id, label: `${area.city} ${area.name}`, km: area.km, spread: area.spread, fav: fav.name } : undefined,
    vehicle: dev.vehicles[0] || null, vehicleSkip: false, editing: !dev.vehicles.length,
    draft: { body: null, color: null, model: '', plate: '', parking: 'shop', parkingNote: '', save: true },
    conds: { mt: false, lhd: false, cashless: false },
    cars: 1,
    phone: dev.phone || '', kana: dev.kana || '', reachedConfirm: false, sent: false, scheduledAt: null,
  }, extra || {});
}
const STEPS = ['pickup', 'dest', 'car', 'confirm'];
// 指名は迎車地を決めてから会社を選ぶ（近い順に並べるため）
const orderOf = (f) => f.mode === 'nominate' ? ['pickup', 'op', 'dest', 'car', 'confirm'] : STEPS;
function stepNo(f){ const list = orderOf(f); return `${list.indexOf(f.step)+1}/${list.length}`; }

function vReq(){
  const f = S.flow;
  const tall = f.step === 'pickup' && !f.searching;
  const short = f.step === 'car' || f.step === 'confirm' || f.step === 'dest';
  const order = orderOf(f), idx = order.indexOf(f.step);
  return `<div class="req-view ${tall ? 'tall-map' : short ? 'short-map' : ''}">
    <header class="req-top"><button class="icon-btn" data-act="flowBack" aria-label="戻る">${ico('back')}</button>${TBrand.lockup({ cls: 'logo' })}
      <div class="progress" role="progressbar" aria-label="依頼の進み具合" aria-valuemin="1" aria-valuemax="${order.length}" aria-valuenow="${idx + 1}">${order.map((_, i) => `<i class="${i <= idx ? 'on' : ''}"></i>`).join('')}</div></header>
    <div class="map-wrap"><div class="map" id="map" aria-label="地図"></div>
      ${tall ? `<div class="crosshair"><span class="pin-tip" id="pinTip"></span>${UI.pinSvg}</div>` : ''}
      <div class="map-top"><div class="map-eta" id="mapEta" aria-live="polite"></div></div>
    </div>
    <section class="sheet" aria-labelledby="stepTitle"><div class="sheet-grip" aria-hidden="true"></div>
      <div class="sheet-body" id="sheetBody">${stepBody(f)}</div>
      <div class="sheet-foot" id="sheetFoot">${stepFoot(f)}</div>
    </section></div>`;
}
function stepHead(title, f){ return `<div class="step-head"><h2 id="stepTitle">${title}</h2><span class="step-no">${stepNo(f)}</span></div>`; }
function stepBody(f){
  const db = T.load();
  if (f.step === 'op'){
    const dev = T.device.get();
    const all = T.eligible(db, { pickup: f.pickup || S.here, conds: f.conds });
    const favs = all.filter(x => dev.favOps.includes(x.op.id)), rest = all.filter(x => !dev.favOps.includes(x.op.id));
    const row = (x) => `<div class="li op-li" style="padding-right:4px"><button class="li-main" style="text-align:left;display:flex;align-items:center;gap:var(--s3);min-height:56px" data-act="pickOp" data-arg="${x.op.id}" aria-pressed="${f.nomineeId === x.op.id}">
        <span class="radio-dot"></span><span style="flex:1"><span class="li-title">${esc(x.op.name)}</span><br><span class="li-sub">約${x.eta}分で到着・${(() => { const q = T.ratingOf(db, x.op.id); return q.avg ? `<span class="stars-s">★${q.avg}</span>（${q.n}件）・` : ''; })()}創業${x.op.years}年${x.op.mt ? '・MT可' : ''}${x.op.cashless ? '・キャッシュレス可' : ''}</span></span></button>
        <button class="star-btn" data-act="favOp" data-arg="${x.op.id}" aria-pressed="${dev.favOps.includes(x.op.id)}" aria-label="${esc(x.op.name)}をお気に入り">${ico('star')}</button></div>`;
    return stepHead('代行会社を選ぶ', f) + (favs.length ? `<p class="sec-title">お気に入り</p><div class="list">${favs.map(row).join('')}</div>` : '')
      + `<p class="sec-title">いま受付中（近い順）</p>${rest.length ? `<div class="list">${rest.map(row).join('')}</div>` : '<p class="muted small">受付中の会社がありません</p>'}
      <p class="hint" style="margin-top:var(--s3)">指名した会社が受けられない時は、近くの代行を探すこともできます。</p>`;
  }
  if (f.step === 'pickup'){
    const dev = T.device.get();
    const hist = dev.pickups.slice(0, 3);
    let h = stepHead('どこに迎えに行きますか？', f);
    if (f.searching){
      h += `<div class="searchbox">${ico('search')}<input class="input" id="q" type="search" placeholder="お店・ビル・住所で探す" value="${esc(f.q)}" autocomplete="off" enterkeyhint="search" aria-label="お店・ビル・住所で探す"></div>
        <div class="list" style="margin-top:var(--s3)" aria-live="polite">${(f.results || []).map((x, i) => `<button class="li" data-act="pickResult" data-arg="${i}"><span class="ico" style="color:var(--brand-mid)">${ico('pin')}</span><span class="li-main"><span class="li-title">${esc(x.name)}</span><br><span class="li-sub">${esc(x.sub)}</span></span>${x.dist != null ? `<span class="dist">${x.dist < 1 ? Math.round(x.dist*1000/10)*10 + 'm' : x.dist.toFixed(1) + 'km'}</span>` : ''}</button>`).join('')
          || `<p class="muted small" style="padding:var(--s4)">${f.q.trim() ? (f.searchLoading ? '探しています…' : '見つかりませんでした。地図を動かして場所を指定できます。') : 'お店の名前や住所を入れてください'}</p>`}</div>
        <button class="linkish" data-act="searchClose" style="margin-top:var(--s2)">${ico('back')}地図に戻る</button>`;
      return h;
    }
    const atHere = f.pin && T.km(f.pin, S.here) < 0.03;
    h += `<label class="mode-sel"><select class="select" id="modeSel" aria-label="探し方">${[['fast','早く着く代行を探す'],['nominate','業者・お気に入りから選ぶ']].map(([k,l]) => `<option value="${k}" ${f.mode === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <details class="recent" ${f.recentOpen ? 'open' : ''}><summary>${ico('chev')}お気に入り・最近の迎車場所</summary>
        ${hist.length ? `<div class="chips">${hist.map((p,i) => `<button class="chip" data-act="pickHist" data-arg="${i}">${ico('history')}${esc(p.note || p.address || p.label)}</button>`).join('')}</div>` : '<p class="muted small">呼んだ場所がここに残ります（この端末だけ）。</p>'}</details>
      <button class="addr-card" data-act="searchOpen" aria-label="迎車地を検索する"><span class="ico" style="color:var(--accent-ink)">${ico('pin')}</span><span class="addr-main"><span class="addr-lbl">迎車地（${atHere ? 'いまの現在地' : '地図のピンの位置'}）</span><span class="addr-val" aria-live="polite">${f.addrLoading ? '住所を調べています…' : esc(f.address || '地図を動かしてピンを合わせてください')}</span></span><span class="addr-go">検索${ico('chev')}</span></button>
      <button class="btn btn-soft btn-block here-btn" data-act="useHere" ${atHere ? 'disabled' : ''}>${ico('pin')}現在地を使う</button>
      <label class="field" style="margin-top:var(--s3)"><span class="label">お店の名前・目印<span class="opt">任意</span></span><input class="input" id="pnote" value="${esc(f.note)}" placeholder="例：居酒屋 灯り" maxlength="40" autocomplete="off"></label>
      <div class="field" style="margin-top:var(--s3)"><span class="label" id="flL">お店は何階ですか<span class="opt">任意</span></span>
        <div class="chips floor-chips" role="radiogroup" aria-labelledby="flL">${[['1F','1F・路面'],['2F','2F'],['3F','3F'],['4F','4F'],['5F以上','5F以上'],['unknown','わからない']].map(([k,l]) => `<button class="chip" role="radio" data-act="floor" data-arg="${k}" aria-checked="${f.floor === k}">${l}</button>`).join('')}</div>
        <span class="hint">乗務員が鍵を受け取りに、お店まで上がります。わからなければ、乗務員が電話で確かめます。</span></div>`;
    return h;
  }
  if (f.step === 'dest'){
    const dev = T.device.get();
    let h = stepHead('お帰り先', f);
    if (dev.favPlaces.length) h += `<p class="sec-title">お気に入り</p><div class="chips">${dev.favPlaces.map(p => { const a = areaById(p.areaId); return `<button class="chip" data-act="pickFav" data-arg="${p.id}" aria-pressed="${!!(f.dest && f.dest.fav === p.name)}">${ico('home')}${esc(p.name)}<span class="chip-sub">（${esc(a ? a.name.replace(/（.*）/,"") : "")}）</span></button>`; }).join('')}</div>`;
    for (const c of D.AREAS){
      h += `<p class="sec-title">${esc(c.city)}</p><div class="chips">${c.list.map(a => `<button class="chip" data-act="pickArea" data-arg="${a.id}" aria-pressed="${!!(f.dest && f.dest.areaId === a.id && !f.dest.fav)}">${esc(a.name)}</button>`).join('')}</div>`;
    }
    h += `<label class="field" style="margin-top:var(--s5)"><span class="label">町名・番地<span class="opt">任意</span></span><input class="input" id="addr" value="${esc((f.dest && f.dest.address) || '')}" placeholder="例：〇〇町2丁目" autocomplete="off" maxlength="60"><span class="hint">入れると金額の目安の幅が狭くなります。</span></label>`;
    return h;
  }
  if (f.step === 'car'){
    const dev = T.device.get();
    let h = stepHead('お車', f);
    if (!f.editing && dev.vehicles.length){
      h += `<div class="list">${dev.vehicles.map(v => `<button class="li" data-act="pickCar" data-arg="${v.id}" aria-pressed="${!!(f.vehicle && f.vehicle.id === v.id)}"><span class="radio-dot"></span><span class="car-thumb" style="width:76px">${TCar.pic(v)}</span><span class="li-main"><span class="li-title">${esc(v.model || bodyName(v.body))}</span><br><span class="li-sub">${esc(colorOf(v.color).name)}・${esc(v.plate || '番号未登録')}・${esc(parkingLabel[v.parking] || '')}</span></span></button>`).join('')}</div>
        <div style="margin-top:var(--s3)"><button class="linkish" data-act="newCar">${ico('plus')}別のお車を登録する</button></div>`;
    } else {
      h += vehicleForm(f.draft) + (dev.vehicles.length ? `<button class="linkish" data-act="cancelNewCar" style="margin-top:var(--s2)">${ico('back')}登録済みのお車から選ぶ</button>` : '');
    }
    h += `<details class="acc" style="margin-top:var(--s4);border-top:1px solid var(--line)"><summary>運転の条件<span class="row" style="gap:6px">${f.conds.mt || f.conds.lhd || f.conds.cashless ? '<span class="badge">指定あり</span>' : ''}${ico('plus')}</span></summary><div class="acc-body" style="color:var(--ink)">
      ${[['mt','MT車（マニュアル）'],['lhd','左ハンドル'],['cashless','キャッシュレスで払いたい（対応している会社に絞る）']].map(([k,l]) => `<div class="between" style="min-height:52px"><span id="c-${k}">${l}</span><button class="switch" role="switch" data-act="cond" data-arg="${k}" aria-checked="${f.conds[k]}" aria-labelledby="c-${k}"></button></div>`).join('')}
    </div></details>`;
    return h;
  }
  if (f.step === 'confirm'){
    const req = { pickup: f.pickup, dest: f.dest || { km: 6, spread: 8 }, conds: f.conds, cars: f.cars || 1 };
    const est = T.estimate(db, req, f.mode === 'nominate' ? f.nomineeId : null);
    const list = f.mode === 'nominate' ? [] : T.eligible(db, req);
    const nominee = f.nomineeId && db.operators.find(o => o.id === f.nomineeId);
    const v = f.vehicleSkip ? null : f.vehicle;
    const row = (icon, label, val, step, extra) => `<div class="sum-row">${ico(icon)}<div class="sr-main"><div class="sr-label">${label}</div><div class="sr-val">${val}</div>${extra||''}</div><button class="btn-text" data-act="toStep" data-arg="${step}">変更</button></div>`;
    let h = stepHead('この内容で呼びますか？', f);
    if (nominee) h += row('star', '代行会社', esc(nominee.name), 'op');
    h += row('pin', 'お迎え場所', esc(f.pickup.address) + (f.pickup.note ? `<div class="small muted">目印：${esc(f.pickup.note)}</div>` : '') + (f.pickup.needsCheck ? `<div class="small" style="color:var(--accent-ink);font-weight:700">${esc(f.pickup.missing || '店名・階')}が未入力のため、乗務員から確認のお電話があります</div>` : ''), 'pickup');
    h += row('home', 'お帰り先', f.dest ? esc(f.dest.label + (f.dest.address ? ' ' + f.dest.address : '')) : '乗務員に伝える', 'dest');
    h += row('car', 'お車', esc(carLabel(v)), 'car', v ? `<div class="small muted">${esc(parkingLabel[v.parking] || '')}${v.parkingNote ? '：' + esc(v.parkingNote) : ''}</div>` : '');
    h += `<div class="sum-row">${ico('people')}<div class="sr-main"><div class="sr-label" id="carsL">台数</div><div class="sr-val">${f.cars || 1}台</div>${(f.cars || 1) > 1 ? `<div class="small muted">2台目以降のお車と帰り先は、それぞれ乗務員にお伝えください。ほかの方の帰り先はアプリに表示しません。</div>` : ''}</div>
      <div class="stepper" role="group" aria-labelledby="carsL"><button class="icon-btn" data-act="cars" data-arg="-1" aria-label="1台減らす" ${(f.cars || 1) <= 1 ? 'disabled' : ''}>${ico('minus')}</button><button class="icon-btn" data-act="cars" data-arg="1" aria-label="1台増やす" ${(f.cars || 1) >= 3 ? 'disabled' : ''}>${ico('plus')}</button></div></div>`;
    h += `<div class="price" aria-live="polite"><div class="p-label">${nominee ? `${esc(nominee.name)}の運賃` : '運賃の目安（近くの代行会社の料金表から）'}${(f.cars || 1) > 1 ? '・1台あたり' : ''}</div>
      <div class="p-big">${est.single ? `${est.single.toLocaleString()}<small>円</small> <span class="badge badge-accent" style="vertical-align:middle">目安</span>` : `約${est.min.toLocaleString()}<small>〜</small>${est.max.toLocaleString()}<small>円</small>`}</div>
      <p class="p-note">最終金額は代行会社が決定します${!f.dest || !f.dest.address ? '。番地まで入れると幅が狭くなります' : ''}</p>
      <div class="p-fee"><span>手配料（成立した時だけ）</span><b class="num">${(f.cars || 1) > 1 ? `250円 × ${f.cars}台` : '250円'}</b></div>
      <p class="p-note">手配料は運賃とは別に、乗務員へお支払いください。</p></div>
      <p class="sec-title">お迎えの時間</p>
      <div class="when-row" role="radiogroup" aria-label="お迎えの時間"><button class="chip" role="radio" data-act="when" data-arg="now" aria-checked="${!f.scheduledAt}">${ico('send')}今すぐ呼ぶ</button><button class="chip" role="radio" data-act="when" data-arg="later" aria-checked="${!!f.scheduledAt}">${ico('clock')}時間を指定</button></div>
      ${f.scheduledAt ? `<label class="field" style="margin-top:var(--s2)"><span class="label">お迎えの時刻</span><select class="select" id="whenSel">${timeSlots().map(t => `<option value="${t}" ${t === f.scheduledAt ? 'selected' : ''}>${T.hm(t)}</option>`).join('')}</select><span class="hint">指定の10分前ごろから代行を探し、決まったらお知らせします。予約の取り消しは無料です。</span></label>` : ''}
      <p class="sec-title">ご連絡先</p>
      <div class="stack">
        <label class="field"><span class="label">電話番号<span class="req">必須</span></span><input class="input num" id="phone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(f.phone)}" placeholder="090-1234-5678" maxlength="13"><span class="hint">成立のお知らせをSMSでお送りします。乗務員からの連絡にも使います。</span></label>
        <label class="field"><span class="label">お名前（ひらがな）<span class="opt">任意</span></span><input class="input" id="kana" value="${esc(f.kana)}" placeholder="やまだ" autocomplete="off" maxlength="20"><span class="hint">乗務員がお声がけする時に使います。</span></label>
      </div>
      ${list.length === 0 && f.mode !== 'nominate' ? `<p class="badge badge-ng" style="margin-top:var(--s3)">条件に合う受付中の代行会社がありません</p>` : ''}`;
    return h;
  }
  return '';
}
function vehicleForm(d){
  const mt = (d.model || '').trim() ? TCar.match(d.model, d.body) : null;
  return `<div class="car-preview">${d.body || d.color || mt ? `<div class="car-img">${TCar.pic({ model: d.model, body: d.body || 'other', color: d.color || 'other' })}<span class="img-tag">イメージ</span></div>
      ${mt ? `<p class="pv-cap">${mt.exact ? '' : '似ている車：'}${esc(mt.makeName)} ${esc(mt.name)}</p>` : ''}` : `<p class="muted small" style="text-align:center;padding:var(--s4) 0">車種か、形と色を選ぶと、乗務員にこのように見えます</p>`}</div>
    <div class="stack-lg" style="margin-top:var(--s4)">
      <label class="field"><span class="label">車種<span class="opt">任意</span></span><input class="input" id="vf-model" value="${esc(d.model)}" placeholder="例：プリウス／N-BOX／ハリアー" maxlength="20" list="carModels" autocomplete="off"><span class="hint">入れると、メーカー・車種が近いイメージになります。</span>
        <datalist id="carModels">${TCar.SUGGEST.map(s => `<option value="${esc(s)}"></option>`).join('')}</datalist></label>
      <div class="field"><span class="label" id="btL">形</span><div class="body-grid" role="radiogroup" aria-labelledby="btL">${D.BODY_TYPES.map(b => `<button class="tile" role="radio" data-act="vf" data-k="body" data-arg="${b.id}" aria-checked="${d.body === b.id}">${TCar.icon(b.id)}<span>${b.name}</span></button>`).join('')}</div></div>
      <div class="field"><span class="label" id="clL">色</span><div class="color-grid" role="radiogroup" aria-labelledby="clL">${D.COLORS.map(c => `<button class="swatch" role="radio" data-act="vf" data-k="color" data-arg="${c.id}" aria-checked="${d.color === c.id}"><i style="background:${c.hex}"></i>${c.name}</button>`).join('')}</div></div>
      <label class="field"><span class="label">車両番号<span class="opt">任意</span></span><input class="input num" id="vf-plate" value="${esc(d.plate)}" inputmode="numeric" placeholder="例：12-34" maxlength="8"><span class="hint">ナンバーの大きい数字。乗務員はこの番号でお車を確かめます。</span></label>
      <div class="field"><span class="label" id="pkL">停めている場所</span><div class="chips" role="radiogroup" aria-labelledby="pkL">${Object.entries(parkingLabel).map(([k,l]) => `<button class="chip" role="radio" data-act="vf" data-k="parking" data-arg="${k}" aria-checked="${d.parking === k}">${l}</button>`).join('')}</div>
        ${d.parking !== 'tell' ? `<input class="input" id="vf-pnote" value="${esc(d.parkingNote)}" placeholder="${d.parking === 'map' ? '例：〇〇コインパーキング 3番' : '例：ビル裏の駐車場'}" maxlength="40" aria-label="駐車場所の補足">` : ''}</div>
      <div class="between"><span id="svL" class="small">この端末に保存して次回から自動で入れる</span><button class="switch" role="switch" data-act="vf" data-k="save" aria-checked="${d.save}" aria-labelledby="svL"></button></div>
    </div>`;
}
function stepFoot(f){
  const db = T.load();
  if (f.step === 'op') return `<button class="btn btn-primary btn-block btn-lg" data-act="next" ${f.nomineeId ? '' : 'disabled'}>この会社に頼む</button>`;
  if (f.step === 'pickup'){
    const ok = !!f.pin && !f.searching;
    return `<button class="btn btn-primary btn-block btn-lg" data-act="next" ${ok ? '' : 'disabled'}>次へ</button>`;
  }
  if (f.step === 'dest') return `<button class="btn btn-primary btn-block btn-lg" data-act="next" ${f.dest ? '' : 'disabled'}>次へ</button><button class="btn btn-text btn-block" data-act="skipDest">スキップ（乗務員に伝える）</button>`;
  if (f.step === 'car'){
    const dev = T.device.get();
    const ok = !f.editing && dev.vehicles.length ? !!f.vehicle : !!(f.draft.body && f.draft.color);
    return `<button class="btn btn-primary btn-block btn-lg" data-act="next" ${ok ? '' : 'disabled'}>次へ</button><button class="btn btn-text btn-block" data-act="skipCar">スキップ（乗務員に伝える）</button>`;
  }
  if (f.step === 'confirm'){
    const req = { pickup: f.pickup, conds: f.conds, cars: f.cars || 1 };
    const list = f.mode === 'nominate' ? T.eligible(db, req).filter(x => x.op.id === f.nomineeId) : T.eligible(db, req);
    const eta = list[0] && list[0].eta;
    const okPhone = /^0\d{9,10}$/.test(f.phone.replace(/-/g, ''));
    return `${eta ? `<div class="send-eta" aria-live="polite">${ico('clock')}いま呼ぶと 約<b>${eta}</b>分で到着</div>` : ''}
      <button class="btn btn-primary btn-block btn-lg" data-act="send" ${okPhone && (list.length || f.scheduledAt) ? '' : 'disabled'}>${f.scheduledAt ? `${T.hm(f.scheduledAt)}に予約する` : 'この内容で代行を呼ぶ'}</button>
      <p class="hint" style="text-align:center">${okPhone ? '呼んでから30秒は無料で取り消せます' : '電話番号を入れると呼べます'}</p>`;
  }
  return '';
}
function refreshSheet(keepScroll){
  const body = document.getElementById('sheetBody'); if (!body) return;
  const st = body.scrollTop, act = document.activeElement && document.activeElement.id;
  const caret = act && document.activeElement.selectionStart;
  body.innerHTML = stepBody(S.flow);
  document.getElementById('sheetFoot').innerHTML = stepFoot(S.flow);
  if (keepScroll) body.scrollTop = st;
  if (act){ const el = document.getElementById(act); if (el){ el.focus(); try { el.setSelectionRange(caret, caret); } catch(e){} } }
  updateMap();
}
// 予約できる時刻：15分きざみで、20分後から6時間後まで
function timeSlots(){
  const step = 15*60000, start = Math.ceil((T.now() + 20*60000) / step) * step;
  return Array.from({ length: 24 }, (_, i) => start + i * step);
}
function refreshFoot(){ const ft = document.getElementById('sheetFoot'); if (ft) ft.innerHTML = stepFoot(S.flow); }
function mountReqMap(){
  map = TMap.mount(document.getElementById('map'), { center: (S.flow.step === 'pickup' && S.flow.pin) || S.here, zoom: S.flow.step === 'pickup' ? 15 : 16 });
  // 地図を動かすとピンの位置が迎車地になり、住所を調べ直す
  map.on('moveend', () => { if (!S.flow || S.flow.step !== 'pickup') return; S.flow.pin = map.center(); lookupAddress(); });
  if (S.flow.step === 'pickup' && !S.flow.pin){ S.flow.pin = { ...S.here }; lookupAddress(); }
  updateMap(true); setTimeout(() => { if (map){ map.invalidate(); updateMap(true); } }, 80);
}
function updateMap(fit){
  if (!map || S.view !== 'req') return;
  const db = T.load(), f = S.flow;
  const p = f.step === 'pickup' ? (f.pin || S.here) : (f.pickup || S.here);
  const ops = liveOps(db, p).slice(0, 6);
  const show = f.mode === 'nominate' && f.nomineeId ? ops.filter(o => o.id === f.nomineeId) : ops;
  if (f.step !== 'pickup') map.setPickup(p); else map.setPickup(null);
  map.setCars(show.map(o => ({ ...o, label: '' })));
  if (fit && f.step !== 'pickup') map.fit([p, ...show.slice(0, 3)], 56);
  const el = document.getElementById('mapEta');
  if (el) el.innerHTML = show.length ? `<span class="dot"></span>近くに空車あり<span class="sep"></span>最短 約<b>${show[0].eta}</b>分` : '<span class="dot off"></span>受付中の代行を探しています';
  const tip = document.getElementById('pinTip');
  if (tip){ tip.textContent = show.length ? `約${show[0].eta}分で到着` : 'ここに迎えに来ます'; }
}
function setPickupFromState(){
  const f = S.flow; const c = f.pin || S.here;
  const address = f.address || '地図で指定した場所';
  // 階と店名：わからない／未入力なら、乗務員の画面に「要確認」を出して電話で確かめてもらう
  const note = f.note.trim(), fl = f.floor && f.floor !== 'unknown' ? f.floor : '';
  const missing = [!note && '店名', (!f.floor || f.floor === 'unknown') && '階'].filter(Boolean);
  const full = [note, fl].filter(Boolean).join('・');
  f.pickup = { kind:'pin', lat: c.lat, lng: c.lng, address, note: full, floor: f.floor || null, needsCheck: !note || f.floor === 'unknown', missing: missing.join('と'), label: full ? `${full}（${address}）` : address };
}
/* 住所の逆引き・場所の検索（デモは OpenStreetMap の Nominatim。本番は Google の住所・検索APIに置き換える） */
let geoTimer = null, geoSeq = 0;
function nearestLandmark(p){
  const b = D.BUILDINGS.map(x => ({ x, d: T.km(p, x) })).sort((a,b) => a.d - b.d)[0];
  return b && b.d < 0.5 ? `和歌山市 ${b.x.name}付近` : '和歌山市（地図で指定した場所）';
}
function lookupAddress(){
  const f = S.flow; if (!f || !f.pin) return;
  f.addrLoading = true; refreshSheet(true);
  clearTimeout(geoTimer);
  const my = ++geoSeq, p = f.pin;
  geoTimer = setTimeout(async () => {
    let addr = '';
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${p.lat}&lon=${p.lng}&zoom=18&accept-language=ja`, { headers: { 'Accept': 'application/json' } });
      const j = await res.json(); const a = j.address || {};
      addr = [a.city || a.town || a.county || '', a.suburb || a.quarter || a.neighbourhood || '', a.road && !a.house_number ? '' : '', a.house_number ? a.house_number + '番地' : ''].filter(Boolean).join('');
      if (!addr && j.display_name) addr = j.display_name.split(',').slice(0, 3).reverse().join('').replace(/\s/g, '');
    } catch(e){}
    if (my !== geoSeq || !S.flow) return;
    S.flow.address = addr || nearestLandmark(p); S.flow.addrLoading = false;
    if (S.view === 'req' && S.flow.step === 'pickup') refreshSheet(true);
  }, 600);
}
let searchTimer = null, modelTimer = null;
function runSearch(){
  const f = S.flow; const q = f.q.trim();
  const db = T.load();
  // まずは手元の店舗・建物から（すぐ出す）
  const local = q ? db.shops.map(s => { const b = bld(s.building); return { name: s.name, sub: `${b.name} ${s.floor}`, floor: s.floor, lat: b.lat, lng: b.lng, dist: T.km(S.here, b) / 1.3 }; })
    .concat(D.BUILDINGS.map(b => ({ name: b.name, sub: '建物', lat: b.lat, lng: b.lng, dist: T.km(S.here, b) / 1.3 })))
    .filter(x => (x.name + x.sub).includes(q)).sort((a,b) => a.dist - b.dist).slice(0, 8) : [];
  f.results = local; f.searchLoading = !!q; refreshSheet(true);
  clearTimeout(searchTimer);
  if (!q) return;
  searchTimer = setTimeout(async () => {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&countrycodes=jp&viewbox=135.10,34.30,135.30,34.15&bounded=1&limit=6&accept-language=ja`, { headers: { 'Accept': 'application/json' } });
      const list = await res.json();
      if (!S.flow || S.flow.q.trim() !== q) return;
      const more = list.map(x => ({ name: x.name || x.display_name.split(',')[0], sub: x.display_name.split(',').slice(1, 4).reverse().join('').replace(/\s/g, ''), lat: +x.lat, lng: +x.lon, dist: T.km(S.here, { lat: +x.lat, lng: +x.lon }) / 1.3 }));
      S.flow.results = local.concat(more.filter(m => !local.some(l => l.name === m.name))).slice(0, 12);
    } catch(e){}
    if (S.flow){ S.flow.searchLoading = false; if (S.view === 'req' && S.flow.searching) refreshSheet(true); }
  }, 500);
}
function nextStep(){
  const f = S.flow, dev = T.device.get();
  const order = orderOf(f);
  if (f.step === 'pickup') setPickupFromState();
  if (f.step === 'car' && !f.vehicleSkip && (f.editing || !dev.vehicles.length)){
    const d = f.draft;
    const v = { id: T.uid('car'), body: d.body, color: d.color, model: d.model.trim(), plate: d.plate.trim(), parking: d.parking, parkingNote: d.parking === 'tell' ? '' : d.parkingNote.trim() };
    if (d.save) T.device.set({ vehicles: [v, ...dev.vehicles].slice(0, 5) });
    f.vehicle = v; f.editing = false; f.vehicleSkip = false;
  }
  // 2回目以降：保存済みの情報があれば確認まで進める（主要動線3タップ以内）
  let i = order.indexOf(f.step) + 1;
  if (f.reachedConfirm) i = order.indexOf('confirm');
  else if (f.step === (f.mode === 'nominate' ? 'op' : 'pickup') && f.dest !== undefined && (f.vehicle || f.vehicleSkip)) i = order.indexOf('confirm');
  f.step = order[i];
  if (f.step === 'confirm') f.reachedConfirm = true;
  go('req');
}
async function send(btn){
  const f = S.flow;
  f.phone = (document.getElementById('phone') || {}).value || f.phone;
  f.kana = (document.getElementById('kana') || {}).value || f.kana;
  const dev = T.device.get();
  T.device.set({ phone: f.phone, kana: f.kana.trim() });
  const v = f.vehicleSkip ? null : f.vehicle;
  const input = { source: f.proxyToken ? 'proxy' : 'user', mode: f.mode, nomineeId: f.nomineeId, pickup: f.pickup, dest: f.dest || null,
    conds: f.conds, cars: f.cars || 1, vehicle: v, customer: { phone: f.phone, kana: f.kana.trim(), email: dev.email || '' }, device: dev.id, scheduledAt: f.scheduledAt || null };
  const res = await UI.submit(btn, (key) => T.api.createRequest(input, key));
  if (!res || !res.ok) return;
  f.sent = true;
  const pk = [f.pickup, ...dev.pickups.filter(p => p.label !== f.pickup.label)].slice(0, 5);
  T.device.set({ active: res.id, pickups: pk, history: [res.id, ...T.device.get().history] });
  if (f.proxyToken) invites.update(f.proxyToken, { reqId: res.id, status: 'sent' });
  S.flow = null;
  go('track');
}
// 依頼画面まで来て送らずに離れた（不成立の記録）
function recordAbandon(){
  const f = S.flow;
  if (!f || f.sent || !f.reachedConfirm) return;
  f.sent = true;
  T.api.logAbandon({ pickup: f.pickup, dest: f.dest, conds: f.conds });
}
window.addEventListener('pagehide', recordAbandon);

/* ---------- 進行状況 ---------- */
function vTrack(){
  const t = trackParts();
  if (!t) return `${topbar('ご依頼')}<div class="empty">${ico('car')}進行中のご依頼はありません</div>`;
  const { r, body, showMap } = t;
  if (!showMap) return `${topbar('ご依頼', 'home')}<div class="page">${body}</div>`;
  return `<div class="req-view"><div class="map-wrap"><div class="map" id="map" aria-label="地図"></div><div class="map-top"><button class="fab" data-act="go" data-arg="home" aria-label="ホームへ">${ico('home')}</button><span class="map-eta">${ico('pin')}<span style="max-width:52vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.pickup.label)}</span></span></div></div>
    <section class="sheet" aria-label="進行状況"><div class="sheet-grip" aria-hidden="true"></div><div class="sheet-body" id="trackBody">${body}</div></section></div>`;
}
// 家族など、共有リンク（?watch=依頼ID）で開いた人向けの見るだけの画面
function vWatch(){
  const db = T.load(); const r = db.requests.find(x => x.id === S.watchId);
  if (!r) return `${topbar('進行状況')}<div class="empty">${ico('car')}このリンクのご依頼は見つかりません</div>`;
  const { body, showMap } = trackParts(r, true);
  const head = `<div class="watch-bar">${TBrand.lockup({ cls: 'logo' })}<span>${esc(r.customer.kana ? r.customer.kana + 'さん' : 'ご家族')}の代行の進行状況</span></div>`;
  if (!showMap) return `${head}<div class="page">${body}</div>`;
  return `<div class="req-view"><div class="map-wrap"><div class="map" id="map" aria-label="地図"></div><div class="map-top"><span class="map-eta">${ico('pin')}<span style="max-width:60vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.pickup.label)}</span></span></div></div>
    <section class="sheet" aria-label="進行状況"><div class="sheet-grip" aria-hidden="true"></div><div class="sheet-body" id="trackBody">${head}${body}</div></section></div>`;
}
const curReq = (db) => S.view === 'watch' ? db.requests.find(x => x.id === S.watchId) : activeReq(db);
function trackParts(rIn, readonly){
  const db = T.load();
  const r = rIn || activeReq(db);
  if (!r) return null;
  const op = r.opId && db.operators.find(o => o.id === r.opId);
  const showMap = ['scheduled','searching','nominee_wait','matched'].includes(r.status);
  let body = '';
  if (r.status === 'searching' || r.status === 'nominee_wait'){
    const w = r.waves[r.waves.length-1];
    const left = w ? Math.max(0, Math.ceil((w.at + T.WAVE_MS - T.now())/1000)) : 15;
    const nominee = r.nomineeId && db.operators.find(o => o.id === r.nomineeId);
    body = `<div class="status-hero"><div class="radar"><div class="core">${ico('search')}</div></div>
      <h2>${r.status === 'nominee_wait' ? `${esc(nominee.name)}に<br>お願いしています` : '近くの代行に<br>お願いしています'}</h2>
      <p>${r.status === 'nominee_wait' ? '返事を待っています' : `近い順に${w ? w.ops.length : 3}社へ同時にお知らせ中${r.waves.length > 1 ? `（${r.waves.length}回目）` : ''}`}</p>
      <div class="ring" role="progressbar" aria-label="返事を待つ残り時間" aria-valuemin="0" aria-valuemax="15" aria-valuenow="${left}"><i id="ringBar" style="width:${left/15*100}%"></i></div>
      <p class="tiny" style="margin-top:6px"><span id="ringLeft" class="num">${left}</span>秒</p></div>
      <div class="card-soft small"><div class="between"><span class="muted">お迎え</span><b style="text-align:right">${esc(r.pickup.label)}</b></div></div>
      ${readonly ? '' : `<div class="stack" style="margin-top:var(--s5)"><button class="btn btn-soft btn-block" data-act="share">${ico('people')}家族に進行状況を共有</button><button class="btn btn-danger btn-block" data-act="cancel">依頼を取り消す</button></div>`}`;
  } else if (r.status === 'nominee_declined'){
    body = `<div class="choice-card enter" role="alertdialog" aria-labelledby="ndT"><h2 id="ndT" style="font-size:19px">${esc(T.opName(db, r.nomineeId))}は<br>受けられませんでした</h2><p class="muted small">近くの代行を探しますか？</p>
      <button class="btn btn-primary btn-block btn-lg" data-act="toFast">近くの代行を探す</button><button class="btn btn-ghost btn-block" data-act="cancel">やめる</button></div>`;
  } else if (r.status === 'scheduled'){
    const at = r.scheduledAt, from = at - T.SCHED_LEAD_MS;
    body = `<div class="status-hero"><div class="radar still"><div class="core">${ico('clock')}</div></div>
      <h2><span class="num">${T.hm(at)}</span>にお迎えを予約しました</h2><p><span class="num">${T.hm(from)}</span>ごろから代行を探し、決まったらお知らせします。</p></div>
      <div class="card-soft small"><div class="between"><span class="muted">お迎え</span><b style="text-align:right">${esc(r.pickup.label)}</b></div><div class="between" style="margin-top:6px"><span class="muted">帰り先</span><b style="text-align:right">${esc(r.dest ? r.dest.label : '乗務員に伝える')}</b></div></div>
      ${readonly ? '' : `<div class="stack" style="margin-top:var(--s5)"><button class="btn btn-soft btn-block" data-act="share">${ico('people')}家族に進行状況を共有</button><button class="btn btn-text btn-block" data-act="cancel" style="color:var(--ng)">予約を取り消す（無料）</button></div>`}`;
  } else if (r.status === 'matched'){
    const left = T.simLeft(r.arriveAt);
    const steps = [
      { k:'matched', t:`${op.name}が向かっています`, s:`成立 ${T.hm(r.matchedAt)}` },
      { k:'soon', t:'まもなく鍵を受け取りにまいります', s:'お店でお待ちください' },
      { k:'key', t:'まもなくお車が到着します', s:'お店の前でお待ちください' },
      { k:'done', t:'おかえりなさい', s:'ご自宅まで送迎します' },
    ];
    const has = (k) => r.events.some(e => e.type === k);
    const cur = has('key') ? 2 : has('soon') ? 1 : 0;
    const est = r.estimate || {};
    const freeLeft = Math.max(0, Math.ceil((r.matchedAt + T.FREE_CANCEL_MS - T.now())/1000));
    const car = db.cars.find(c => c.id === r.carId) || {};
    const rt = T.ratingOf(db, op.id);
    const msgs = (r.messages || []).slice(-3);
    body = `<div class="matched-head"><div class="co"><span class="badge badge-ok">${ico('check')}成立しました</span><div class="co-name">${esc(op.name)}</div><div class="co-sub">${rt.avg ? `<span class="stars-s">★${rt.avg}</span>（${rt.n}件）・` : ''}創業${op.years}年</div></div>
      <div class="eta-big" aria-live="polite"><div class="l">到着まで</div><span class="n" id="etaN">${left}</span><span class="u">分</span><div class="l num"><span id="etaAt">${T.hm(r.arriveAt)}</span>ごろ</div></div></div>
      <div class="crew-card">${TCar.pic({ model: car.model, body: car.body, color: car.color }, { cls: 'crew-pic' })}<div class="crew-main"><div class="crew-no">${car.no || '?'}号車${r.cars > 1 ? `<span class="muted small">ほか${r.cars - 1}台</span>` : ''}</div><div class="crew-names">${esc((car.crew || []).join('・') || '乗務員2名')}</div><div class="small muted">${esc(bodyName(car.body))}・${esc(colorOf(car.color).name)}${car.plate ? `・<span class="num">${esc(car.plate)}</span>` : ''}</div></div></div>
      <div class="timeline">${steps.map((s, i) => `<div class="tl ${i < cur || (i === cur && i === 0 && cur > 0) ? 'done' : i === cur ? 'now' : ''}"><span class="dot">${i <= cur ? ico('check') : ''}</span><div><div class="tl-title">${esc(s.t)}</div><div class="tl-sub">${esc(s.s)}</div></div></div>`).join('')}</div>
      ${readonly ? '' : `<div class="msg-box"><div class="between"><b class="small">乗務員へメッセージ</b><span class="tiny muted">タップで送ります</span></div>
        ${msgs.length ? `<div class="msg-list">${msgs.map(m => `<div class="msg ${m.from}"><span>${esc(m.text)}</span><small class="num">${T.hm(m.t)}</small></div>`).join('')}</div>` : ''}
        <div class="chips">${['お店の前で待っています','少し遅れます（5分ほど）','場所がわかりにくいので電話ください','車は近くの駐車場にあります'].map(t => `<button class="chip" data-act="msg" data-arg="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>`}
      <div class="price" style="margin-top:0"><div class="p-label">お支払い（乗務員へ直接）</div>
        <div class="between" style="margin-top:4px"><span>運賃の目安</span><b class="num">${est.single ? `${T.yen(est.single)}（目安）` : est.min ? `${T.yen(est.min)}〜${T.yen(est.max)}` : '—'}</b></div>
        <div class="between"><span>手配料</span><b class="num">${r.cars > 1 ? `250円 × ${r.cars}台` : '250円'}</b></div>
        <p class="p-note" style="margin-top:4px">最終金額は代行会社が決定します</p></div>
      ${readonly ? '' : `<div class="stack" style="margin-top:var(--s4)">
        <div class="row"><a class="btn btn-ghost" style="flex:1" href="tel:${esc(op.phone.replace(/-/g,''))}">${ico('phone')}電話する</a><button class="btn btn-ghost" style="flex:1" data-act="share">${ico('people')}家族に共有</button></div>
        ${left > 0 ? `<button class="btn btn-text btn-block" data-act="cancel" style="color:var(--ng)">依頼を取り消す${freeLeft ? `<span class="small muted" style="font-weight:500">（あと<span id="freeLeft" class="num">${freeLeft}</span>秒は無料）</span>` : ''}</button>`
          : `<p class="hint" style="text-align:center">乗務員が到着しました。取り消しは乗務員に直接お伝えください。</p>`}
      </div>`}`;
  } else if (r.status === 'done'){
    const tags = ['丁寧な運転','時間どおり','感じがよい','説明がわかりやすい'];
    body = `<div class="welcome enter">${homeLight()}<h2>おかえりなさい</h2><p>${r.cars > 1 ? `${r.cars}名全員の送迎が完了しました` : '送迎が完了しました。今夜もおつかれさまでした。'}</p></div>
      <div class="card-soft"><dl class="kv"><dt>代行会社</dt><dd>${esc(op.name)}</dd><dt>代行料</dt><dd>${r.fare != null ? T.yen(r.fare) : '<span class="muted" style="font-weight:500">登録なし</span>'}</dd>${r.parkingFee ? `<dt>立替駐車場代</dt><dd>${T.yen(r.parkingFee)}</dd>` : ''}<dt>手配料</dt><dd>${T.yen(T.FEE_USER * (r.cars || 1))}</dd></dl></div>
      ${readonly ? '' : r.rating ? `<div class="card-soft" style="text-align:center"><div class="stars-s" style="font-size:20px">${'★'.repeat(r.rating.stars)}<span style="color:var(--line)">${'★'.repeat(5 - r.rating.stars)}</span></div><p class="small muted">評価ありがとうございました</p></div>`
        : `<div class="rate-box"><b>${esc(op.name)}はいかがでしたか？</b>
          <div class="stars" role="radiogroup" aria-label="5段階の評価">${[1,2,3,4,5].map(n => `<button role="radio" data-act="star" data-arg="${n}" aria-checked="${S.rateStars === n}" aria-label="${n}つ星" class="${S.rateStars >= n ? 'on' : ''}">★</button>`).join('')}</div>
          ${S.rateStars ? `<div class="chips" style="justify-content:center">${tags.map(t => `<button class="chip" data-act="rateTag" data-arg="${esc(t)}" aria-pressed="${S.rateTags.includes(t)}">${esc(t)}</button>`).join('')}</div>
          <input class="input" id="rateNote" value="${esc(S.rateNote || '')}" placeholder="ひとこと（任意）" maxlength="120">
          <button class="btn btn-navy btn-block" data-act="rateSend">評価を送る</button>` : '<p class="small muted">星をタップしてください</p>'}</div>`}
      <div class="stack" style="margin-top:var(--s5)">${readonly || T.device.get().favOps.includes(op.id) ? '' : `<button class="btn btn-soft btn-block" data-act="favOpDone" data-arg="${op.id}">${ico('star')}${esc(op.name)}をお気に入りに追加</button>`}
        ${readonly ? '' : `<button class="btn btn-primary btn-block btn-lg" data-act="finish">ホームへ</button>`}</div>`;
  } else if (r.status === 'unmatched'){
    body = `<div class="status-hero" style="padding-top:var(--s7)"><h2>いま受けられる代行が<br>見つかりませんでした</h2><p>少し時間をおくと、受けられる会社が見つかることがあります。</p></div>
      <div class="stack"><button class="btn btn-primary btn-block btn-lg" data-act="retry">もう一度探す</button><button class="btn btn-ghost btn-block" data-act="finish">ホームへ</button></div>`;
  } else if (r.status === 'cancelled'){
    body = `<div class="status-hero" style="padding-top:var(--s7)"><h2>ご依頼を取り消しました</h2><p>${r.cancelledBy === 'shop' ? 'お店が取り消しました。' : 'またのご利用をお待ちしています。'}</p></div><button class="btn btn-primary btn-block btn-lg" data-act="finish">ホームへ</button>`;
  }
  return { r, body, showMap, status: r.status };
}
function homeLight(){
  return `<svg viewBox="0 0 160 120" aria-hidden="true"><defs><radialGradient id="hl" cx="50%" cy="55%" r="50%"><stop offset="0" stop-color="#ff6a00" stop-opacity=".5"/><stop offset="1" stop-color="#ff6a00" stop-opacity="0"/></radialGradient></defs>
    <circle cx="80" cy="66" r="56" fill="url(#hl)"/><path d="M38 108V62l42-34 42 34v46z" fill="#fff" stroke="#17244a" stroke-width="3.5" stroke-linejoin="round"/><path d="M28 66l52-44 52 44" fill="none" stroke="#17244a" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="54" y="66" width="24" height="22" rx="2" fill="#ff6a00"/><rect x="88" y="74" width="18" height="34" rx="2" fill="#17244a"/><path d="M14 108h132" stroke="#dfe3ea" stroke-width="3" stroke-linecap="round"/></svg>`;
}
function mountTrackMap(){
  const db = T.load(); const r = curReq(db); if (!r || !document.getElementById('map')) return;
  map = TMap.mount(document.getElementById('map'), { center: r.pickup, zoom: 16 });
  updateTrackMap(true); setTimeout(() => { if (map){ map.invalidate(); updateTrackMap(true); } }, 80);
}
function updateTrackMap(fit){
  if (!map) return;
  const db = T.load(); const r = curReq(db); if (!r) return;
  map.setPickup(r.pickup);
  let cars = [];
  if (r.opId){
    // 到着が近づくほどお店に寄せて見せる（MVPは運行中のGPS追跡をしない＝表示上の目安）
    const p = T.jobPos(db, r);
    cars = p ? [{ ...p, eta: r.status === "matched" ? T.simLeft(r.arriveAt) : null }] : [];
  } else cars = liveOps(db, r.pickup).slice(0, 5);
  map.setCars(cars);
  map.setRoute(r.status === 'matched' && cars[0] ? cars[0] : null, r.status === 'matched' ? r.pickup : null);
  if (fit) map.fit([r.pickup, ...cars.slice(0, 3)], 56);
}

/* ---------- 通知（アプリ内バナー＋SMSのデモ表示） ---------- */
function notify(){
  const db = T.load();
  const r = activeReq(db); if (!r) return;
  const seen = S.seenEvents[r.id] ?? (S.seenEvents[r.id] = r.events.length);
  if (r.events.length <= seen) return;
  r.events.slice(seen).forEach(e => {
    if (e.type === 'sms') UI.toast(`SMS：${e.to || ''}`, e.text, { sms: true });
    else if (['scheduled','created','matched','soon','key','done','receipt','msg_car','nominee_declined','unmatched','reassign','unit_done','research'].includes(e.type)) UI.toast(e.text, e.sub);
    if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive && ['matched','soon'].includes(e.type)) try { navigator.vibrate(120); } catch(_){}
  });
  S.seenEvents[r.id] = r.events.length;
}

/* ---------- 履歴・お気に入り・車両・連絡先 ---------- */
function vHistory(){
  const db = T.load(); const dev = T.device.get();
  const list = dev.history.map(id => db.requests.find(r => r.id === id)).filter(Boolean).sort((a,b) => b.createdAt - a.createdAt);
  const amount = (r) => r.status !== 'done' ? `<span class="muted">${({ cancelled:'取消', unmatched:'不成立' })[r.status] || '進行中'}</span>` : r.fare != null ? T.yen(r.fare + (r.parkingFee||0) + T.FEE_USER * (r.cars || 1)) : '<span class="muted small">金額未登録</span>';
  return `${topbar('利用履歴')}<div class="page">${list.length ? `<div class="list">${list.map(r => `<button class="li hist-li" data-act="hist" data-arg="${r.id}"><span class="li-main"><span class="li-title"><span class="num">${T.md(r.createdAt)} ${T.hm(r.createdAt)}</span><span class="num">${amount(r)}</span></span>
    <span class="li-sub">${esc(r.pickup.label)}</span><br><span class="li-sub">→ ${esc(r.dest ? r.dest.label : '乗務員に伝えた行き先')}${r.status === 'done' ? '・現金' : ''}</span></span>${ico('chev','chev')}</button>`).join('')}</div>`
    : `<div class="empty">${ico('history')}まだ利用履歴はありません</div>`}</div>`;
}
function vHistDetail(){
  const db = T.load(); const r = db.requests.find(x => x.id === S.histId);
  if (!r) return vHistory();
  const op = r.opId && db.operators.find(o => o.id === r.opId);
  return `${topbar('ご利用明細', 'history')}<div class="page stack-lg">
    <div><p class="muted small num">${new Date(r.createdAt).toLocaleString('ja-JP', { month:'long', day:'numeric', weekday:'short', hour:'2-digit', minute:'2-digit' })}</p><h2 style="font-size:20px;margin-top:2px">${op ? esc(op.name) : '—'}</h2></div>
    <div class="card"><div class="sum-row" style="padding-top:0">${ico('pin')}<div class="sr-main"><div class="sr-label">乗車</div><div class="sr-val copyable">${esc(r.pickup.label)}</div></div></div>
      <div class="sum-row" style="border:0;padding-bottom:0">${ico('home')}<div class="sr-main"><div class="sr-label">降車</div><div class="sr-val">${esc(r.dest ? r.dest.label : '乗務員に伝えた行き先')}</div></div></div></div>
    ${r.status === 'done' ? `<div class="card"><dl class="kv">
      <dt>代行料</dt><dd>${r.fare != null ? T.yen(r.fare) : '<span class="muted" style="font-weight:500;font-size:13px">代行会社から金額の登録がありません</span>'}</dd>
      <dt>立替駐車場代</dt><dd>${T.yen(r.parkingFee || 0)}</dd>
      <dt>手配料</dt><dd>${T.yen(T.FEE_USER * (r.cars || 1))}</dd></dl>
      <hr class="divider"><div class="between"><b>合計</b><b class="num" style="font-size:20px">${r.fare != null ? T.yen(r.fare + (r.parkingFee||0) + T.FEE_USER * (r.cars || 1)) : '—'}</b></div>
      <p class="hint" style="margin-top:var(--s2)">お支払い方法：現金（乗務員へ直接）${r.distanceKm ? `・走行 ${r.distanceKm}km` : ''}</p></div>` : `<p class="muted">${r.status === 'cancelled' ? 'このご依頼は取り消しました。' : r.status === 'unmatched' ? 'このご依頼は成立しませんでした（料金はかかっていません）。' : '進行中です。'}</p>`}
    <button class="btn btn-ghost btn-block" data-act="again" data-arg="${r.id}">${ico('history')}同じお迎え場所・帰り先で呼ぶ</button></div>`;
}
function vFav(){
  const db = T.load(); const dev = T.device.get();
  return `${topbar('お気に入り')}<div class="page stack-lg">
    <section><div class="between"><h2 style="font-size:17px">帰り先</h2><button class="btn-text" data-act="addPlace">${ico('plus')}追加</button></div>
      <p class="hint" style="margin-bottom:var(--s3)">「和歌山市 東部」のような地区だけでも登録できます。番地は任意です。</p>
      ${dev.favPlaces.length ? `<div class="list">${dev.favPlaces.map(p => { const a = areaById(p.areaId); return `<div class="li"><span class="ico" style="color:var(--brand-mid)">${ico('home')}</span><span class="li-main"><span class="li-title">${esc(p.name)}</span><br><span class="li-sub">${esc(a ? a.city + ' ' + a.name : '')}${p.address ? ' ' + esc(p.address) : ''}</span></span><button class="btn-text" data-act="delPlace" data-arg="${p.id}" style="color:var(--ng)">削除</button></div>`; }).join('')}</div>` : `<p class="muted small">まだありません</p>`}</section>
    <section><h2 style="font-size:17px;margin-bottom:var(--s3)">代行会社</h2>
      ${dev.favOps.length ? `<div class="list">${dev.favOps.map(id => db.operators.find(o => o.id === id)).filter(Boolean).map(o => `<div class="li"><span class="ico" style="color:var(--accent)">${ico('star')}</span><span class="li-main"><span class="li-title">${esc(o.name)}</span><br><span class="li-sub">創業${o.years}年</span></span><button class="btn-text" data-act="favOp" data-arg="${o.id}" style="color:var(--ng)">外す</button></div>`).join('')}</div>`
        : `<p class="muted small">「業者・お気に入りから選ぶ」で☆を押すと登録できます。</p>`}</section></div>`;
}
function vCars(){
  const dev = T.device.get();
  return `${topbar('お車の情報')}<div class="page stack-lg"><p class="muted small">この端末だけに保存します（アカウント不要）。依頼の時に自動で入ります。</p>
    ${dev.vehicles.length ? `<div class="list">${dev.vehicles.map(v => `<div class="li"><span style="width:84px;flex:none">${TCar.pic(v)}</span><span class="li-main"><span class="li-title">${esc(v.model || bodyName(v.body))}</span><br><span class="li-sub">${esc(colorOf(v.color).name)}・${esc(v.plate || '番号未登録')}</span></span><button class="btn-text" data-act="delCar" data-arg="${v.id}" style="color:var(--ng)">削除</button></div>`).join('')}</div>` : `<div class="empty">${ico('car')}まだ登録がありません。<br>はじめての依頼の時に登録できます。</div>`}</div>`;
}
function vContact(){
  const dev = T.device.get();
  return `${topbar('連絡先')}<div class="page stack-lg"><p class="muted small">アカウント登録は不要です。この端末に保存し、依頼の時に自動で入れます。</p>
    <label class="field"><span class="label">電話番号</span><input class="input num" id="cPhone" type="tel" inputmode="tel" value="${esc(dev.phone)}" placeholder="090-1234-5678" maxlength="13"></label>
    <label class="field"><span class="label">お名前（ひらがな）<span class="opt">任意</span></span><input class="input" id="cKana" value="${esc(dev.kana)}" placeholder="やまだ" maxlength="20"></label>
    <label class="field"><span class="label">メールアドレス<span class="opt">任意</span></span><input class="input" id="cMail" type="email" inputmode="email" autocomplete="email" value="${esc(dev.email || '')}" placeholder="mail@example.com" maxlength="80"><span class="hint">領収書が必要な方は入れてください。送迎完了のあとに、明細をお送りします。</span></label>
    <button class="btn btn-navy btn-block" data-act="saveContact">保存する</button></div>`;
}
function vGuide(){
  return `${topbar('はじめての方へ・料金')}<div class="page stack-lg">
    <ol class="guide-steps">
      <li><div><b>迎えに来てほしい場所とお車を選ぶ</b><span>地図のピンを合わせるだけ。お車の情報は2回目から自動で入ります。</span></div></li>
      <li><div><b>近い代行が受けてくれる</b><span>近い順に3社へ同時にお願いし、最初に受けた1社が向かいます。</span></div></li>
      <li><div><b>お店で待つだけ</b><span>到着が近づくとお知らせします。</span></div></li></ol>
    <div class="card stack"><h2 style="font-size:17px">料金のしくみ</h2>
      <dl class="kv"><dt>運賃</dt><dd>各社の料金表どおり（上乗せなし）</dd><dt>手配料</dt><dd>250円（税込・成立1台ごと・成立時のみ）</dd><dt>お支払い</dt><dd>乗務員へ直接</dd></dl>
      <p class="hint">手配料は運賃とは別のものです。代行会社がタダイマに代わってお預かりします。表示する運賃は目安で、最終金額は代行会社が決定します。</p></div></div>`;
}

/* ---------- 自分以外の代行を手配（SMSで相手に車の情報を入れてもらう） ---------- */
const INV = 'tadaima_invites';
const invites = {
  all(){ try { return JSON.parse(localStorage.getItem(INV)) || {}; } catch(e){ return {}; } },
  get(t){ return invites.all()[t]; },
  update(t, patch){ const a = invites.all(); a[t] = { ...(a[t] || {}), ...patch }; localStorage.setItem(INV, JSON.stringify(a)); },
};
function vProxy(){
  const dev = T.device.get();
  const inv = dev.proxyToken && invites.get(dev.proxyToken);
  if (inv){
    return `${topbar('代行を手配する')}<div class="page stack-lg"><div class="status-hero"><div class="radar"><div class="core">${ico('send')}</div></div><h2>${esc(inv.phone)} に<br>SMSを送りました</h2><p>相手の方がお車の情報を入れると、代行を探しはじめます。</p></div>
      <div class="card-soft small"><p class="muted">相手に届いたSMS</p><p style="margin-top:4px">「${esc(inv.by || 'ご家族')}さんが代行を手配しています。お車の情報をご登録ください」</p></div>
      <a class="btn btn-ghost btn-block" href="?invite=${esc(dev.proxyToken)}" target="_blank" rel="noopener">${ico('send')}相手の画面を開く（デモ）</a>
      <button class="btn btn-text btn-block" data-act="proxyCancel" style="color:var(--ng)">手配をやめる</button></div>`;
  }
  return `${topbar('代行を手配する')}<div class="page stack-lg"><p class="muted small">ご家族やご友人のために代行を呼べます。お車の情報はご本人に入れていただくため、相手の方へSMSをお送りします。</p>
    <label class="field"><span class="label">相手の方の電話番号<span class="req">必須</span></span><input class="input num" id="pxPhone" type="tel" inputmode="tel" placeholder="090-1234-5678" maxlength="13"></label>
    <label class="field"><span class="label">あなたのお名前<span class="opt">任意</span></span><input class="input" id="pxBy" placeholder="例：たなか" maxlength="20"><span class="hint">SMSに「〇〇さんが代行を手配しています」と表示されます。</span></label>
    <button class="btn btn-primary btn-block btn-lg" data-act="proxySend">SMSを送る</button></div>`;
}
function vInvite(){
  const tk = params.get('invite'); const inv = invites.get(tk);
  if (!inv) return `<div class="page"><div class="empty">${ico('alert')}このリンクは使えません</div></div>`;
  return `<header class="topbar">${TBrand.lockup({ cls: "logo" })}</header>
    <div class="page stack-lg"><div class="card-soft"><p style="font-weight:700">${esc(inv.by || 'ご家族')}さんが代行を手配しています</p><p class="muted small">お迎え場所とお車の情報を入れると、近くの代行を探しはじめます。料金は乗務員へ直接お支払いください。</p></div>
    <button class="btn btn-primary btn-block btn-lg" data-act="inviteStart">入力をはじめる</button></div>`;
}

/* ---------- 描画とイベント ---------- */
function render(){
  const v = S.view;
  const html = v === 'home' ? vHome() : v === 'req' ? vReq() : v === 'track' ? vTrack() : v === 'history' ? vHistory() : v === 'histDetail' ? vHistDetail()
    : v === 'fav' ? vFav() : v === 'cars' ? vCars() : v === 'contact' ? vContact() : v === 'guide' ? vGuide() : v === 'proxy' ? vProxy() : v === 'invite' ? vInvite() : v === 'watch' ? vWatch() : '';
  app.innerHTML = html;
  if (v === 'req') mountReqMap();
  if (v === 'track' || v === 'watch'){ S.trackSig = sigOf(curReq(T.load())); mountTrackMap(); }
}
// サーバー状態が変わった時：今の画面に関係する所だけ描き直す
function onServer(){
  notify();
  if (S.view === 'home') {
    const db = T.load(); const ar = activeReq(db); const best = liveOps(db, S.here)[0];
    const sig = [ar && ar.status, best && best.eta].join(':');
    if (sig !== S.homeSig){ S.homeSig = sig; const st = window.scrollY; const open = [...app.querySelectorAll('details[open]')].map(d => d.querySelector('summary').textContent);
      app.innerHTML = vHome(); app.querySelectorAll('details').forEach(d => { if (open.includes(d.querySelector('summary').textContent)) d.open = true; }); window.scrollTo(0, st); }
  }
  else if (S.view === 'track' || S.view === 'watch'){
    const db = T.load(); const r = curReq(db);
    const hasMap = !!document.getElementById('map');
    const wantMap = r && ['scheduled','searching','nominee_wait','matched'].includes(r.status);
    if (hasMap !== !!wantMap) go(S.view);
    else if (S.trackSig !== sigOf(r)){
      if (S.view === 'watch') go('watch');
      else { const tb = document.getElementById('trackBody'); const t = trackParts(); if (tb && t) tb.innerHTML = t.body; else app.innerHTML = vTrack(); updateTrackMap(); }
    }
    S.trackSig = sigOf(r);
  }
  else if (S.view === 'req'){ refreshFoot(); updateMap(); }
  else if (S.view === 'proxy'){ const dev = T.device.get(); const inv = dev.proxyToken && invites.get(dev.proxyToken); if (inv && inv.reqId){ T.device.set({ active: inv.reqId, proxyToken: null, history: [inv.reqId, ...dev.history] }); go('track'); } }
}
const sigOf = (r) => r ? [r.status, r.events.length, r.waves.length, (r.messages || []).length, r.rating ? 1 : 0].join(":") : "";
// 1秒ごと：カウントダウンだけ更新
function onSecond(){
  if (S.view === 'home' && Date.now() % 5000 < 1000) onServer();
  if (S.view === 'track' || S.view === 'watch'){
    const db = T.load(); const r = curReq(db); if (!r) return;
    const w = r.waves && r.waves[r.waves.length-1];
    if (w){ const left = Math.max(0, Math.ceil((w.at + T.WAVE_MS - T.now())/1000)); const a = document.getElementById('ringLeft'), b = document.getElementById('ringBar'); if (a) a.textContent = left; if (b) b.style.width = (left/15*100) + '%'; }
    const e = document.getElementById('etaN'); if (e && r.arriveAt) e.textContent = T.simLeft(r.arriveAt);
    const fl = document.getElementById('freeLeft'); if (fl && r.matchedAt){ const x = Math.max(0, Math.ceil((r.matchedAt + T.FREE_CANCEL_MS - T.now())/1000)); fl.textContent = x; if (!x) fl.parentElement.remove(); }
    if (r.status === 'matched') updateTrackMap();
  }
  if (S.view === 'req' && S.flow && S.flow.step !== 'pickup') updateMap();
}

app.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, arg = b.dataset.arg, f = S.flow;
  switch (a){
    case 'go': go(arg); break;
    case 'drawer': drawer(); break;
    case 'start': {
      const db = T.load(); const ar = activeReq(db);
      if (ar && ['searching','nominee_wait','nominee_declined','matched'].includes(ar.status)){ UI.toast('進行中のご依頼があります', 'もう1台必要な時は、取り消さずにこのまま新しく依頼できます'); }
      S.flow = newFlow(arg); go('req'); break;
    }
    case 'flowBack': {
      const order = orderOf(f);
      const i = order.indexOf(f.step);
      if (i <= 0){ recordAbandon(); S.flow = null; go(f.proxyToken ? 'invite' : 'home'); }
      else { f.step = order[i-1]; go('req'); }
      break;
    }
    case 'pickOp': f.nomineeId = arg; refreshSheet(true); updateMap(true); break;
    case 'favOp': case 'favOpDone': { const dev = T.device.get(); const has = dev.favOps.includes(arg); T.device.set({ favOps: has ? dev.favOps.filter(x => x !== arg) : [...dev.favOps, arg] });
      if (a === 'favOpDone'){ UI.toast('お気に入りに追加しました'); app.innerHTML = vTrack(); } else if (S.view === 'req') refreshSheet(true); else render(); break; }
    case 'searchOpen': f.searching = true; f.results = f.results || []; go('req'); setTimeout(() => { const q = document.getElementById('q'); if (q) q.focus(); }, 50); break;
    case 'searchClose': f.searching = false; go('req'); break;
    case 'pickResult': { const x = f.results[+arg]; f.pin = { lat: x.lat, lng: x.lng }; f.address = ''; if (!f.note.trim() && x.sub !== '建物') f.note = x.name; if (x.floor) f.floor = x.floor; f.searching = false; go('req'); lookupAddress(); break; }
    case 'pickHist': { const p = T.device.get().pickups[+arg]; f.pin = { lat: p.lat, lng: p.lng }; f.address = p.address || ''; f.note = (p.note || '').replace(/・(\dF|5F以上)$/, ''); f.floor = p.floor || null; go('req'); if (!f.address) lookupAddress(); break; }
    case 'floor': f.floor = f.floor === arg ? null : arg; refreshSheet(true); break;
    case 'when': f.scheduledAt = arg === 'later' ? (f.scheduledAt || timeSlots()[0]) : null; refreshSheet(true); break;
    case 'useHere': if (map && map.map) map.map.setView([S.here.lat, S.here.lng], 16); else { f.pin = { ...S.here }; lookupAddress(); } break;
    case 'next': nextStep(); break;
    case 'toStep': f.step = arg; go('req'); break;
    case 'pickFav': { const p = T.device.get().favPlaces.find(x => x.id === arg); const ar = areaById(p.areaId); f.dest = { areaId: ar.id, label: `${ar.city} ${ar.name}`, km: ar.km, spread: ar.spread, fav: p.name, address: p.address || '' }; refreshSheet(true); break; }
    case 'pickArea': { const ar = areaById(arg); const addr = (document.getElementById('addr') || {}).value || ''; f.dest = { areaId: ar.id, label: `${ar.city} ${ar.name}`, km: ar.km, spread: ar.spread, address: addr.trim() }; refreshSheet(true); break; }
    case 'skipDest': f.dest = null; nextStep(); break;
    case 'pickCar': f.vehicle = T.device.get().vehicles.find(v => v.id === arg); f.vehicleSkip = false; refreshSheet(true); break;
    case 'newCar': f.editing = true; f.draft = newFlow('fast').draft; refreshSheet(); break;
    case 'cancelNewCar': f.editing = false; refreshSheet(); break;
    case 'vf': { f.vehicleSkip = false; const k = b.dataset.k; if (k === 'save') f.draft.save = !f.draft.save; else f.draft[k] = arg; refreshSheet(true); break; }
    case 'skipCar': f.vehicleSkip = true; f.vehicle = null; f.editing = false; nextStep(); break;
    case 'cond': f.conds[arg] = !f.conds[arg]; refreshSheet(true); break;
    case 'cars': f.cars = Math.max(1, Math.min(3, (f.cars || 1) + +arg)); refreshSheet(true); break;
    case 'send': send(b); break;
    case 'cancel': {
      const db = T.load(); const r = activeReq(db);
      const free = r.status === 'matched' && T.now() - r.matchedAt <= T.FREE_CANCEL_MS;
      const ok = await UI.confirm2('依頼を取り消しますか？', r.status === 'matched' ? (free ? '今なら無料で取り消せます。' : `${T.opName(db, r.opId)}がすでに向かっています。`) : '代行会社へのお願いを止めます。', '取り消す', 'navy');
      if (!ok) break;
      const res = await UI.submit(b, (key) => T.api.cancel(r.id, 'user', key));
      if (res && !res.ok && res.reason === 'arrived') UI.toast('取り消しできません', '乗務員に直接お伝えください');
      break;
    }
    case 'toFast': { const r = activeReq(T.load()); await UI.submit(b, (key) => T.api.nomineeToFast(r.id, key)); break; }
    case 'retry': { const r = activeReq(T.load()); S.flow = newFlow('fast', { pickup: r.pickup, dest: r.dest || null, vehicle: r.vehicle, vehicleSkip: !r.vehicle, conds: r.conds || { mt:false, lhd:false, cashless:false }, cars: r.cars || 1, step: 'confirm', reachedConfirm: true, editing:false }); go('req'); break; }
    case 'finish': T.device.set({ active: null }); S.rateStars = 0; S.rateTags = []; S.rateNote = ''; go('home'); break;
    case 'star': S.rateStars = +arg; { const n = document.getElementById('rateNote'); if (n) S.rateNote = n.value; } document.getElementById('trackBody') ? (document.getElementById('trackBody').innerHTML = trackParts().body) : render(); break;
    case 'rateTag': S.rateTags = S.rateTags.includes(arg) ? S.rateTags.filter(t => t !== arg) : [...S.rateTags, arg]; { const n = document.getElementById('rateNote'); if (n) S.rateNote = n.value; } document.getElementById('trackBody') ? (document.getElementById('trackBody').innerHTML = trackParts().body) : render(); break;
    case 'rateSend': {
      const r = activeReq(T.load()); if (!r || !S.rateStars) break;
      const note = (document.getElementById('rateNote') || {}).value || '';
      const res = await UI.submit(b, (key) => T.api.rate(r.id, { stars: S.rateStars, tags: S.rateTags, comment: note.trim() }, key));
      if (res && res.ok){ UI.toast('評価を送りました', 'ありがとうございました'); S.rateStars = 0; S.rateTags = []; S.rateNote = ''; }
      break;
    }
    case 'msg': {
      const r = activeReq(T.load()); if (!r) break;
      const res = await UI.submit(b, (key) => T.api.message(r.id, 'user', arg, key));
      if (res && res.ok) UI.toast('乗務員に送りました', arg);
      break;
    }
    case 'share': {
      const r = activeReq(T.load()); if (!r) break;
      const url = new URL(location.pathname + '?watch=' + r.id, location.href).href;
      const text = `${r.customer.kana ? r.customer.kana + 'さん' : '家族'}の代行の進行状況はこちら`;
      if (navigator.share){ try { await navigator.share({ title: 'タダイマ 進行状況', text, url }); break; } catch(e){ if (e.name === 'AbortError') break; } }
      const v = await UI.dialog({ title: '家族に進行状況を共有', body: 'このリンクを開いた人は、到着までの様子を見られます（取り消しなどの操作はできません）。', html: `<p class="copyable small" style="word-break:break-all;background:var(--brand-mist);padding:var(--s3);border-radius:var(--r-sm);margin-top:var(--s3)">${esc(url)}</p>`,
        actions: [{ label: 'リンクをコピー', value: 'copy', kind: 'navy' }, { label: '開いてみる（デモ）', value: 'open' }, { label: '閉じる', value: null }] });
      if (v === 'copy'){ try { await navigator.clipboard.writeText(url); UI.toast('コピーしました'); } catch(e){ UI.toast('コピーできませんでした', 'リンクを長押ししてコピーしてください'); } }
      if (v === 'open') window.open(url, '_blank', 'noopener');
      break;
    }
    case 'hist': go('histDetail', { histId: arg }); break;
    case 'again': { const r = T.load().requests.find(x => x.id === arg); const dev = T.device.get(); S.flow = newFlow('fast', { pickup: { ...r.pickup }, dest: r.dest || null, step: dev.vehicles.length ? 'confirm' : 'car', reachedConfirm: !!dev.vehicles.length }); go('req'); break; }
    case 'addPlace': {
      const opts = D.AREAS.map(c => `<optgroup label="${c.city}">${c.list.map(x => `<option value="${x.id}">${c.city} ${x.name}</option>`).join('')}</optgroup>`).join('');
      const v = await UI.dialog({ title:'帰り先を追加', html:`<div class="stack" style="margin-top:var(--s3)"><label class="field"><span class="label">名前</span><input class="input" id="fpN" value="自宅" maxlength="10"></label>
        <label class="field"><span class="label">地区</span><select class="select" id="fpA">${opts}</select></label><label class="field"><span class="label">町名・番地<span class="opt">任意</span></span><input class="input" id="fpD" maxlength="60"></label></div>`,
        actions:[{ label:'追加する', kind:'navy', collect: (d) => ({ name: d.querySelector('#fpN').value.trim() || '自宅', areaId: d.querySelector('#fpA').value, address: d.querySelector('#fpD').value.trim() }) }, { label:'やめる', value:null }] });
      if (v){ const dev = T.device.get(); T.device.set({ favPlaces: [...dev.favPlaces, { id: T.uid('fp'), ...v }] }); render(); }
      break;
    }
    case 'delPlace': if (await UI.confirm2('削除しますか？', '', '削除する', 'navy')){ const dev = T.device.get(); T.device.set({ favPlaces: dev.favPlaces.filter(p => p.id !== arg) }); render(); } break;
    case 'delCar': if (await UI.confirm2('このお車を削除しますか？', '', '削除する', 'navy')){ const dev = T.device.get(); T.device.set({ vehicles: dev.vehicles.filter(v => v.id !== arg) }); render(); } break;
    case 'saveContact': {
      const mail = document.getElementById('cMail').value.trim();
      if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)){ UI.toast('メールアドレスを確かめてください'); document.getElementById('cMail').focus(); break; }
      T.device.set({ phone: document.getElementById('cPhone').value.trim(), kana: document.getElementById('cKana').value.trim(), email: mail }); UI.toast('保存しました'); go('home'); break;
    }
    case 'proxySend': {
      const ph = document.getElementById('pxPhone').value.trim();
      if (!/^0\d{9,10}$/.test(ph.replace(/-/g,''))){ UI.toast('電話番号を確かめてください'); document.getElementById('pxPhone').focus(); break; }
      const by = document.getElementById('pxBy').value.trim();
      await UI.submit(b, async () => { await new Promise(r => setTimeout(r, 400)); const tk = Math.random().toString(36).slice(2, 10); invites.update(tk, { phone: ph, by, status: 'waiting', at: T.now() }); T.device.set({ proxyToken: tk }); });
      UI.toast(`SMS：${ph}`, `${by || 'ご家族'}さんが代行を手配しています。お車の情報をご登録ください`, { sms: true });
      render(); break;
    }
    case 'proxyCancel': if (await UI.confirm2('手配をやめますか？', '相手に送ったリンクは使えなくなります。', 'やめる', 'navy')){ const dev = T.device.get(); const a2 = invites.all(); delete a2[dev.proxyToken]; localStorage.setItem(INV, JSON.stringify(a2)); T.device.set({ proxyToken: null }); render(); } break;
    case 'inviteStart': { const inv = invites.get(params.get('invite')); S.flow = newFlow('fast', { proxyToken: params.get('invite'), phone: inv.phone, editing: true, vehicle: null }); go('req'); break; }
  }
});
app.addEventListener('change', (e) => {
  const f = S.flow; if (!f) return;
  if (e.target.id === 'whenSel'){ f.scheduledAt = +e.target.value; refreshFoot(); return; }
  if (e.target.id !== 'modeSel') return;
  f.mode = e.target.value; f.nomineeId = null; go('req');
});
app.addEventListener('toggle', (e) => { if (S.flow && e.target.classList && e.target.classList.contains('recent')) S.flow.recentOpen = e.target.open; }, true);
app.addEventListener('input', (e) => {
  const f = S.flow; const id = e.target.id;
  if (!f) return;
  if (id === 'q'){ f.q = e.target.value; runSearch(); }
  else if (id === 'pnote'){ f.note = e.target.value; }
  else if (id === 'addr'){ if (f.dest) f.dest.address = e.target.value.trim(); }
  else if (id === 'phone'){ f.phone = e.target.value; refreshFoot(); }
  else if (id === 'kana'){ f.kana = e.target.value; }
  else if (id === 'vf-plate') f.draft.plate = e.target.value;
  else if (id === 'vf-model'){
    // 車種が一覧にあれば形も合わせ、少し待ってからイメージを描き直す
    f.draft.model = e.target.value; f.vehicleSkip = false;
    clearTimeout(modelTimer);
    modelTimer = setTimeout(() => { const m = f.draft.model.trim() && TCar.match(f.draft.model, f.draft.body); if (m && m.exact) f.draft.body = m.body; if (S.view === 'req' && S.flow === f) refreshSheet(true); }, 350);
  }
  else if (id === 'vf-pnote') f.draft.parkingNote = e.target.value;
});

/* ---------- 起動 ---------- */
T.subscribe(onServer);
setInterval(onSecond, 1000);
if (params.get('invite')) S.view = 'invite';
else if (params.get('watch')){ S.view = 'watch'; S.watchId = params.get('watch'); }
else { const r = activeReq(T.load()); if (r && (!['done','cancelled','unmatched'].includes(r.status) || (r.status === 'done' && !r.rating && T.now() - r.doneAt < 12*3600000))) S.view = 'track'; } // 再起動時はサーバーの状態から復元（送迎完了で未評価なら評価をお願いする）
const r0 = activeReq(T.load()); if (r0) S.seenEvents[r0.id] = r0.events.length;
render();
})();
