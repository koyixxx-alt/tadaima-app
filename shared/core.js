/* TADAIMA デモサーバー
   本番ではサーバー（Workers + DB）が持つ処理を、デモではブラウザ内で再現する。
   - 状態はすべてここ（localStorage の1か所）が正。各画面はキャッシュとして描画するだけ
   - 複数タブで開くと連動する（利用者タブで依頼 → 随伴車タブに通知）
   - 依頼を受けるのは随伴車の端末（1号車・2号車…）。近い3社それぞれの「いちばん近い待機中の随伴車」に同時に届く
   - 料金：成立1台につき、利用者の手配料250円・業者の利用料250円
   - 時刻を進める処理（マッチングの波・ETA通知）は「リーダー」1タブだけが実行する
   - 成立・課金・完了は冪等キーで二重処理を防ぐ */
(function(){
const D = window.TDATA;
const KEY = 'tadaima_db_v5';
const PRES = 'tadaima_presence';
const LEAD = 'tadaima_leader';
const SPEED = 10;            // デモの時間倍率（到着目安などを10倍速で進める）
const WAVE_MS = 15000;       // 1回の通知の待ち時間（10〜15秒）
const WAVE_SIZE = 3;         // 同時に通知する社数
const FEE_USER = 250;        // 利用者の手配料（税込・成立1台）
const FEE_OP = 250;          // 業者のマッチング利用料（税込・成立1台）
const EXEMPT_RATE = 0.15;    // 手配料もらい忘れの自動免除上限（月間成立数比）
const FREE_CANCEL_MS = 30000;// 成立後の無条件取消枠
const SCHED_LEAD_MS = 10*60000;   // 予約配車：指定時刻のこれだけ前から代行を探しはじめる（実時間）
const CAR_STATUS = { off:'稼働していない', idle:'待機中', job:'迎車・送迎中' };

const now = () => Date.now();
const uid = (p) => p + '_' + Math.random().toString(36).slice(2, 9) + now().toString(36).slice(-4);
const code4 = () => Array.from({length:4},()=> 'ACDEFGHJKLMNPQRTUVWXY34679'[Math.floor(Math.random()*26)]).join('');
function hash(str){ let h = 2166136261; for (let i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h>>>0) % 100000) / 100000; }
function km(a, b){
  const R = 6371, toR = x => x*Math.PI/180;
  const dLa = toR(b.lat-a.lat), dLo = toR(b.lng-a.lng);
  const s = Math.sin(dLa/2)**2 + Math.cos(toR(a.lat))*Math.cos(toR(b.lat))*Math.sin(dLo/2)**2;
  return 2*R*Math.asin(Math.sqrt(s)) * 1.3; // 道路係数
}

/* ---------- 保存と同期 ---------- */
let cache = null;
const listeners = new Set();
function load(){
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY)); } catch(e){ cache = null; }
  if (!cache || cache.v !== 5) { cache = seed(); persist(); }
  return cache;
}
function persist(){
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch(e){ console.warn('保存できませんでした', e); }
}
function commit(fn, onlyIfChanged){
  cache = null; const db = load();      // 他タブの変更を取り込んでから書く
  const before = onlyIfChanged ? localStorage.getItem(KEY) : null;
  const out = fn(db);
  if (onlyIfChanged && JSON.stringify(cache) === before) return out;   // 変化なしなら書かない
  persist(); emit();
  return out;
}
function emit(){ listeners.forEach(f => { try { f(load()); } catch(e){ console.error(e); } }); }
window.addEventListener('storage', (e) => {
  if (e.key === KEY) { cache = null; emit(); }
});

