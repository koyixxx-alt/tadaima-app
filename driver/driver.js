/* 随伴車（乗務員のスマホ）：稼働開始 → 依頼を受ける（15秒）→ 送迎完了 → 待機に戻る
   端末は随伴車1台に1つ。事務所から届くリンク（24時間・1回だけ）で登録する */
(function(){
const { esc, ico } = UI;
const D = T.D;
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const S = { view: 'home', pickOp: null };
const me = () => { const s = T.session.get('car'); return s && T.load().cars.find(c => c.id === s.carId); };
const offer = TJob.makeOffer(me);
const today = () => T.bizDay(T.now());
const STATE = { off: ['稼働前',''], idle: ['稼働中','on'], job: ['送迎中','job'] };

/* ---------- 端末の登録・ログイン ---------- */
function top(){ return `<div class="d-top">${TBrand.lockup({ cls: 'logo' })}<span class="role-pill">乗務員</span></div>`; }
function vLink(){
  return `<div class="d-login">${top()}<h1>乗務員リンクを開きました</h1><div class="d-card stack">
    <p class="muted small">このスマホを随伴車の端末として登録します。登録すると、次からはリンクなしで使えます。同じ車で使っていた別の端末は使えなくなります。</p>
    <button class="btn btn-primary btn-block btn-lg" data-act="redeem">この端末で稼働できるようにする</button></div></div>`;
}
function vLogin(){
  const db = T.load();
  if (!S.pickOp){
    const ops = db.operators.filter(o => o.status === 'active');
    return `<div class="d-login">${top()}<div><h1>乗務員の方</h1><p class="muted small">ふだんは会社（事務所）から届くリンクで開きます。デモでは会社と号車を選ぶだけで使えます。</p></div>
      <div class="list">${ops.map(o => `<button class="li" data-act="pickOp" data-arg="${o.id}"><span class="li-main"><span class="li-title">${esc(o.name)}</span><br><span class="li-sub">随伴車 ${db.cars.filter(c => c.opId === o.id).length}台</span></span>${ico('chev','chev')}</button>`).join('')}</div>
      <a class="btn btn-text" href="../" style="justify-self:center">${ico('back')}利用者の画面へ</a></div>`;
  }
  const op = db.operators.find(o => o.id === S.pickOp);
  const cars = db.cars.filter(c => c.opId === op.id).sort((a,b) => a.no - b.no);
  return `<div class="d-login">${top()}<button class="btn btn-text" data-act="pickOp" data-arg="" style="justify-self:start;padding-left:0">${ico('back')}会社を選び直す</button>
    <div><h1>${esc(op.name)}</h1><p class="muted small">乗っている随伴車を選んでください</p></div>
    <div class="drv-grid">${cars.map(c => `<button class="drv" data-act="login" data-arg="${c.id}" ${c.stopped ? 'disabled' : ''}><span class="car-no">${c.no}</span><span><b>${c.no}号車</b><span>${esc(c.crew.join('・'))}<br>${c.stopped ? '停止中' : T.CAR_STATUS[c.status]}</span></span></button>`).join('')}</div>
    <p class="hint">画面を開いている間は、この車に依頼が届きます（デモでは開いていない車は自動で応答します）。</p></div>`;
}

/* ---------- 仕事 ---------- */
function myJobs(db, c){
  return db.requests.filter(r => !r.history && r.status === 'matched').flatMap(r => T.unitsOf(r).filter(u => u.status !== 'done' && u.carId === c.id).map(u => ({ r, u })));
}
function doneToday(db, c){
  return db.requests.flatMap(r => T.unitsOf(r).filter(u => u.carId === c.id && u.status === 'done' && T.bizDay(u.doneAt) === today()).map(u => ({ ...u, pickup: r.pickup, dest: u.no === 1 ? r.dest : null, rating: r.rating }))).sort((a,b) => b.doneAt - a.doneAt);
}
// いちばん近い目印（建物）を「〜方面」として出す
function areaName(c){
  const p = T.livePos(c); let best = null, bd = 1e9;
  D.BUILDINGS.forEach(b => { const d = (b.lat - p.lat) ** 2 + (b.lng - p.lng) ** 2; if (d < bd){ bd = d; best = b; } });
  return best ? best.name.replace(/ビル$|会館$/, '') : 'アロチ';
}
const ARTS = {};
const art = (c) => ARTS[c.body + c.color + (c.model || '')] || (ARTS[c.body + c.color + (c.model || '')] = TCar.pic({ model: c.model, body: c.body, color: c.color }));
function head(c, op){
  const st = STATE[c.status] || STATE.off;
  return `<header class="d-head"><span class="co">${esc(op.name)}</span><button class="d-menu" data-act="view" data-arg="car" aria-label="この車の情報">${ico('user')}</button></header>
    <div class="d-hero"><div class="no-row"><h1>${c.no}<small>号車</small></h1><span class="st-pill ${st[1]}"><i></i>${st[0]}</span></div>
      <div class="car-art is-${c.status}">${art(c)}</div></div>`;
}
function vHome(){
  const c = me(); const db = T.load(); const op = db.operators.find(o => o.id === c.opId);
  const mine = myJobs(db, c);
  let h = head(c, op);
  if (!op.open) h += `<div class="alert">${ico('info')}<span>会社が受付を止めています。依頼は届きません。</span></div>`;
  if (mine.length) return h + `<div class="d-jobs">${mine.map(x => TJob.card(x.r, 'car', x.u)).join('')}</div>`;
  if (c.status === 'off'){
    return h + `<section class="d-start"><p>稼働中は位置情報を送信し、近くの依頼がこのスマホに届きます。位置は約1km単位で、利用者の地図に空車として表示されます。</p>
      <button class="btn btn-primary btn-block btn-xl" data-act="status" data-arg="idle">${ico('power')}稼働開始</button>
      <button class="btn btn-text" data-act="unlink">この端末での利用を終える</button></section>`;
  }
  const done = doneToday(db, c);
  const fare = done.reduce((s, u) => s + (u.fare || 0), 0);
  const hour = db.requests.filter(r => r.status !== 'abandoned' && T.now() - r.createdAt < 3600000);
  const mins = Math.max(0, Math.round((T.now() - c.since) / 60000));
  return h + `<p class="d-where">${ico('pin')}<b>${esc(areaName(c))}</b>方面で待機中</p>
    <div class="d-stats">
      <div class="d-stat"><div class="k">今日の稼働</div><div class="v">${mins >= 60 ? `${Math.floor(mins/60)}<small>時間</small>${mins % 60}` : mins}<small>分</small></div></div>
      <div class="d-stat"><div class="k">今日の売上（目安）</div><div class="v">¥${fare.toLocaleString()}</div><div class="s">受注 ${done.length}件</div></div>
    </div>
    <div class="d-near"><span>このあたり（1時間）</span><b>依頼 ${hour.length}件</b><b>成立 ${hour.filter(r => r.matchedAt).length}件</b></div>
    <p class="d-note" aria-live="polite">新しい依頼は自動で表示されます</p>
    <div class="d-round"><button class="rbtn" data-act="view" data-arg="list"><span>${ico('doc')}</span>依頼リスト</button><button class="rbtn end" data-act="status" data-arg="off"><span>${ico('power')}</span>稼働を終了</button></div>`;
}

/* ---------- 依頼リスト（今日の記録） ---------- */
function vList(){
  const c = me(); const db = T.load();
  const rows = doneToday(db, c); const mine = myJobs(db, c);
  const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  return `<header class="d-head"><button class="btn btn-text" data-act="view" data-arg="home" style="padding-left:0">${ico('back')}戻る</button><span class="co">${c.no}号車</span></header>
    <h1 class="d-title">依頼リスト</h1>
    ${mine.length ? `<p class="h-sec">いまの送迎</p>${mine.map(x => TJob.card(x.r, 'car', x.u)).join('')}` : ''}
    <div class="stat-row"><div class="d-stat"><div class="k">送迎</div><div class="v">${rows.length}<small>件</small></div></div><div class="d-stat"><div class="k">代行料</div><div class="v">¥${sum('fare').toLocaleString()}</div></div>
      <div class="d-stat"><div class="k">走行距離</div><div class="v">${Math.round(sum('distanceKm')*10)/10}<small>km</small></div></div><div class="d-stat"><div class="k">手配料の受け取り</div><div class="v">${rows.filter(r => r.feeReceived).length}<small>／${rows.length}件</small></div></div></div>
    <p class="h-sec">今日の送迎</p>
    ${rows.length ? `<div class="list">${rows.map(r => `<div class="li"><span class="li-main"><span class="li-title">${T.hm(r.doneAt)}　${esc(r.pickup.address || r.pickup.label)}</span><br><span class="li-sub">→ ${esc(r.dest ? r.dest.label : '—')}・${r.distanceKm}km・${r.fare != null ? T.yen(r.fare) : '代行料未入力'}${r.parkingFee ? `・立替${T.yen(r.parkingFee)}` : ''}</span>${r.rating ? `<br><span class="li-sub stars-s">${'★'.repeat(r.rating.stars)}${(r.rating.tags || []).length ? ' ' + esc(r.rating.tags.join('・')) : ''}</span>` : ''}</span>${r.feeReceived ? '' : '<span class="badge badge-ng">手配料未受領</span>'}</div>`).join('')}</div>`
      : `<div class="d-card" style="text-align:center"><p class="muted small">今日の送迎はまだありません</p></div>`}
    <p class="hint">営業日は昼12時から翌昼12時までです。送迎完了の入力から日報が自動でできます。</p>`;
}

/* ---------- この車 ---------- */
function vCar(){
  const c = me(); const db = T.load(); const op = db.operators.find(o => o.id === c.opId);
  return `<header class="d-head"><button class="btn btn-text" data-act="view" data-arg="home" style="padding-left:0">${ico('back')}戻る</button><span class="co">${c.no}号車</span></header>
    <h1 class="d-title">この車の情報</h1>
    <div class="d-card stack"><dl class="kv"><dt>会社</dt><dd>${esc(op.name)}</dd><dt>随伴車</dt><dd>${c.no}号車（${esc(TJob.bodyName(c.body))}・${esc(TJob.colorOf(c.color).name)}・${esc(c.plate)}）</dd><dt>乗務員</dt><dd>${esc(c.crew.join('・'))}</dd><dt>運転できる車</dt><dd>AT${c.mt ? '・MT' : ''}${c.lhd ? '・左ハンドル' : ''}</dd></dl>
      <p class="hint">乗務員の名前・運転できる車の変更は、会社（事務所）の画面から行います。</p></div>
    <a class="btn btn-ghost btn-block" href="tel:${esc(op.phone.replace(/-/g,''))}">${ico('phone')}事務所に電話する</a>
    <button class="btn btn-text" data-act="unlink" style="justify-self:center">この端末での利用を終える</button>`;
}

/* ---------- 描画 ---------- */
function render(){
  if (params.get('link')){ app.innerHTML = vLink(); return; }
  if (!me()){ offer.close(); app.innerHTML = vLogin(); return; }
  const html = S.view === 'list' ? vList() : S.view === 'car' ? vCar() : vHome();
  const st = window.scrollY; app.innerHTML = `<main class="d-main" id="main">${html}</main>`; window.scrollTo(0, st);
}
let lastSig = '';
function sig(){
  const c = me(); if (!c) return 'out';
  const db = T.load(); const op = db.operators.find(o => o.id === c.opId);
  const mine = myJobs(db, c).map(x => x.r.id + x.r.events.length + x.u.status + (x.u.keyAt || '') + (x.r.messages || []).length).join();
  return [c.status, op.open, mine, S.view].join('|');
}
let seenMsg = {};
function onServer(){
  const s = sig(); if (s !== lastSig && !document.querySelector('.scrim')){ lastSig = s; render(); }
  // お客様からのメッセージは、画面のどこにいても知らせる
  const c = me(); if (c){ myJobs(T.load(), c).forEach(({ r }) => { const ms = (r.messages || []).filter(m => m.from === 'user'); const n = seenMsg[r.id] ?? (seenMsg[r.id] = ms.length); if (ms.length > n){ ms.slice(n).forEach(m => UI.toast('お客様からのメッセージ', m.text)); seenMsg[r.id] = ms.length; } }); }
  offer.check();
}
app.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act],[data-job]'); if (!b) return;
  const c = me(); const db = T.load();
  if (b.dataset.job){
    const r = db.requests.find(x => x.id === b.dataset.arg);
    if (b.dataset.job === 'key'){ const res = await UI.submit(b, (key) => T.api.keyReceived(r.id, c.id, key)); if (res && res.ok) UI.toast('鍵を受け取りました', 'お客様へ「まもなくお車が到着します」とお知らせしました'); }
    if (b.dataset.job === 'fix') await TJob.fixPickup(r, c.id, b);
    if (b.dataset.job === 'msg'){ const res = await UI.submit(b, (key) => T.api.message(r.id, 'car', b.dataset.text, key)); if (res && res.ok) UI.toast('お客様に送りました', b.dataset.text); }
    if (b.dataset.job === 'done'){
      const res = await TJob.complete(r, c.id, b);
      if (res && res.ok){
        const v = await UI.dialog({ title: '日報に登録しました', body: '待機に戻ると、また依頼が届くようになります。', actions: [{ label: '確認して受付を再開する', value: 'idle', kind: 'primary', lg: true }, { label: '稼働を終了する', value: 'off' }], dismissValue: 'idle' });
        await T.api.setCarStatus(c.id, v);
        S.view = 'home';
        UI.toast(v === 'idle' ? '待機に戻りました。次の依頼を受けられます' : '稼働を終了しました');
      }
    }
    if (b.dataset.job === 'cantgo'){
      const ok = await UI.confirm2('行けなくなりましたか？', '同じ会社の空いている車に替えます。空きがなければ、別の代行会社を探し直します（この依頼の利用料はかかりません）。', '行けなくなった', 'navy');
      if (!ok) return;
      const res = await UI.submit(b, (key) => T.api.cantGo(r.id, c.id, key));
      if (res && res.ok) UI.toast(res.swapped ? '同じ会社の別の車に替えました' : '別の代行会社を探し直しています', '待機に戻りました');
    }
    return;
  }
  const a = b.dataset.act, arg = b.dataset.arg;
  switch (a){
    case 'redeem': {
      const res = await UI.submit(b, () => T.api.redeemCarLink(params.get('link')));
      if (res && res.ok){ T.session.set('car', { carId: res.carId, at: T.now() }); history.replaceState(null, '', location.pathname); params.delete('link'); UI.toast('この端末を登録しました'); lastSig = ''; render(); }
      else UI.toast('このリンクは使えません', '期限切れか、すでに使われています。事務所に新しいリンクをもらってください');
      break;
    }
    case 'pickOp': S.pickOp = arg || null; render(); break;
    case 'login': T.session.set('car', { carId: arg, at: T.now() }); T.heartbeat(arg); S.view = 'home'; lastSig = ''; render(); break;
    case 'view': S.view = arg; render(); window.scrollTo(0,0); break;
    case 'status': {
      if (arg === 'off' && !await UI.confirm2('稼働を終了しますか？', '終了すると新しい依頼は届かなくなります。', '稼働を終了する', 'navy')) break;
      const res = await UI.submit(b, () => T.api.setCarStatus(c.id, arg));
      if (res && res.ok) UI.toast(arg === 'idle' ? '稼働を開始しました' : '稼働を終了しました');
      else if (res) UI.toast(res.reason === 'stopped' ? 'この車両は事務所で停止されています' : '送迎中は変えられません');
      break;
    }
    case 'unlink': if (await UI.confirm2('この端末での利用を終えますか？', 'もう一度使うには、事務所から新しいリンクをもらいます。', '利用を終える', 'navy')){ if (c.status === 'idle') await T.api.setCarStatus(c.id, 'off'); T.session.set('car', null); S.pickOp = null; offer.close(); render(); } break;
  }
});

T.subscribe(onServer);
setInterval(() => {
  const c = me(); if (!c) return;
  T.heartbeat(c.id);     // 画面を開いている間は、この車をボットにしない
  offer.check();
  // 到着までの分数・稼働時間だけ更新
  if (S.view === 'home' && !document.querySelector('.scrim')){ const st = window.scrollY; const m = document.getElementById('main'); if (m){ const html = vHome(); if (m.dataset.h !== html){ m.innerHTML = html; m.dataset.h = html; window.scrollTo(0, st); } } }
}, 1000);
render(); lastSig = sig();
offer.check();
})();
