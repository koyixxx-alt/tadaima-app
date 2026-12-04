/* 店舗配車：QR（/shop/?t=トークン）で開く。迎車地点はお店に固定。台数を選んで、お客様の電話番号を入れて呼ぶ */
(function(){
const { esc, ico } = UI;
const D = T.D;
const app = document.getElementById('app');
const token = new URLSearchParams(location.search).get('t');
const blank = () => ({ phone:'', seat:'', cars:1, areaId:null, body:null, color:null, plate:'', mt:false, lhd:false });
const S = { f: blank(), step: 'pick', cur: null, showList: false, seen: {} };
let map = null, pinMk = null;

const shop = () => T.load().shops.find(s => s.member && s.token === token);
const bld = (id) => D.BUILDINGS.find(b => b.id === id);
const areaById = (id) => { for (const c of D.AREAS) for (const a of c.list) if (a.id === id) return { ...a, city: c.city }; return null; };
// 店舗QRは迎車地（ピン・住所・目印）が登録済み。スタッフは入力しなくてよい
const pickupOf = (s) => { const b = bld(s.building); const address = s.address || `和歌山市 ${b.name}`; return { kind:'shop', shopId: s.id, lat: b.lat, lng: b.lng, address, note: `${s.name}（${b.name} ${s.floor}）${s.memo ? '・' + s.memo : ''}`, label: `${s.name}（${address}）` }; };
const reqOf = (f, s) => { const area = f.areaId && areaById(f.areaId); return { pickup: pickupOf(s), dest: area ? { km: area.km, spread: area.spread } : { km: 6, spread: 8 }, conds: { mt: f.mt, lhd: f.lhd, cashless:false }, cars: f.cars }; };
const todays = (db, s) => db.requests.filter(r => r.shopId === s.id && !r.history && T.now() - r.createdAt < 12*3600000).sort((a,b) => b.createdAt - a.createdAt);
const carSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 16v-3l2-5h14l2 5v3"/><path d="M3 16h18v2H3z"/><circle cx="7" cy="16" r="2"/><circle cx="17" cy="16" r="2"/></svg>';

function vPick(){
  const list = T.load().shops.filter(s => s.member);
  return `<div class="s-pick"><div class="s-top">${TBrand.lockup({ cls: 'logo' })}<span class="role-pill">店舗配車</span></div>
    <h1>店舗のQRコードから開いてください</h1><p class="muted small">デモでは、下の加盟店を選んで試せます。</p>
    <div class="list">${list.map(s => `<a class="li" href="?t=${esc(s.token)}" style="text-decoration:none;color:inherit"><span class="li-main"><span class="li-title">${esc(s.name)}</span><br><span class="li-sub">${esc(bld(s.building).name)} ${esc(s.floor)}</span></span>${ico('chev','chev')}</a>`).join('')}</div></div>`;
}

/* ---------- 枠：全面の地図＋左上のお店チップ＋左下のパネル ---------- */
function shell(s){
  return `<div class="s-map" id="smap" aria-label="お店のまわりの地図"></div>
    <div class="s-chip">${TBrand.mark({ cls: 'mk' })}<span><b>${esc(s.name)}</b><small>${esc(bld(s.building).name)} ${esc(s.floor)}</small></span></div>
    <button class="s-list-btn" data-act="list" aria-expanded="false" id="listBtn"></button>
    <section class="s-panel" id="panel" aria-live="polite"></section>
    <section class="s-listp" id="listp" hidden></section>`;
}
function panelHtml(){
  const s = shop(); const db = T.load(); const f = S.f;
  const cur = S.cur && db.requests.find(r => r.id === S.cur);
  if (cur && ['searching','nominee_wait','matched'].includes(cur.status)) return vStatus(cur, db);
  if (cur && ['unmatched','cancelled','done'].includes(cur.status) && !S.dismissed) return vStatus(cur, db);
  const pk = pickupOf(s);
  const elig = T.eligible(db, reqOf(f, s));
  if (S.step === 'confirm'){
    const est = T.estimate(db, reqOf(f, s));
    const okPhone = /^0\d{9,10}$/.test(f.phone.replace(/-/g,''));
    return `<div class="p-head"><button class="icon-btn" data-act="back" aria-label="台数の選択に戻る">${ico('back')}</button><h2>お客様の情報</h2><span class="cnt">${f.cars}台</span></div>
      <label class="field"><span class="label">お客様の電話番号<span class="req">必須</span></span><input class="input num" id="phone" type="tel" inputmode="tel" value="${esc(f.phone)}" placeholder="090-1234-5678" maxlength="13" autocomplete="off"><span class="hint">成立のお知らせと料金のご案内は、タダイマからお客様へSMSでお送りします。</span></label>
      <label class="field"><span class="label">席番号・お名前<span class="opt">任意</span></span><input class="input" id="seat" value="${esc(f.seat)}" placeholder="例：カウンター3 / やまだ様" maxlength="20" autocomplete="off"></label>
      <label class="field"><span class="label">お帰り先<span class="opt">任意・わかれば</span></span><select class="select" id="area"><option value="">あとで乗務員に伝える</option>${D.AREAS.map(c => `<optgroup label="${esc(c.city)}">${c.list.map(a => `<option value="${a.id}" ${f.areaId === a.id ? 'selected' : ''}>${esc(c.city)} ${esc(a.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <details class="acc" ${S.carOpen ? 'open' : ''}><summary>お車の情報<span class="small muted" style="font-weight:500">任意${ico('plus')}</span></summary>
        <div class="stack" style="padding-bottom:var(--s3)">
          <div class="mini-grid" role="radiogroup" aria-label="形">${D.BODY_TYPES.map(b => `<button class="mini" role="radio" data-act="body" data-arg="${b.id}" aria-checked="${f.body === b.id}">${esc(b.name)}</button>`).join('')}</div>
          <div class="mini-grid" role="radiogroup" aria-label="色">${D.COLORS.map(c => `<button class="mini" role="radio" data-act="color" data-arg="${c.id}" aria-checked="${f.color === c.id}"><i style="background:${c.hex}"></i>${esc(c.name)}</button>`).join('')}</div>
          <input class="input num" id="plate" value="${esc(f.plate)}" placeholder="車両番号（例：12-34）" maxlength="8" aria-label="車両番号">
          <div class="row" style="gap:var(--s5)">${[['mt','MT車'],['lhd','左ハンドル']].map(([k,l]) => `<span class="row" style="gap:var(--s2)"><button class="switch" role="switch" data-act="cond" data-arg="${k}" aria-checked="${f[k]}" aria-labelledby="sw-${k}"></button><span id="sw-${k}" class="small">${l}</span></span>`).join('')}</div>
        </div></details>
      <div class="est"><div><div class="small muted" style="font-weight:700">運賃の目安${f.cars > 1 ? '・1台あたり' : ''}</div><div class="v">約${est.min.toLocaleString()}〜${est.max.toLocaleString()}円</div><div class="n">最終金額は代行会社が決定します</div></div>
        ${elig[0] ? `<div style="text-align:right"><div class="small muted">最短</div><div class="v">約${elig[0].eta}分</div></div>` : ''}</div>
      <button class="btn btn-primary btn-block btn-lg" data-act="send" ${okPhone && elig.length ? '' : 'disabled'}>代行を呼ぶ ${f.cars}台</button>
      ${!elig.length ? `<p class="badge badge-ng">いま${f.cars}台で受けられる代行会社がありません</p>` : ''}`;
  }
  return `<div class="p-sec"><div class="k">お迎え場所</div><div class="pick-row">${ico('pin')}<div><b>${esc(s.name)}</b><span>${esc(s.memo || pk.address)}</span></div></div></div>
    <div class="p-sec"><div class="k" id="carsL">何台呼びますか</div>
      <div class="cars-sel"><span class="cars-ic" aria-hidden="true">${carSvg}</span><div class="cars-btns" role="radiogroup" aria-labelledby="carsL">${[1,2,3,4].map(n => `<button role="radio" data-act="cars" data-arg="${n}" aria-checked="${f.cars === n}">${n}</button>`).join('')}</div></div>
      ${f.cars > 1 ? `<p class="hint">同じ会社が${f.cars}台で向かいます。2台目以降のお車と帰り先は、それぞれ乗務員にお伝えください。</p>` : ''}</div>
    <button class="btn btn-primary btn-block btn-lg" data-act="next" ${elig.length ? '' : 'disabled'}>代行を呼ぶ ${f.cars}台</button>
    ${!elig.length ? `<p class="small" style="color:var(--ng);font-weight:700">いま${f.cars}台で受けられる代行会社がありません${f.cars > 1 ? '。台数を減らすと見つかることがあります' : ''}</p>` : ''}`;
}
function vStatus(r, db){
  const op = r.opId && db.operators.find(o => o.id === r.opId);
  const n = r.cars || 1; const units = T.unitsOf(r);
  const who = r.customer.seat || r.customer.phone;
  if (['searching','nominee_wait'].includes(r.status)){
    const w = r.waves[r.waves.length-1]; const left = w ? Math.max(0, Math.ceil((w.at + T.WAVE_MS - T.now())/1000)) : 15;
    return `<div class="p-head"><h2>代行を探しています</h2><span class="cnt num">0/${n}台</span></div>
      <p class="small muted">${esc(who)}・近い会社から順にお願いしています（${r.waves.length || 1}回目・あと<span data-left="${r.id}">${left}</span>秒）</p>
      <ul class="unit-rows">${Array.from({ length: n }, (_, i) => `<li><span class="spin" aria-hidden="true"></span><b>${i+1}台目</b><span>近い会社に確認中</span></li>`).join('')}</ul>
      <button class="btn btn-ghost btn-block" data-act="cancel" data-arg="${r.id}">やめる</button>`;
  }
  if (r.status === 'matched'){
    return `<div class="p-head"><h2>${esc(op.name)}が向かっています</h2><span class="cnt num ok">${n}/${n}台</span></div>
      <p class="small muted">${esc(who)}・<a href="tel:${esc(op.phone.replace(/-/g,''))}">${esc(op.phone)}</a></p>
      <ul class="unit-rows">${units.map(u => `<li class="${u.status === 'done' ? 'done' : 'go'}"><span class="u-ic">${u.status === 'done' ? ico('check') : carSvg}</span><b>${u.no}台目</b><span>${u.status === 'done' ? '送迎完了' : esc(T.carLabel(db, u.carId))}</span>${u.status === 'done' ? '' : `<em class="num"><span data-eta="${r.id}">${T.simLeft(r.arriveAt)}</span>分</em>`}</li>`).join('')}</ul>
      ${r.keyAt ? '<span class="badge badge-accent">鍵を受け取りました。まもなくお車が店の前に着きます</span>' : r.soonAt ? '<span class="badge badge-accent">まもなく乗務員が鍵を受け取りに伺います。お客様にお声がけください</span>' : ''}
      <div class="row"><button class="btn btn-ghost" data-act="cancel" data-arg="${r.id}" style="flex:1">取り消す</button><button class="btn btn-navy" data-act="newReq" style="flex:1.4">ほかのお客様を呼ぶ</button></div>`;
  }
  const end = r.status === 'done' ? [`${ico('check')}送迎が完了しました`, 'ok'] : r.status === 'cancelled' ? ['取り消しました', ''] : ['受けられる代行が見つかりませんでした', 'ng'];
  return `<div class="p-head"><h2 class="${end[1]}">${end[0]}</h2></div><p class="small muted">${esc(who)}・${n}台</p>
    ${r.status === 'unmatched' ? `<button class="btn btn-primary btn-block" data-act="retry" data-arg="${r.id}">もう一度探す</button>` : ''}
    <button class="btn btn-ghost btn-block" data-act="newReq">新しく呼ぶ</button>`;
}
function listHtml(){
  const s = shop(); const db = T.load(); const mine = todays(db, s);
  return `<div class="p-head"><h2>このお店からの依頼（今日）</h2><button class="icon-btn" data-act="list" aria-label="閉じる">${ico('close')}</button></div>
    ${mine.length ? mine.map(r => { const st = { searching:'探しています', nominee_wait:'探しています', matched:'向かっています', done:'送迎完了', cancelled:'取り消し', unmatched:'見つからず' }[r.status] || r.status;
      return `<button class="li" data-act="open" data-arg="${r.id}"><span class="li-main"><span class="li-title">${esc(r.customer.seat || r.customer.phone)}${r.cars > 1 ? `（${r.cars}台）` : ''}</span><br><span class="li-sub num">${T.hm(r.createdAt)}・#${esc(r.code)}</span></span><span class="badge ${r.status === 'matched' ? 'badge-navy' : r.status === 'done' ? 'badge-ok' : r.status === 'unmatched' ? 'badge-ng' : ''}">${st}</span></button>`; }).join('') : '<p class="muted small">まだ依頼はありません</p>'}`;
}

/* ---------- 地図 ---------- */
function mountMap(s){
  const el = document.getElementById('smap'); const pk = pickupOf(s);
  map = TMap.mount(el, { center: pk, zoom: 16 });
  if (map.map){
    pinMk = L.marker([pk.lat, pk.lng], { icon: L.divIcon({ className: '', iconSize: [44,52], iconAnchor: [22,50], html: `<div class="shop-pin"><div class="tip" id="pinTip"></div>${UI.pinSvg}</div>` }), keyboard:false, interactive:false }).addTo(map.map);
    setTimeout(() => { map.invalidate(); center(); }, 60);
  }
}
function center(){
  if (!map || !map.map) return;
  const pk = pickupOf(shop()); const p = document.getElementById('panel');
  map.map.setView([pk.lat, pk.lng], 16, { animate: false });
  const wide = innerWidth >= 760;
  if (p) map.map.panBy(wide ? [-(p.offsetWidth + 24) / 2, 0] : [0, p.offsetHeight / 2 - 20], { animate: false });
}
function updateMap(){
  if (!map) return;
  const s = shop(); const db = T.load();
  const cur = S.cur && db.requests.find(r => r.id === S.cur);
  const elig = T.eligible(db, reqOf({ ...S.f, cars: 1 }, s));
  map.setCars(elig.slice(0, 8).map(x => ({ ...T.livePos(x.car), eta: x.eta })));
  const tip = document.getElementById('pinTip'); if (!tip) return;
  const searching = cur && ['searching','nominee_wait'].includes(cur.status);
  tip.innerHTML = `<b>${esc(s.name)}</b><span>${searching ? '代行を探しています…' : cur && cur.status === 'matched' ? `${esc(T.opName(db, cur.opId))}が向かっています` : elig.length ? `近くに空車 ${elig.length}社・最短 約${elig[0].eta}分` : 'いま受付中の代行はいません'}</span>`;
  tip.classList.toggle('busy', !!searching);
}

/* ---------- 描画 ---------- */
function render(){
  const pn = document.getElementById('panel'); if (!pn) return;
  const act = document.activeElement && document.activeElement.id; const pos = act && document.activeElement.selectionStart;
  const open = !!pn.querySelector('details[open]');
  pn.innerHTML = panelHtml();
  if (open && pn.querySelector('details')) pn.querySelector('details').open = true;
  if (act){ const el = document.getElementById(act); if (el && pn.contains(el)){ el.focus({ preventScroll:true }); try { el.setSelectionRange(pos, pos); } catch(e){} } }
  const db = T.load(); const n = todays(db, shop()).length;
  const lb = document.getElementById('listBtn'); lb.innerHTML = `${ico('history')}今日の依頼<span class="num">${n}</span>`; lb.setAttribute('aria-expanded', S.showList);
  const lp = document.getElementById('listp'); lp.hidden = !S.showList; if (S.showList) lp.innerHTML = listHtml();
  updateMap();
}
function boot(){
  if (!token){ document.body.classList.add('plain'); app.innerHTML = vPick(); return; }
  const s = shop();
  if (!s){ document.body.classList.add('plain'); app.innerHTML = `<div class="s-pick"><h1>このQRコードは使えません</h1><p class="muted small">お手数ですが、タダイマ運営にお問い合わせください。</p></div>`; return; }
  // 開き直したときは、進行中の依頼をそのまま表示する
  const live = todays(T.load(), s).find(r => ['searching','nominee_wait','matched'].includes(r.status));
  if (live) S.cur = live.id;
  T.load().requests.filter(r => r.shopId === s.id).forEach(r => S.seen[r.id] = r.events.length);
  app.innerHTML = shell(s);
  render(); mountMap(s); updateMap();
}
// 状態の変化をお店にも知らせる
function notify(){
  const s = shop(); if (!s) return; const db = T.load();
  db.requests.filter(r => r.shopId === s.id && !r.history).forEach(r => {
    const n = S.seen[r.id] ?? (S.seen[r.id] = r.events.length);
    r.events.slice(n).forEach(e => {
      const who = r.customer.seat || r.customer.phone;
      if (e.type === 'sms') UI.toast(`SMS：${e.to}`, e.text, { sms: true });
      else if (['matched','soon','key','done','unmatched','reassign','unit_done','research'].includes(e.type)) UI.toast(`${who}：${e.text}`, e.sub);
    });
    S.seen[r.id] = r.events.length;
  });
}
app.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, arg = b.dataset.arg, f = S.f;
  if (a === 'cars'){ f.cars = +arg; render(); }
  if (a === 'next'){ S.step = 'confirm'; render(); center(); setTimeout(() => { const p = document.getElementById('phone'); if (p) p.focus(); }, 30); }
  if (a === 'back'){ S.step = 'pick'; render(); center(); }
  if (a === 'body'){ f.body = f.body === arg ? null : arg; render(); }
  if (a === 'color'){ f.color = f.color === arg ? null : arg; render(); }
  if (a === 'cond'){ f[arg] = !f[arg]; render(); }
  if (a === 'list'){ S.showList = !S.showList; render(); if (S.showList) document.querySelector('#listp .icon-btn').focus(); else document.getElementById('listBtn').focus(); }
  if (a === 'open'){ S.cur = arg; S.dismissed = false; S.showList = false; render(); }
  if (a === 'newReq'){ S.cur = null; S.dismissed = true; S.step = 'pick'; render(); center(); }
  if (a === 'send'){
    const s = shop(); const area = f.areaId && areaById(f.areaId);
    const input = { source:'shop', shopId: s.id, mode:'fast', pickup: pickupOf(s),
      dest: area ? { areaId: area.id, label: `${area.city} ${area.name}`, km: area.km, spread: area.spread } : null,
      conds: { mt: f.mt, lhd: f.lhd, cashless:false }, cars: f.cars,
      vehicle: f.body || f.color || f.plate ? { body: f.body || 'other', color: f.color || 'other', plate: f.plate.trim(), model:'', parking: 'shop', parkingNote: s.parking || '' } : null,
      customer: { phone: f.phone.trim(), kana:'', seat: f.seat.trim() } };
    const res = await UI.submit(b, (key) => T.api.createRequest(input, key));
    if (res && res.ok){ S.f = blank(); S.step = 'pick'; S.cur = res.id; S.dismissed = false; UI.toast('代行を探しはじめました', 'お客様へはSMSでお知らせします'); render(); center(); }
  }
  if (a === 'cancel'){
    const ok = await UI.confirm2('この依頼をやめますか？', '代行会社へのお願いを止めます。', 'やめる', 'navy');
    if (ok){ const res = await UI.submit(b, (key) => T.api.cancel(arg, 'shop', key)); if (res && !res.ok) UI.toast('取り消せませんでした', '代行会社に直接お伝えください'); }
  }
  if (a === 'retry'){
    const r = T.load().requests.find(x => x.id === arg);
    const res = await UI.submit(b, (key) => T.api.createRequest({ source:'shop', shopId: r.shopId, mode:'fast', pickup: r.pickup, dest: r.dest, conds: r.conds, cars: r.cars, vehicle: r.vehicle, customer: r.customer }, key));
    if (res && res.ok){ S.cur = res.id; UI.toast('もう一度探しはじめました'); render(); }
  }
});
app.addEventListener('input', (e) => {
  const id = e.target.id;
  if (id === 'phone'){ S.f.phone = e.target.value; const btn = app.querySelector('[data-act=send]'); const ok = /^0\d{9,10}$/.test(S.f.phone.replace(/-/g,'')); if (btn){ if (ok && !app.querySelector('#panel .badge-ng')) btn.removeAttribute('disabled'); else btn.setAttribute('disabled',''); } }
  if (id === 'seat') S.f.seat = e.target.value;
  if (id === 'plate') S.f.plate = e.target.value;
});
app.addEventListener('change', (e) => { if (e.target.id === 'area'){ S.f.areaId = e.target.value || null; render(); } });
app.addEventListener('toggle', (e) => { if (e.target.matches && e.target.matches('#panel details')) S.carOpen = e.target.open; }, true);
T.subscribe(() => { notify(); if (!document.querySelector('.scrim') && !(document.activeElement && document.activeElement.matches('#panel input, #panel select'))) render(); else updateMap(); });
setInterval(() => {
  document.querySelectorAll('[data-eta]').forEach(el => { const r = T.load().requests.find(x => x.id === el.dataset.eta); if (r) el.textContent = T.simLeft(r.arriveAt); });
  document.querySelectorAll('[data-left]').forEach(el => { const r = T.load().requests.find(x => x.id === el.dataset.left); const w = r && r.waves[r.waves.length-1]; if (w) el.textContent = Math.max(0, Math.ceil((w.at + T.WAVE_MS - T.now())/1000)); });
}, 1000);
addEventListener('resize', () => { if (map){ map.invalidate(); } });
boot();
})();