/* ---------- 初期データ ---------- */
const SEI = ['田中','山本','中村','小林','松本','井上','木村','林','清水','山口','森','池田','橋本','阪口','石川','前田','藤田','岡本','後藤','坂本','西川','谷口','辻','上野','宮本','丸山','中西','北村','東','南'];
const MEI = ['健','翔太','大輔','誠','亮','拓也','直樹','和也','聡','剛','浩二','学','隆','修','勇気','優','哲也','悠斗','光','真一'];
// 1社に随伴車5台・乗務員10人（1台に2人）。依頼を受けるのは随伴車の端末
function seedCars(ops){
  const bodies = ['minivan','suv','compact','van','sedan','kei'], cols = ['white','black','silver','white','gray','blue'];
  const list = [];
  ops.forEach((o, oi) => {
    if (o.id === 'o8') return;
    const used = new Set();
    const pick = (k) => { let n, t = 0; do { n = SEI[Math.floor(hash(o.id + 's' + k + t) * SEI.length)] + ' ' + MEI[Math.floor(hash(o.id + 'm' + k + t) * MEI.length)]; t++; } while (used.has(n.split(' ')[0]) && t < 12); used.add(n.split(' ')[0]); return n; };
    const onCount = 3 + Math.floor(hash(o.id + 'on') * 2);   // 夜の稼働：3〜4台
    for (let i = 0; i < 5; i++){
      const ang = hash(o.id + 'a' + i) * 6.28, r = 0.004 + hash(o.id + 'r' + i) * 0.012;
      list.push({ id: `c_${o.id}_${i+1}`, opId: o.id, no: i + 1, body: bodies[(oi + i) % bodies.length], color: cols[(oi + i*2) % cols.length],
        plate: String(1000 + oi*1111 + i*7).slice(-4), crew: [pick(i*2), pick(i*2+1)], phone: `090-${String(1000 + oi*100 + i).padStart(4,'0')}-${String(2000 + i*37).slice(0,4)}`,
        mt: hash(o.id + 'mt' + i) < .6, lhd: hash(o.id + 'lh' + i) < .2, registered: true,
        status: i < onCount ? 'idle' : 'off', since: now() - Math.floor(hash(o.id + 'sn' + i) * 3600000),
        lat: D.CENTER.lat + Math.sin(ang)*r, lng: D.CENTER.lng + Math.cos(ang)*r*1.2 });
    }
  });
  return list;
}
function seed(){
  const ops = D.OPERATORS.map((o, i) => ({ ...o, status:'active', open:true, payMethod: i !== 6, email: `info@${o.id}.example.jp` }));
  ops.push({ id:'o8', name:'あさひ代行', phone:'073-000-1008', lat:34.2330, lng:135.1700, at:true, mt:false, lhd:false, cashless:false,
    tiers: D.OPERATORS[0].tiers, rating:0, years:1, status:'review', open:false, payMethod:false, email:'info@o8.example.jp' });
  const db = { v:5, created: now(), operators: ops, cars: seedCars(ops), shops: D.SHOPS.map(s => ({...s})), requests: [], charges: [], unmatched: [], idem: {}, resetLinks: [] };
  history(db);
  return db;
}
// 過去40日分の実績（運営・業者画面の集計用）
function history(db){
  const areas = D.AREAS.flatMap(a => a.list);
  const t0 = new Date(); t0.setHours(12,0,0,0);
  for (let d = 40; d >= 1; d--){
    const day = new Date(t0.getTime() - d*86400000);
    const wd = day.getDay(); const n = (wd===5||wd===6) ? 22 + Math.floor(hash('n'+d)*10) : 10 + Math.floor(hash('n'+d)*8);
    for (let i = 0; i < n; i++){
      const u = hash(d+'-'+i);
      const at = day.getTime() + (8 + u*7) * 3600000; // 20時〜翌3時
      const shop = db.shops[Math.floor(hash('s'+d+i)*db.shops.length)];
      const b = D.BUILDINGS.find(x => x.id === shop.building);
      const area = areas[Math.floor(hash('a'+d+i)*areas.length)];
      const conds = { mt: hash('m'+d+i) < .08, lhd: false, cashless: hash('c'+d+i) < .15 };
      const base = { id: 'h'+d+'_'+i, code: code4(), createdAt: at, source: hash('src'+d+i) < .45 ? 'shop' : 'user', mode: hash('md'+d+i) < .12 ? 'nominate' : 'fast',
        pickup: { kind:'pin', label: `${b.name}付近`, address: `和歌山市 ${b.name}付近`, lat: b.lat, lng: b.lng },
        dest: { areaId: area.id, label: area.name, km: area.km }, cars: 1, conds, vehicle: null, customer: { phone:'090-0000-0000', kana:'' }, events: [], waves: [], responses: {}, history: true };
      if (u < .81){
        const op = db.operators[Math.floor(hash('o'+d+i)*7)];
        const cs = db.cars.filter(x => x.opId === op.id);
        const car = cs[Math.floor(hash('cr'+d+i)*cs.length)];
        const dist = Math.max(1.5, area.km + (hash('k'+d+i)-.5)*area.spread);
        const fare = hash('f'+d+i) > .12 ? fareOf(op, dist) : null;
        const recv = hash('r'+d+i) > .07;
        const mt = at + (8 + hash('w'+d+i)*40) * 1000, done = mt + 2400000;
        const unit = { no:1, carId: car.id, status:'done', doneAt: done, distanceKm: Math.round(dist*10)/10, fare, parkingFee: hash('p'+d+i) < .1 ? 500 : 0, feeReceived: recv };
        db.requests.push({ ...base, status:'done', opId: op.id, carId: car.id, units: [unit], matchedAt: mt, etaMin: 5 + Math.floor(hash('e'+d+i)*9), doneAt: done,
          distanceKm: unit.distanceKm, fare, parkingFee: unit.parkingFee, feeReceived: recv,
          rating: hash('rt'+d+i) < .55 ? { stars: hash('st'+d+i) < .75 ? 5 : hash('st'+d+i) < .93 ? 4 : 3, tags: hash('tg'+d+i) < .5 ? ['丁寧な運転'] : ['時間どおり'], at: done + 600000 } : null });
        db.charges.push({ id:'chg_'+base.id, reqId: base.id, opId: op.id, at: mt, fee: FEE_OP, deposit: recv ? FEE_USER : 0, exempt: recv ? null : 'auto', void:false });
      } else {
        const reasons = ['all_declined','no_response','no_operator','abandon_before_send','cancel_searching'];
        const reason = reasons[Math.floor(hash('rs'+d+i)*reasons.length)];
        db.requests.push({ ...base, status: reason.startsWith('abandon') ? 'abandoned' : reason === 'cancel_searching' ? 'cancelled' : 'unmatched' });
        db.unmatched.push({ id:'um_'+base.id, at, reqId: base.id, pickup: base.pickup.label, area: '和歌山市 アロチ周辺', dest: area.name, conds, cars: 1, notified: reason==='no_operator'||reason==='abandon_before_send' ? 0 : 3 + Math.floor(hash('nt'+d+i)*4), reason });
      }
    }
  }
}

