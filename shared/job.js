/* 案件まわりの共通部品（随伴車画面・業者画面で共用）
   案件カード／着信（受ける・見送る 15秒）／送迎完了の入力 */
(function(){
const { esc, ico } = UI;
const D = T.D;
const colorOf = (id) => D.COLORS.find(c => c.id === id) || D.COLORS[D.COLORS.length-1];
const bodyName = (id) => (D.BODY_TYPES.find(b => b.id === id) || {}).name || '';
const parkingLabel = { shop:'お店の駐車場', map:'地図で指定', tell:'乗務員に伝える' };
const condText = (c) => [c && c.mt ? 'MT' : 'AT', c && c.lhd ? '左ハンドル' : '', c && c.cashless ? 'キャッシュレス希望' : ''].filter(Boolean).join('・');
const estText = (r) => r.estimate && r.estimate.single ? T.yen(r.estimate.single) : r.estimate ? `${T.yen(r.estimate.min)}〜${T.yen(r.estimate.max)}` : '—';
const mapsUrl = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
const LATE_MIN = 45;   // 送迎完了の押し忘れを知らせるまでの分数
const FLOORS = ['1F','2F','3F','4F','5F','6F','7F','8F'];

/* 迎車地点（店名・建物・階）を直す。直した店は店舗マスタにたまり、次から利用者の検索に出る */
async function fixPickup(r, carId, btn){
  const p = r.pickup;
  const near = D.BUILDINGS.map(b => ({ b, d: T.km(p, b) })).sort((a, b) => a.d - b.d);
  const v = await UI.dialog({ title: '店名・階を直す', body: 'お客様に確かめた内容を入れてください。次から、この店は利用者の検索に出ます。',
    html: `<div class="stack" style="margin-top:var(--s4)">
      <label class="field"><span class="label">店名</span><input class="input" id="fxN" maxlength="30" placeholder="例：居酒屋 灯り"></label>
      <label class="field"><span class="label">建物</span><select class="select" id="fxB"><option value="">建物なし（路面店など）</option>${near.map(x => `<option value="${x.b.id}" ${x === near[0] && x.d < 0.3 ? 'selected' : ''}>${esc(x.b.name)}（${x.d < 1 ? Math.round(x.d*1000) + 'm' : x.d.toFixed(1) + 'km'}）</option>`).join('')}</select></label>
      <div class="field"><span class="label" id="fxFL">階</span><div class="chips" role="radiogroup" aria-labelledby="fxFL">${FLOORS.map(f => `<button type="button" class="chip" role="radio" data-fx="${f}" aria-checked="${p.floor === f}">${f}</button>`).join('')}</div></div></div>`,
    actions: [{ label: '保存する', kind: 'navy', collect: (d) => {
      const name = d.querySelector('#fxN').value.trim(), fl = d.querySelector('[data-fx][aria-checked="true"]');
      if (!name && !fl){ d.querySelector('#fxN').focus(); UI.toast('店名か階を入れてください'); return false; }
      return { name, building: d.querySelector('#fxB').value, floor: fl ? fl.dataset.fx : '' };
    } }, { label: 'やめる', value: null }] });
  if (!v) return null;
  const res = await UI.submit(btn, (key) => T.api.correctPickup(r.id, carId, v, key));
  if (res && res.ok) UI.toast('迎車場所を直しました', v.name && v.building ? '店舗マスタにも登録しました' : '');
  return res;
}
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-fx]'); if (!c) return;
  c.parentElement.querySelectorAll('[data-fx]').forEach(x => x.setAttribute('aria-checked', x === c ? 'true' : 'false'));
});

/* 案件カード。mode: 'car'（随伴車の端末）/'office'（事務所）
   複数台の依頼では、随伴車には自分の1台分（unit）だけを出す */