/* ---------- 料金・ETA ---------- */
function fareOf(op, dist){
  const t = op.tiers; const hit = t.find(x => dist <= x.upTo);
  if (hit) return hit.fare;
  const last = t[t.length-1]; return Math.round((last.fare + (dist-last.upTo)*300)/100)*100;
}
function etaMin(who, p){ return Math.max(3, Math.round(km(livePos(who), p)/0.42 + 2)); }
// 待機位置を少しずつ動かす（地図の見た目用）
function livePos(x){
  const t = now()/60000, s = hash(x.id)*6.28;
  return { lat: x.lat + Math.sin(t*0.7+s)*0.0008, lng: x.lng + Math.cos(t*0.5+s)*0.001 };
}
function opAvailable(o){ return o.status === 'active' && o.open && o.payMethod && o.payStatus !== 'suspended'; }
// 受けられる随伴車（待機中・端末登録済み・会社が受付中・条件に対応）
function carOk(db, c, req){
  const o = db.operators.find(x => x.id === c.opId);
  return c.status === 'idle' && c.registered && !c.stopped && opAvailable(o) && (!req.conds.mt || c.mt) && (!req.conds.lhd || c.lhd) && (!req.conds.cashless || o.cashless);
}
function freeCars(db, opId, req){ return db.cars.filter(c => c.opId === opId && (req ? carOk(db, c, req) : c.status === 'idle')).length; }
// 会社ごとに「いちばん近い待機中の随伴車」を出し、到着が早い順に並べる
function eligible(db, req, excludeOps){
  const ex = new Set(excludeOps || []);
  const best = new Map();
  for (const c of db.cars){
    if (ex.has(c.opId) || !carOk(db, c, req)) continue;
    if ((req.cars || 1) > 1 && freeCars(db, c.opId, req) < req.cars) continue;   // 複数台は、その会社だけで台数分が空いていること
    const eta = etaMin(c, req.pickup);
    const cur = best.get(c.opId);
    if (!cur || eta < cur.eta) best.set(c.opId, { op: db.operators.find(o => o.id === c.opId), car: c, eta });
  }
  return [...best.values()].sort((a,b) => a.eta - b.eta);
}
function estimate(db, req, nomineeId){
  const dest = req.dest || {};
  const dist = dest.km || 5;
  const spread = dest.address ? dist*0.12 : (dest.spread || 3);
  if (nomineeId){
    const op = db.operators.find(o => o.id === nomineeId);
    return { single: fareOf(op, dist) };
  }
  const list = eligible(db, req);
  const pool = list.length ? list.map(x => x.op) : db.operators.filter(o => o.status === 'active');
  const lo = Math.min(...pool.map(o => fareOf(o, Math.max(1, dist - spread/2))));
  const hi = Math.max(...pool.map(o => fareOf(o, dist + spread/2)));
  return { min: lo, max: Math.max(hi, lo + 200) };
}

/* ---------- 在席（実際に随伴車の画面を開いている端末はボットにしない） ---------- */
function presence(){ try { return JSON.parse(localStorage.getItem(PRES)) || {}; } catch(e){ return {}; } }
function heartbeat(id){ const p = presence(); p[id] = now(); localStorage.setItem(PRES, JSON.stringify(p)); }
function isHuman(id){ const t = presence()[id]; return !!t && now() - t < 6000; }
// ボットの応答（依頼×随伴車で決まる疑似乱数）
function botPlan(reqId, id){
  const u = hash(reqId + ':' + id);
  if (u < .28) return { ans:'decline', after: 3000 + u*20000 };
  if (u < .86) return { ans:'accept', after: 4500 + (u-.28)*14000 };
  return { ans:null };
}

/* ---------- 進行（リーダータブだけが実行） ---------- */
const me = uid('tab');
function amLeader(){
  let l; try { l = JSON.parse(localStorage.getItem(LEAD)); } catch(e){}
  if (!l || l.id === me || now() - l.t > 2500){ localStorage.setItem(LEAD, JSON.stringify({ id: me, t: now() })); return true; }
  return false;
}
function ev(r, type, text, extra){ r.events.push({ t: now(), type, text, ...(extra||{}) }); }
const notifiedOps = (r) => r.waves.flatMap(w => w.opIds || []);
function startWave(db, r){
  const next = eligible(db, r, notifiedOps(r).concat(r.excluded || [])).slice(0, WAVE_SIZE);
  if (!next.length){ return finishUnmatched(db, r); }
  r.waves.push({ at: now(), ops: next.map(x => x.car.id), opIds: next.map(x => x.op.id), etas: Object.fromEntries(next.map(x => [x.car.id, x.eta])) });
}
function finishUnmatched(db, r){
  const notified = r.waves.flatMap(w => w.ops);
  const ans = notified.map(id => r.responses[id] && r.responses[id].ans);
  const reason = !notified.length ? 'no_operator' : ans.every(a => a === 'decline') ? 'all_declined' : ans.every(a => !a) ? 'no_response' : 'mixed';
  r.status = 'unmatched'; r.endedAt = now();
  ev(r, 'unmatched', 'いま受けられる代行が見つかりませんでした');
  logUnmatched(db, r, reason, notified.length);
}
// 不成立の記録（集計値ではなく1件ずつ）
function logUnmatched(db, r, reason, n){
  db.unmatched.push({ id: 'um_' + r.id + '_' + reason + '_' + db.unmatched.length, at: now(), reqId: r.id, pickup: r.pickup ? r.pickup.label : '', area: '和歌山市 アロチ周辺',
    dest: r.dest ? r.dest.label : '未入力', conds: r.conds || {}, cars: r.cars || 1, notified: n, reason });
}
function setCar(c, status){ c.status = status; c.since = now(); if (status === 'idle'){ const p = livePos(c); c.lat = p.lat; c.lng = p.lng; } }
const unitsOf = (r) => r.units || [];
const unitOf = (r, carId) => unitsOf(r).find(u => u.carId === carId) || null;
function doMatch(db, r, carId){
  const car = db.cars.find(c => c.id === carId);
  const op = db.operators.find(o => o.id === car.opId);
  const w = r.waves[r.waves.length-1];
  r.status = 'matched'; r.opId = op.id; r.carId = car.id; r.matchedAt = now();
  r.etaMin = (w && w.etas && w.etas[carId]) || etaMin(car, r.pickup);
  r.arriveAt = now() + r.etaMin*60000/SPEED;
  r.from = livePos(car);
  setCar(car, 'job');
  // 1台ごとの担当（複数台なら同じ会社の近い順に、別の随伴車を割り当てる）
  r.units = [{ no: 1, carId: car.id, status: 'matched' }];
  for (let k = 2; k <= (r.cars || 1); k++){
    const next = db.cars.filter(c => c.opId === op.id && carOk(db, c, r)).sort((a,b) => etaMin(a, r.pickup) - etaMin(b, r.pickup))[0];
    if (!next) break;
    r.units.push({ no: k, carId: next.id, status: 'matched' });
    setCar(next, 'job');
  }
  // 課金イベント（冪等：1台ごとに1回だけ）
  r.units.forEach(u => {
    const id = 'chg_' + r.id + '_' + r.waves.length + (u.no > 1 ? '_' + (u.no - 1) : '');
    if (!db.charges.some(c => c.id === id)) db.charges.push({ id, reqId: r.id, unitNo: u.no, opId: op.id, at: now(), fee: FEE_OP, deposit: FEE_USER, exempt: null, void: false });
  });
  const est = r.mode === 'nominate' && r.estimate && r.estimate.single ? `${yen(r.estimate.single)}（目安）` : r.estimate && r.estimate.min ? `${yen(r.estimate.min)}〜${yen(r.estimate.max)}` : '代行会社にご確認ください';
  ev(r, 'matched', `${op.name}が向かっています`, { sub: `${r.cars > 1 ? r.cars + '台で・' : ''}到着目安 約${r.etaMin}分` });
  ev(r, 'sms', `【タダイマ】${op.name}が約${r.etaMin}分で向かいます。運賃目安 ${est}＋手配料${r.cars > 1 ? `250円×${r.cars}台` : '250円'}を乗務員へお支払いください。`, { to: r.customer && r.customer.phone });
}
const chargeOf = (db, r, u) => db.charges.find(c => c.reqId === r.id && !c.void && (c.unitNo || 1) === u.no);
function markDone(db, r, x, carId){
  const units = unitsOf(r);
  const u = carId ? unitOf(r, carId) : units[0];
  if (!u || u.status === 'done' || r.status !== 'matched') return;
  u.status = 'done'; u.doneAt = now();
  u.distanceKm = x.distanceKm; u.fare = x.fare; u.parkingFee = x.parkingFee || 0; u.feeReceived = !!x.feeReceived;
  // 手配料のもらい忘れは、その1台分だけ免除（月間成立数の15%まで自動）
  const ch = chargeOf(db, r, u);
  if (ch && !x.feeReceived){
    const m = monthKey(now());
    const mine = db.charges.filter(c => c.opId === r.opId && monthKey(c.at) === m && !c.void);
    const used = mine.filter(c => c.exempt).length;
    const cap = Math.max(1, Math.floor(mine.length * EXEMPT_RATE));
    ch.deposit = 0; ch.exempt = used + 1 <= cap ? 'auto' : 'review';
  }
  if (units.every(v => v.status === 'done')){
    // 全台そろったら依頼として完了（金額は合計。代行料が1台も入っていなければ未登録のまま）
    const known = units.filter(v => v.fare != null);
    r.status = 'done'; r.doneAt = now();
    r.fare = known.length ? known.reduce((s, v) => s + v.fare, 0) : null;
    r.distanceKm = Math.round(units.reduce((s, v) => s + (v.distanceKm || 0), 0) * 10) / 10;
    r.parkingFee = units.reduce((s, v) => s + (v.parkingFee || 0), 0);
    r.feeReceived = units.every(v => v.feeReceived);
    ev(r, 'done', 'おかえりなさい', { sub: units.length > 1 ? `${units.length}名全員の送迎が完了しました` : '送迎が完了しました' });
    if (r.customer && r.customer.email) ev(r, 'receipt', '明細をメールでお送りしました', { sub: r.customer.email });
  } else if (units.length > 1){
    ev(r, 'unit_done', `${units.filter(v => v.status === 'done').length}台目の送迎が完了しました`, { sub: `のこり${units.filter(v => v.status !== 'done').length}台` });
  }
}
// 鍵を受け取った（1台目の時だけ利用者へ「まもなくお車が到着します」）
function keyReceived(r, u){
  u.keyAt = now();
  if (!r.keyAt){ r.keyAt = now(); ev(r, 'key', 'まもなくお車が到着します', { sub: 'お店の前でお待ちください' }); }
}
// 随伴車が行けなくなった：同じ会社に空きがあれば付け替え、なければ別の代行を探し直す
function cantGo(db, r, carId){
  const u = unitOf(r, carId); if (!u || u.status !== 'matched') return { ok:false };
  const from = db.cars.find(c => c.id === carId); if (from) setCar(from, 'idle');
  const alt = db.cars.filter(c => c.opId === r.opId && c.id !== carId && carOk(db, c, r)).sort((a,b) => etaMin(a, r.pickup) - etaMin(b, r.pickup))[0];
  if (alt){
    u.carId = alt.id; if (u.no === 1) r.carId = alt.id; setCar(alt, 'job');
    ev(r, 'reassign', `担当の随伴車が変わりました（${alt.no}号車）`);
    return { ok:true, swapped:true };
  }
  // 探し直し：この会社の課金は取り消し、ほかの台も解放して、別の会社へ新しく通知する
  unitsOf(r).forEach(v => { const c = db.cars.find(x => x.id === v.carId); if (c && c.status === 'job') setCar(c, 'idle'); });
  db.charges.filter(c => c.reqId === r.id && !c.void).forEach(c => c.void = true);
  r.excluded = (r.excluded || []).concat([r.opId]);
  r.status = 'searching'; r.mode = 'fast'; r.opId = null; r.carId = null; r.units = null; r.soonAt = null; r.keyAt = null; r.matchedAt = null;
  ev(r, 'research', '代行会社が行けなくなりました', { sub: '別の代行を探しています' });
  startWave(db, r);
  return { ok:true, swapped:false };
}
function tick(){
  if (!amLeader()) return;
  const db0 = load();
  const active = db0.requests.some(r => !r.history && ['scheduled','searching','nominee_wait','matched'].includes(r.status));
  if (!active) return;
  commit(db => {
    const t = now();
    for (const r of db.requests){
      if (r.history) continue;
      if (r.status === 'scheduled' && t >= r.scheduledAt - SCHED_LEAD_MS){ beginSearch(db, r); ev(r, 'created', '代行を探しはじめました', { sub: `${hm(r.scheduledAt)}のお迎えです` }); }
      if (r.status === 'searching' || r.status === 'nominee_wait'){
        if (!r.waves.length){ startWave(db, r); if (r.status === 'unmatched') continue; }
        const w = r.waves[r.waves.length-1];
        // ボットの応答（画面を開いている随伴車は乗務員の操作を待つ）
        for (const id of w.ops){
          if (r.responses[id] || isHuman(id)) continue;
          const p = botPlan(r.id + r.waves.length, id);
          if (p.ans && t - w.at >= p.after) r.responses[id] = { t: w.at + p.after, ans: p.ans, bot: true };
        }
        // 受諾があれば先着1台で確定（ほかの依頼で埋まっていたら外す）
        const acc = w.ops.map(id => ({ id, x: r.responses[id] })).filter(a => a.x && a.x.ans === 'accept' && a.x.t >= w.at).sort((a,b) => a.x.t - b.x.t)
          .find(a => { const c = db.cars.find(x => x.id === a.id); return c && c.status === 'idle'; });
        if (acc){ doMatch(db, r, acc.id); continue; }
        const allNo = w.ops.every(id => r.responses[id] && r.responses[id].ans === 'decline');
        if (allNo || t - w.at >= WAVE_MS){
          if (r.status === 'nominee_wait'){
            r.status = 'nominee_declined';
            ev(r, 'nominee_declined', `${opName(db, r.nomineeId)}は受けられませんでした`);
          } else startWave(db, r);
        }
      }
      if (r.status === 'matched'){
        if (!r.soonAt && t >= r.arriveAt - 2*60000/SPEED){ r.soonAt = t; ev(r, 'soon', 'まもなく鍵を受け取りにまいります', { sub: 'お店でお待ちください' }); }
        // 画面を開いていない随伴車（ボット）は自動で送迎完了まで進める
        for (const u of unitsOf(r)){
          if (u.status !== 'matched' || isHuman(u.carId)) continue;
          if (!u.keyAt){ if (t >= r.arriveAt + (3 + u.no) * 60000 / SPEED) keyReceived(r, u); continue; }
          const ride = (Math.max(3, (r.dest && r.dest.km) || 5) * 2 + 3) * 60000 / SPEED;
          if (t >= u.keyAt + ride){
            const op = db.operators.find(o => o.id === r.opId);
            const dist = (r.dest && r.dest.km) || 5;
            markDone(db, r, { distanceKm: dist, fare: fareOf(op, dist), parkingFee: 0, feeReceived: true }, u.carId);
            const c = db.cars.find(x => x.id === u.carId); if (c) setCar(c, 'idle');   // ボットは自動で待機に戻る
          }
        }
      }
    }
  }, true);
}