function card(r, mode, unitIn){
  const db = T.load();
  const units = T.unitsOf(r);
  const u = unitIn || units[0];
  const multi = units.length > 1;
  const first = u.no === 1;
  const v = first ? r.vehicle : null;
  const left = T.simLeft(r.arriveAt);
  const plate = v && v.plate ? v.plate.replace(/\D/g,'').slice(-4) : '';
  const uSt = (x) => x.status === 'done' ? '<span class="badge badge-ok">完了</span>' : x.keyAt ? '<span class="badge badge-navy">送迎中</span>' : '<span class="badge badge-navy">迎車中</span>';
  // 送迎完了の押し忘れ：鍵の受け取り（なければ成立）からデモ時間で45分
  const lateMin = (x) => x.status === 'done' ? 0 : Math.floor((T.now() - (x.keyAt || r.matchedAt)) * T.SPEED / 60000);
  const late = (mode === 'car' ? [u] : units).filter(x => lateMin(x) >= LATE_MIN);
  const shop = r.pickup.shopId && db.shops.find(s => s.id === r.pickup.shopId);
  const crewRow = (x) => { const c = db.cars.find(y => y.id === x.carId);
    return `<div class="row" style="gap:var(--s3);flex-wrap:wrap"><span class="car-no">${c ? c.no : '?'}</span><div style="flex:1;min-width:150px"><b>${multi ? `${x.no}台目　` : ''}${c ? c.no + '号車' : ''}</b> ${uSt(x)}<br><span class="small muted">${esc(c ? c.crew.join('・') : '')}</span></div>
      ${mode === 'office' ? `<div class="row" style="gap:4px"><a class="btn btn-ghost mini-btn" href="tel:${esc(c ? c.phone.replace(/-/g,'') : '')}" aria-label="${c ? c.no : ''}号車に電話">${ico('phone')}</a>${x.status === 'matched' ? `<button class="btn btn-ghost mini-btn" data-job="reassign" data-arg="${r.id}" data-unit="${x.no}">担当を替える</button>` : ''}</div>` : ''}</div>`; };
  return `<article class="job" aria-label="案件 ${esc(r.code)}">
    <div class="job-top"><div class="row" style="gap:var(--s2);flex-wrap:wrap">${uSt(mode === 'office' ? { status: r.status === 'done' ? 'done' : 'matched' } : u)}${multi ? `<span class="badge badge-accent">${units.length}台口${mode === 'car' ? `・${u.no}台目` : ''}</span>` : ''}${r.mode === 'nominate' ? '<span class="badge">指名</span>' : ''}${r.source === 'shop' ? '<span class="badge">店舗配車</span>' : ''}<span class="tiny muted num">#${esc(r.code)}</span></div>
      <span class="small">${left <= 0 ? '<b>到着時刻です</b>' : `<b class="num" style="font-size:20px">${left}</b>分で到着予定`}</span></div>
    ${mode === 'office' ? `<div class="job-sec">${units.map(crewRow).join('<hr class="divider" style="margin:0">')}</div>` : ''}
    ${multi && mode === 'car' ? `<div class="job-sec small"><p>同じ場所から<b>${units.length}台</b>のご依頼です。ほかの台：${units.filter(x => x.no !== u.no).map(x => `${x.no}台目 ${esc(T.carLabel(db, x.carId))}`).join('、')}</p></div>` : ''}
    <div class="job-sec"><div class="cust"><div><div class="lbl">${multi ? 'ご依頼の方' : 'お客様'}</div><div class="name">${esc(r.customer.kana || 'お名前なし')}${r.customer.seat ? `<span class="badge" style="margin-left:6px">${esc(r.customer.seat)}</span>` : ''}</div><div class="tel copyable">${esc(r.customer.phone)}</div></div>
      <a class="call" href="tel:${esc(r.customer.phone.replace(/-/g,''))}" aria-label="お客様に電話する">${ico('phone')}</a></div></div>
    ${(r.messages || []).length || (mode === 'car' && u.status !== 'done') ? `<div class="job-sec msg-sec"><div class="lbl">お客様とのメッセージ</div>
      ${(r.messages || []).length ? `<div class="msg-list">${r.messages.slice(-4).map(m => `<div class="msg ${m.from}"><span>${m.from === 'user' ? 'お客様：' : '乗務員：'}${esc(m.text)}</span><small class="num">${T.hm(m.t)}</small></div>`).join('')}</div>` : '<p class="small muted">まだメッセージはありません</p>'}
      ${mode === 'car' && u.status !== 'done' ? `<div class="chips">${['到着しました','あと5分ほどで着きます','お店の場所を教えてください','お店の前でお待ちください'].map(t => `<button class="chip" data-job="msg" data-arg="${r.id}" data-text="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}</div>` : ''}
    ${late.length ? `<div class="alert ng late">${ico('alert')}<div>送迎完了の押し忘れはありませんか？<br><span class="small">${late.map(x => `${multi ? x.no + '台目：' : ''}${x.keyAt ? '鍵の受け取り' : '成立'}から${lateMin(x)}分`).join('　')}</span></div></div>` : ''}
    <div class="job-sec"><div class="lbl">お迎え場所</div><div class="big copyable">${esc(r.pickup.address || r.pickup.label)}</div>
      ${r.pickup.note ? `<p class="small">目印：<b>${esc(r.pickup.note)}</b></p>` : ''}
      ${r.pickup.needsCheck ? `<div class="need-check"><span class="badge badge-accent">要確認</span><span>${esc(r.pickup.missing || '店名・階')}がわかっていません。お客様に電話で確かめてください。</span></div>` : ''}
      ${shop && shop.photoData ? `<figure class="meet-photo"><img src="${shop.photoData}" alt="合流地点の写真"><figcaption>合流地点の写真（${esc(shop.name)}）</figcaption></figure>` : ''}
      ${r.source !== 'shop' && r.status === 'matched' ? `<button class="btn btn-ghost fix-btn" data-job="fix" data-arg="${r.id}">${r.pickup.needsCheck ? '確かめた店名・階を入れる' : '店名・階を直す'}</button>` : ''}
      ${mode === 'car' ? `<a class="btn btn-ghost" href="${mapsUrl(r.pickup)}" target="_blank" rel="noopener" style="justify-self:start;min-height:48px;font-size:14px">${ico('map')}地図アプリで開く</a>` : ''}</div>
    <div class="job-sec"><dl class="kv" style="font-size:15px"><dt>帰る方面</dt><dd>${first ? esc(r.dest ? r.dest.label + (r.dest.address ? ' ' + r.dest.address : '') : '乗務員に伝える') : 'お客様に確かめてください'}</dd><dt>台数</dt><dd>${r.cars}台</dd><dt>条件</dt><dd>${esc(condText(r.conds))}</dd><dt>運賃の目安</dt><dd>${estText(r)}${multi ? '（1台あたり）' : ''}</dd></dl></div>
    <div class="job-sec"><div class="lbl">${first ? 'お客様のお車' : `${u.no}台目のお車`}</div>
      ${v ? `<div class="car-box"><div class="car-img">${TCar.pic(v)}<span class="img-tag">イメージ</span></div>
        <div class="plate-big" aria-label="車両番号 下4桁 ${plate || 'なし'}"><span class="pt">車両番号 下4桁</span><span class="pn">${plate ? esc(plate.padStart(4,'・')) : '—'}</span></div></div>
        <div class="small"><b>${esc([v.model, colorOf(v.color).name, bodyName(v.body)].filter(Boolean).join('・'))}</b>${v.plate ? `（${esc(v.plate)}）` : ''}</div>
        <div class="small">駐車場所：<b>${esc(parkingLabel[v.parking] || '未指定')}</b>${v.parkingNote ? '　' + esc(v.parkingNote) : ''}</div>
        <p class="hint">画像はイメージです。必ず車両番号で確かめてください。</p>`
      : `<p class="small muted">${first ? 'お車の情報は未登録です。' : '2台目以降のお車は、'}お客様に確かめてください。</p>`}</div>
    <div class="job-act">
      ${mode === 'car' ? (!u.keyAt ? `<p class="auto-note">${ico('info')}<span>到着の2分前に、お客様へ「まもなく鍵を受け取りにまいります」と自動でお知らせします${r.soonAt ? '（送信済み）' : ''}。</span></p>
          <button class="btn btn-primary btn-block btn-lg" data-job="key" data-arg="${r.id}">${ico('check')}鍵を受け取りました</button>
          <p class="hint" style="text-align:center">押すと、お客様へ「まもなくお車が到着します」とお知らせします。</p>`
        : `<p class="auto-note">${ico('check')}<span>鍵を受け取りました（${T.hm(u.keyAt)}）。送迎が終わったら「送迎完了」を押してください。</span></p>
          <button class="btn btn-primary btn-block btn-lg" data-job="done" data-arg="${r.id}">${ico('flag')}送迎完了</button>`) + `
          <button class="btn btn-text btn-block" data-job="cantgo" data-arg="${r.id}" style="color:var(--ng)">行けなくなった</button>`
      : `<p class="auto-note">${ico('info')}<span>送迎完了は随伴車の乗務員が操作します。連絡がつかない時は「担当を替える」を使ってください。</span></p>`}
    </div></article>`;
}

/* 送迎完了（距離・代行料・立替 → 手配料の受領確認） */
async function complete(r, carId, btn){
  const db = T.load(); const op = db.operators.find(o => o.id === r.opId);
  const guess = (r.dest && r.dest.km) || '';
  const v = await UI.dialog({ title: '送迎完了', body: `${r.pickup.address || r.pickup.label} → ${r.dest ? r.dest.label : '送迎先'}`,
    html: `<div class="stack" style="margin-top:var(--s4)">
      <label class="field"><span class="label">走行距離<span class="req">必須</span></span><div class="row"><input class="input num" id="cd" type="text" inputmode="decimal" maxlength="5" value="${guess}"><span>km</span></div><span class="hint" id="cdFare">${guess ? `料金表では ${T.yen(T.fareOf(op, guess))}` : ''}</span></label>
      <label class="field"><span class="label">代行料<span class="opt">空欄なら料金表から自動</span></span><div class="row"><input class="input num" id="cf" type="number" inputmode="numeric" min="0" step="100"><span>円</span></div></label>
      <label class="field"><span class="label">立替駐車場代<span class="opt">任意</span></span><div class="row"><input class="input num" id="cp" type="number" inputmode="numeric" min="0" max="10000" step="100" value="0"><span>円</span></div></label></div>`,
    actions: [{ label: '次へ', kind: 'navy', lg: true, collect: (d) => {
      const km = toKm(d.querySelector('#cd').value);
      if (!(km >= 0 && km <= 200)){ d.querySelector('#cd').focus(); UI.toast('走行距離を入れてください', '0〜200kmの数字'); return false; }
      const fare = d.querySelector('#cf').value === '' ? T.fareOf(op, km) : Math.max(0, parseInt(d.querySelector('#cf').value, 10) || 0);
      const pf = Math.max(0, Math.min(10000, parseInt(d.querySelector('#cp').value, 10) || 0));
      return { distanceKm: Math.round(km*10)/10, fare, parkingFee: pf };
    } }, { label: 'やめる', value: null }] });
  if (!v) return null;
  const recv = await UI.dialog({ title: `お客様から手配料${T.FEE_USER}円を受け取りましたか？`, body: `代行料 ${T.yen(v.fare)}（${v.distanceKm}km）とは別にお預かりする手配料です。`,
    actions: [{ label: '受け取った', value: 'yes', kind: 'primary', lg: true }, { label: 'もらい忘れた／断られた', value: 'no', kind: 'ghost' }], dismissValue: null });
  if (!recv) return null;
  const res = await UI.submit(btn, (key) => T.api.complete(r.id, carId, { ...v, feeReceived: recv === 'yes' }, key));
  if (res && res.ok) UI.toast('送迎完了を記録しました', recv === 'yes' ? '日報に自動で記録しました' : '手配料は今月の請求から免除します');
  return res;
}
// 全角の数字でも受け付ける
const toKm = (s) => parseFloat(String(s).replace(/[０-９．]/g, x => String.fromCharCode(x.charCodeAt(0) - 0xFEE0)));
// 距離を入れたら、料金表からの代行料をその場で見せる
document.addEventListener('input', (e) => {
  if (e.target.id !== 'cd') return;
  const s = T.session.get('car'); const db = T.load(); const c = s && db.cars.find(x => x.id === s.carId);
  const op = c && db.operators.find(o => o.id === c.opId); const out = document.getElementById('cdFare');
  const km = toKm(e.target.value);
  if (op && out) out.textContent = km >= 0 && km <= 200 ? `料金表では ${T.yen(T.fareOf(op, km))}` : '';
});

/* ---------- 着信（受ける／見送る・15秒） ---------- */
function makeOffer(getMe){
  let el = null, shown = null; const answered = new Set();
  function current(){
    const me = getMe(); if (!me) return null; const db = T.load();
    return db.requests.find(r => ['searching','nominee_wait'].includes(r.status) && r.waves.length && (() => {
      const w = r.waves[r.waves.length-1];
      const ans = r.responses[me.id];
      return w.ops.includes(me.id) && !(ans && ans.t >= w.at) && !answered.has(r.id + w.at) && T.now() - w.at < T.WAVE_MS;
    })());
  }
  function show(r){
    const me = getMe(); const db = T.load(); const op = db.operators.find(o => o.id === me.opId);
    const w = r.waves[r.waves.length-1];
    const eta = (w.etas && w.etas[me.id]) || T.etaMin(me, r.pickup);
    const dist = (r.dest && r.dest.km) || null;
    close();
    el = document.createElement('div'); el.className = 'offer'; el.setAttribute('role','alertdialog'); el.setAttribute('aria-labelledby','ofT');
    const C = 2*Math.PI*80;
    el.innerHTML = `<div class="in"><div class="o-head"><span class="o-title" id="ofT">${r.mode === 'nominate' ? '指名の依頼' : '新しい依頼'}</span><span class="o-src">${r.source === 'shop' ? '店舗配車' : 'アプリ'}</span></div>
      <div class="count" aria-hidden="true"><svg viewBox="0 0 180 180"><circle cx="90" cy="90" r="80" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="10"/><circle id="ofRing" cx="90" cy="90" r="80" fill="none" stroke="#ff6a00" stroke-width="10" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="0" style="transition:stroke-dashoffset 1s linear"/></svg><div class="num"><span><span id="ofN">15</span><small>秒</small></span></div></div>
      <div class="o-card"><div><div class="k">お迎え（約${eta}分）</div><div class="v">${esc(r.pickup.address || r.pickup.label)}</div>${r.pickup.note ? `<div class="k" style="margin-top:2px">目印：${esc(r.pickup.note)}</div>` : ''}</div>
        <div><div class="k">帰る方面</div><div class="v">${esc(r.dest ? r.dest.label : '乗務員に伝える（未定）')}</div></div>
        <div class="row" style="flex-wrap:wrap;gap:6px">${r.pickup.needsCheck ? `<span class="badge badge-accent">要確認：${esc(r.pickup.missing || '店名・階')}</span>` : ''}${r.cars > 1 ? `<span class="badge badge-accent">${r.cars}台口・随伴車${r.cars}台で向かいます</span>` : '<span class="badge">1台</span>'}<span class="badge">${esc(condText(r.conds))}</span>${dist ? `<span class="badge">運賃目安 ${T.yen(T.fareOf(op, dist))}</span>` : ''}</div></div>
      <div class="o-actions"><button class="btn decline" data-o="decline">見送る</button><button class="btn btn-primary" data-o="accept">受ける</button></div></div>`;
    document.body.appendChild(el);
    shown = r.id + w.at;
    el.querySelector('[data-o="accept"]').focus();
    beep();
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-o]'); if (!b) return;
      el.querySelectorAll('[data-o]').forEach(x => x.setAttribute('aria-disabled','true'));
      answered.add(r.id + w.at);
      const res = await UI.submit(b, (key) => T.api.respond(r.id, me.id, b.dataset.o, key));
      close();
      if (!res) return;
      if (res.ok && res.matched) UI.toast('受注しました', 'お客様へ成立をお知らせしました');
      else if (!res.ok){
        const msg = { taken: '他の車が受注しました', cancelled: 'お客様がキャンセルしました', expired: '時間切れになりました', answered: '回答済みです', busy: '今は受けられない状態です' }[res.reason] || '受けられませんでした';
        UI.toast(msg, '待機に戻ります');
      }
    });
    tick(r);
  }
  function tick(r){
    if (!el) return;
    const me = getMe(); const db = T.load(); const cur = db.requests.find(x => x.id === r.id); const w = cur.waves[cur.waves.length-1];
    const left = Math.max(0, Math.ceil((w.at + T.WAVE_MS - T.now())/1000));
    const n = el.querySelector('#ofN'), ring = el.querySelector('#ofRing');
    if (n) n.textContent = left;
    if (ring) ring.style.strokeDashoffset = (2*Math.PI*80) * (1 - left/15);
    // 他の車が受けた／キャンセル／時間切れは、エラーではなく結果として知らせて閉じる
    if (!['searching','nominee_wait'].includes(cur.status) || left <= 0 || !w.ops.includes(me.id)){
      close();
      if (cur.status === 'cancelled') UI.toast('お客様がキャンセルしました');
      else if (cur.carId && cur.carId !== me.id) UI.toast('他の車が受注しました', '待機に戻ります');
      else if (left <= 0) UI.toast('時間切れになりました', '次の依頼をお待ちください');
      answered.add(r.id + w.at);
    }
  }
  function close(){ if (el){ el.remove(); el = null; shown = null; } }
  function check(){
    const r = current();
    if (r){ const w = r.waves[r.waves.length-1]; if (shown !== r.id + w.at) show(r); else tick(r); }
    else if (el && shown){ const db = T.load(); const req = db.requests.find(x => shown.startsWith(x.id)); if (req) tick(req); else close(); }
  }
  return { check, close, isOpen: () => !!el };
}
let actx = null;
function beep(){
  try { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate([200,100,200]); } catch(e){}
  try {
    if (!(navigator.userActivation && navigator.userActivation.hasBeenActive)) return;
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    [0, .25].forEach(t => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(.2, actx.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + t + .2); o.connect(g).connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + .22); });
  } catch(e){}
}

window.TJob = { card, complete, fixPickup, makeOffer, condText, colorOf, bodyName };
})();