/* ---------- API（各画面から呼ぶ。本番ではHTTP） ---------- */
const wait = (ms) => new Promise(r => setTimeout(r, ms));
async function call(idemKey, fn){
  await wait(260 + Math.random()*200);   // 通信の見た目
  return commit(db => {
    if (idemKey && db.idem[idemKey]) return db.idem[idemKey];   // 同じ操作の2回目は前回の結果を返す
    const res = fn(db);
    if (idemKey) db.idem[idemKey] = res;
    return res;
  });
}
const findReq = (db, id) => db.requests.find(x => x.id === id);
// 代行を探しはじめる（指名なら指名先の1台だけに通知）
function beginSearch(db, r){
  r.status = r.mode === 'nominate' ? 'nominee_wait' : 'searching';
  if (r.mode === 'nominate'){
    const cand = eligible(db, r).find(x => x.op.id === r.nomineeId);
    if (cand) r.waves.push({ at: now(), ops: [cand.car.id], opIds: [cand.op.id], etas: { [cand.car.id]: cand.eta } });
    else { r.status = 'nominee_declined'; r.waves.push({ at: now(), ops: [], opIds: [r.nomineeId], etas: {} }); ev(r, 'nominee_declined', `${opName(db, r.nomineeId)}は受けられませんでした`); }
  }
}
// 会社の評価（平均と件数）。直近の送迎から
function ratingOf(db, opId){
  const rs = db.requests.filter(r => r.opId === opId && r.rating && r.rating.stars);
  if (!rs.length) return { avg: null, n: 0 };
  return { avg: Math.round(rs.reduce((s, r) => s + r.rating.stars, 0) / rs.length * 10) / 10, n: rs.length };
}
const api = {
  createRequest(input, idemKey){
    return call(idemKey, db => {
      const r = { id: uid('rq'), code: code4(), createdAt: now(), status: input.mode === 'nominate' ? 'nominee_wait' : 'searching',
        waves: [], responses: {}, events: [], excluded: [], cars: 1, messages: [], ...input };
      r.estimate = estimate(db, r, input.mode === 'nominate' ? input.nomineeId : null);
      if (r.scheduledAt && r.scheduledAt - SCHED_LEAD_MS > now()){
        // 予約配車：指定時刻の少し前になったら探しはじめる
        r.status = 'scheduled';
        ev(r, 'scheduled', `${hm(r.scheduledAt)}のお迎えを予約しました`, { sub: `${hm(r.scheduledAt - SCHED_LEAD_MS)}ごろから代行を探します` });
      } else {
        beginSearch(db, r);
        ev(r, 'created', '依頼を送信しました');
      }
      db.requests.push(r);
      return { ok: true, id: r.id };
    });
  },
  // 送迎のあとの評価（星・よかった点・ひとこと）。1回だけ
  rate(reqId, x, idemKey){
    return call(idemKey, db => {
      const r = findReq(db, reqId); if (!r || r.status !== 'done') return { ok:false };
      if (r.rating) return { ok:true, already:true };
      r.rating = { stars: Math.max(1, Math.min(5, x.stars | 0)), tags: (x.tags || []).slice(0, 4), comment: String(x.comment || '').slice(0, 120), at: now() };
      return { ok:true };
    });
  },
  // 利用者と乗務員の定型メッセージ（from: 'user' | 'car'）
  message(reqId, from, text, idemKey){
    return call(idemKey, db => {
      const r = findReq(db, reqId); if (!r || !['matched','scheduled'].includes(r.status)) return { ok:false };
      r.messages = r.messages || [];
      r.messages.push({ t: now(), from, text: String(text).slice(0, 80) });
      ev(r, from === 'user' ? 'msg_user' : 'msg_car', from === 'user' ? 'お客様からのメッセージ' : '乗務員からのメッセージ', { sub: String(text).slice(0, 80) });
      return { ok:true };
    });
  },
  nomineeToFast(reqId, idemKey){
    return call(idemKey, db => {
      const r = findReq(db, reqId); if (!r || r.status !== 'nominee_declined') return { ok:false };
      r.mode = 'fast'; r.status = 'searching'; r.excluded = [r.nomineeId];
      r.estimate = estimate(db, r); ev(r, 'research', '近くの代行を探しています');
      startWave(db, r);
      return { ok: true };
    });
  },
  cancel(reqId, by, idemKey){
    return call(idemKey, db => {
      const r = findReq(db, reqId); if (!r) return { ok:false, reason:'none' };
      if (['done','cancelled','unmatched'].includes(r.status)) return { ok:false, reason: r.status };
      if (r.status === 'matched' && now() >= r.arriveAt) return { ok:false, reason:'arrived' };   // 到着後は乗務員に直接
      const was = r.status;
      if (was === 'searching' || was === 'nominee_wait' || was === 'nominee_declined') logUnmatched(db, r, 'cancel_searching', r.waves.flatMap(w => w.ops).length);
      if (was === 'matched'){
        unitsOf(r).forEach(u => { const c = db.cars.find(x => x.id === u.carId); if (c && c.status === 'job') setCar(c, 'idle'); });
        if (now() - r.matchedAt <= FREE_CANCEL_MS) db.charges.filter(c => c.reqId === r.id).forEach(c => c.void = true);
      }
      r.status = 'cancelled'; r.cancelledAt = now(); r.cancelledBy = by; r.cancelledFrom = was;
      ev(r, 'cancelled', 'ご依頼を取り消しました');
      return { ok: true };
    });
  },
  // 依頼画面まで来て送らずに離れた（不成立の記録）
  logAbandon(input){
    return commit(db => { logUnmatched(db, { id: uid('ab'), ...input }, 'abandon_before_send', 0); });
  },
  // 随伴車
  respond(reqId, carId, ans, idemKey){
    return call(idemKey, db => {
      const r = findReq(db, reqId); if (!r) return { ok:false, reason:'none' };
      if (r.status === 'cancelled') return { ok:false, reason:'cancelled' };
      if (!['searching','nominee_wait'].includes(r.status)) return { ok:false, reason: r.carId === carId ? 'mine' : 'taken' };
      const w = r.waves[r.waves.length-1];
      if (!w || !w.ops.includes(carId) || now() - w.at > WAVE_MS + 1500) return { ok:false, reason:'expired' };
      if (r.responses[carId] && r.responses[carId].t >= w.at) return { ok:false, reason:'answered' };
      r.responses[carId] = { t: now(), ans };
      if (ans === 'accept'){
        const c = db.cars.find(x => x.id === carId);
        if (!c || c.status !== 'idle') return { ok:false, reason:'busy' };
        doMatch(db, r, carId); return { ok:true, matched:true };
      }
      return { ok:true };
    });
  },
  complete(reqId, carId, x, idemKey){
    return call(idemKey, db => { const r = findReq(db, reqId); if (!r || !unitOf(r, carId)) return { ok:false }; markDone(db, r, x, carId); return { ok:true }; });
  },
  keyReceived(reqId, carId, idemKey){
    return call(idemKey, db => { const r = findReq(db, reqId); const u = r && unitOf(r, carId); if (!u || u.status !== 'matched') return { ok:false }; if (!u.keyAt) keyReceived(r, u); return { ok:true }; });
  },
  // 乗務員が迎車地点（店名・建物・階）を直す。直した店は店舗マスタにためて、次から検索に出す
  correctPickup(reqId, carId, x, idemKey){
    return call(idemKey, db => {
      const r = findReq(db, reqId); if (!r || !unitOf(r, carId)) return { ok:false };
      const b = D.BUILDINGS.find(y => y.id === x.building);
      r.pickup = { ...r.pickup, note: [x.name, b ? `${b.name} ${x.floor}` : x.floor].filter(Boolean).join('・'), floor: x.floor, needsCheck: false, corrected: true };
      if (x.name && b && !db.shops.some(s => s.name === x.name && s.building === b.id)){
        db.shops.push({ id: uid('s'), name: x.name, building: b.id, floor: x.floor, member: false, learned: true, memo: '', address: '' });
      }
      ev(r, 'corrected', '乗務員が迎車場所を確認しました');
      return { ok:true };
    });
  },
  cantGo(reqId, carId, idemKey){
    return call(idemKey, db => { const r = findReq(db, reqId); if (!r || r.status !== 'matched') return { ok:false }; return cantGo(db, r, carId); });
  },
  setCarStatus(carId, status){
    return call(null, db => {
      const c = db.cars.find(x => x.id === carId); if (!c) return { ok:false };
      if (c.stopped && status !== 'off') return { ok:false, reason:'stopped' };
      const busy = db.requests.some(r => !r.history && r.status === 'matched' && unitsOf(r).some(u => u.status !== 'done' && u.carId === carId));
      if (busy && status !== 'job') return { ok:false, reason:'busy' };
      setCar(c, status);
      return { ok:true };
    });
  },
  // 業者（事務所）：1台分を同じ会社の別の随伴車に付け替える
  reassign(reqId, toCarId, idemKey, unitNo){
    return call(idemKey, db => {
      const r = findReq(db, reqId); if (!r || r.status !== 'matched') return { ok:false, reason:'state' };
      const u = unitsOf(r).find(v => v.no === (unitNo || 1)); if (!u || u.status !== 'matched') return { ok:false, reason:'state' };
      const to = db.cars.find(x => x.id === toCarId); if (!to || to.opId !== r.opId || to.status !== 'idle') return { ok:false, reason:'busy' };
      const from = db.cars.find(x => x.id === u.carId); if (from) setCar(from, 'idle');
      u.carId = to.id; if (u.no === 1) r.carId = to.id;
      setCar(to, 'job');
      ev(r, 'reassign', `担当の随伴車が変わりました（${to.no}号車）`);
      return { ok:true };
    });
  },
  saveCar(car){
    return call(null, db => {
      const i = db.cars.findIndex(x => x.id === car.id);
      if (i >= 0) db.cars[i] = { ...db.cars[i], ...car };
      else db.cars.push({ id: uid('c'), status:'off', since: now(), lat: D.CENTER.lat, lng: D.CENTER.lng, mt:false, lhd:false, registered:false, crew: [], ...car });
      return { ok:true };
    });
  },
  removeCar(id){ return call(null, db => { db.cars = db.cars.filter(x => x.id !== id); return { ok:true }; }); },
  // 乗務員のスマホを随伴車の端末として登録するリンク（24時間・1回だけ）
  issueCarLink(carId){ return call(null, db => { const c = db.cars.find(x => x.id === carId); c.linkToken = Math.random().toString(36).slice(2, 10); c.linkExpires = now() + 24*3600000; return { ok:true, token: c.linkToken }; }); },
  redeemCarLink(token){
    return call(null, db => {
      const c = db.cars.find(x => x.linkToken === token);
      if (!c || c.linkExpires < now()) return { ok:false };
      c.linkToken = null; c.registered = true; c.deviceAt = now();
      return { ok:true, carId: c.id };
    });
  },
  setOpen(opId, open){ return call(null, db => { const o = db.operators.find(x => x.id === opId); o.open = open; return { ok:true }; }); },
  // 月末の自動決済：ok／failed（再通知中）／suspended（未払いが続き新規配車を停止）
  setPayStatus(opId, status){ return call(null, db => { const o = db.operators.find(x => x.id === opId); o.payStatus = status; o.payStatusAt = now(); return { ok:true }; }); },
  saveOperator(opId, patch){ return call(null, db => { const o = db.operators.find(x => x.id === opId); Object.assign(o, patch); return { ok:true }; }); },
  // 運営
  approve(opId, status){ return call(null, db => { const o = db.operators.find(x => x.id === opId); o.status = status; if (status === 'active') o.open = true; return { ok:true }; }); },
  issueReset(opId){ return call(null, db => { const tk = Math.random().toString(36).slice(2, 12); db.resetLinks.push({ opId, at: now(), token: tk }); return { ok:true, url: location.origin + '/op/?reset=' + tk }; }); },
  saveShop(shop){ return call(null, db => { const i = db.shops.findIndex(s => s.id === shop.id); if (i >= 0) db.shops[i] = { ...db.shops[i], ...shop }; else db.shops.push({ id: uid('s'), ...shop }); return { ok:true }; }); },
  reviewExempt(ids, ok){ return call(null, db => { db.charges.filter(c => ids.includes(c.id)).forEach(c => { c.exempt = ok ? 'approved' : null; if (!ok) c.deposit = FEE_USER; }); return { ok:true }; }); },
  reset(){ localStorage.removeItem(KEY); localStorage.removeItem(PRES); cache = null; load(); emit(); },
};

/* ---------- 端末側の保存（アカウント不要） ---------- */
const DEV = 'tadaima_device';
const device = {
  get(){ try { return Object.assign({ id: uid('dev'), vehicles: [], favPlaces: [], favOps: [], pickups: [], phone:'', kana:'', active: null, history: [] }, JSON.parse(localStorage.getItem(DEV)) || {}); } catch(e){ return { id: uid('dev'), vehicles: [], favPlaces: [], favOps: [], pickups: [], phone:'', kana:'', active:null, history:[] }; } },
  set(patch){ const d = Object.assign(device.get(), patch); try { localStorage.setItem(DEV, JSON.stringify(d)); } catch(e){} return d; },
};
// ロールごとにセッションを分ける（運営・業者・随伴車を同じブラウザで同時に開ける）
const session = {
  get(role){ try { return JSON.parse(localStorage.getItem('tadaima_sess_' + role)); } catch(e){ return null; } },
  set(role, v){ if (v) localStorage.setItem('tadaima_sess_' + role, JSON.stringify(v)); else localStorage.removeItem('tadaima_sess_' + role); },
};

/* ---------- 共通の小物 ---------- */
function yen(n){ return n == null ? '—' : n.toLocaleString('ja-JP') + '円'; }
function opName(db, id){ const o = db.operators.find(x => x.id === id); return o ? o.name : ''; }
function carLabel(db, id){ const c = db.cars.find(x => x.id === id); return c ? `${c.no}号車` : ''; }
function monthKey(t){ const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0'); }
// 営業日＝昼12時〜翌昼12時
function bizDay(t){ const d = new Date(t - 12*3600000); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
function simLeft(at){ return Math.max(0, Math.ceil((at - now()) * SPEED / 60000)); }
function hm(t){ const d = new Date(t); return String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0'); }
function md(t){ const d = new Date(t); return (d.getMonth()+1) + '/' + d.getDate(); }
// 迎車中の随伴車の表示位置（デモはETAから補間した目安）
function jobPos(db, r){
  if (!r.carId) return null;
  const c = db.cars.find(x => x.id === r.carId); if (!c) return null;
  const from = r.from || livePos(c);
  const k = Math.max(0, Math.min(1, 1 - simLeft(r.arriveAt) / Math.max(1, r.etaMin)));
  return { lat: from.lat + (r.pickup.lat - from.lat)*k, lng: from.lng + (r.pickup.lng - from.lng)*k };
}

setInterval(tick, 1000);

window.T = { D, load, api, unitsOf, unitOf, subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); }, eligible, estimate, etaMin, livePos, fareOf, km, freeCars, jobPos,
  device, session, heartbeat, isHuman, yen, opName, carLabel, ratingOf, monthKey, bizDay, simLeft, hm, md, now, uid, SCHED_LEAD_MS,
  SPEED, WAVE_MS, FEE_USER, FEE_OP, EXEMPT_RATE, FREE_CANCEL_MS, CAR_STATUS };
})();
