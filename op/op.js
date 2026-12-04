/* 代行業者コンソール：依頼は随伴車の端末が受ける。事務所は配車状況を見守り、車両・日報・請求・登録情報を管理する */
(function(){
const { esc, ico } = UI;
const D = T.D;
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const S = { page: 'live', day: 0, month: 0, carFilter: 'all', hDay: 0, lgTab: 'login', lgOp: null, showPw: false };
let map = null;

const me = () => { const s = T.session.get('op'); return s && T.load().operators.find(o => o.id === s.opId); };
const carsOf = (db, opId) => db.cars.filter(c => c.opId === opId).sort((a,b) => a.no - b.no);
const activeJobs = (db, opId) => db.requests.filter(r => !r.history && r.opId === opId && r.status === 'matched').sort((a,b) => a.matchedAt - b.matchedAt);
const doneUnits = (db, opId, pred) => db.requests.filter(r => r.opId === opId).flatMap(r => T.unitsOf(r).filter(u => u.status === 'done' && pred(u)).map(u => ({ ...u, id: r.id, pickup: r.pickup, dest: u.no === 1 ? r.dest : null, cars: r.cars })));
const md = (t) => { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()}`; };
// 車両の状態：送迎・待機・稼働前・スマホ未登録・停止中
function carState(c){
  if (c.stopped) return { k:'stop', label:'停止中', cls:'' };
  if (!c.registered) return { k:'unreg', label:'スマホ未登録', cls:'pill-ng' };
  if (c.status === 'job') return { k:'job', label:'送迎中', cls:'pill-job' };
  if (c.status === 'idle') return { k:'idle', label:'待機中', cls:'pill-ok' };
  return { k:'off', label:'稼働前', cls:'' };
}
// いま自社の随伴車に通知中の依頼
function ringingOf(db, cars){
  return db.requests.filter(r => ['searching','nominee_wait'].includes(r.status) && r.waves.length).map(r => {
    const w = r.waves[r.waves.length-1]; const id = w.ops.find(x => cars.some(y => y.id === x));
    const ans = id && r.responses[id];
    return id && !(ans && ans.t >= w.at) ? { r, car: cars.find(y => y.id === id), left: Math.max(0, Math.ceil((w.at + T.WAVE_MS - T.now())/1000)) } : null;
  }).filter(Boolean);
}

/* ---------- ログイン（ログイン／新規登録のタブ） ---------- */
function vLogin(){
  const db = T.load();
  const top = `<div class="lg-top">${TBrand.lockup({ cls: 'logo' })}<span class="role-pill">代行業者</span></div>`;
  if (params.get('reset')){
    const ok = db.resetLinks.some(l => l.token === params.get('reset'));
    return `<div class="lg">${top}<h1>パスワードの再設定</h1><div class="lg-card">
      ${ok ? `<label class="field"><span class="label">新しいパスワード（8文字以上）</span><input class="input" type="password" id="np" autocomplete="new-password" minlength="8"></label>
      <p class="hint">パスワードはハッシュ化して保存します。運営でも見ることはできません。</p>
      <button class="btn btn-navy btn-block btn-lg" data-act="resetDone">設定する</button>` : `<p class="muted">このリンクは使えません。運営にお問い合わせください。</p>`}</div></div>`;
  }
  const ops = db.operators.filter(o => o.status === 'active');
  const sel = ops.find(o => o.id === S.lgOp) || ops[0];
  const tab = S.lgTab;
  return `<div class="lg">${top}<h1>${tab === 'login' ? '業者ログイン' : '業者の新規登録'}</h1>
    <div class="lg-card">
      <div class="lg-tabs" role="tablist" aria-label="ログインと新規登録"><button role="tab" aria-selected="${tab === 'login'}" data-act="lgTab" data-arg="login">ログイン</button><button role="tab" aria-selected="${tab === 'signup'}" data-act="lgTab" data-arg="signup">新規登録</button></div>
      ${tab === 'login' ? `<form class="stack" data-form="login" novalidate>
        <label class="field"><span class="label">メールアドレス</span><input class="input" id="lgMail" type="email" autocomplete="username" value="${esc(sel ? sel.email : '')}"></label>
        <div class="field"><label class="label" for="lgPw">パスワード</label><div class="pw"><input class="input" id="lgPw" type="${S.showPw ? 'text' : 'password'}" autocomplete="current-password" value="tadaima-demo"><button type="button" class="btn btn-soft" data-act="togglePw" aria-pressed="${S.showPw}">${S.showPw ? '隠す' : '表示'}</button></div></div>
        <button type="submit" class="btn btn-navy btn-block btn-lg">ログインする</button>
        <div class="demo"><label class="field"><span class="label">デモ：ログインする会社</span><select class="select" data-chg="lgOp">${ops.map(o => `<option value="${o.id}" ${sel && sel.id === o.id ? 'selected' : ''}>${esc(o.name)}（随伴車${carsOf(db, o.id).length}台）</option>`).join('')}</select></label></div>
      </form>` : `<form class="stack" data-form="signup" novalidate>
        <label class="field"><span class="label">会社名</span><input class="input" id="suName" autocomplete="organization" maxlength="30" placeholder="例：和歌山ほっと代行"></label>
        <label class="field"><span class="label">代表電話</span><input class="input num" id="suTel" type="tel" autocomplete="tel" maxlength="13" placeholder="073-000-0000"></label>
        <label class="field"><span class="label">メールアドレス（ログインに使います）</span><input class="input" id="suMail" type="email" autocomplete="email" placeholder="mail@example.com"></label>
        <p class="hint">登録後、運営が認定書類（自動車運転代行業の認定）を確認してから受付を始められます。</p>
        <button type="submit" class="btn btn-navy btn-block btn-lg">申し込む</button></form>`}
    </div>
    <details class="acc-card"><summary>ログインできないときは${ico('plus')}</summary><div class="acc-in"><p>パスワードを忘れたときは、運営に連絡してください。登録メールに再設定リンクを送ります。</p><p>パスワードはハッシュ化して保存しているため、運営でも見ることはできません。</p></div></details>
    <a class="btn btn-text" href="../" style="justify-self:center">${ico('back')}利用者の画面へ</a></div>`;
}

/* ---------- 枠（白いサイドメニュー＋パンくず） ---------- */
const NAV = [['live','配車状況','car'],['demand','需給状況','map'],['history','配車履歴','history'],['report','日報','doc'],['bill','請求','yen'],['set','登録情報','gear']];
function frame(inner){
  const o = me(); const db = T.load();
  const ring = ringingOf(db, carsOf(db, o.id)).length;
  const cur = NAV.find(n => n[0] === S.page);
  return `<div class="cs"><nav class="cs-side" aria-label="メニュー"><div class="brand">${TBrand.lockup({ cls: 'logo' })}<small>業者コンソール</small></div>
    ${NAV.map(([k,l,i]) => `<button class="nav-i" data-act="page" data-arg="${k}" ${S.page === k ? 'aria-current="page"' : ''}>${ico(i)}${l}${k === 'live' && ring ? `<span class="cnt">${ring}</span>` : ''}</button>`).join('')}
    <div class="foot"><span class="who">${esc(o.name)}</span><a class="btn btn-ghost" href="../driver/" target="_blank" rel="noopener">乗務員の画面を開く</a><button class="btn btn-ghost" data-act="logout">ログアウト</button></div></nav>
    <div class="cs-body"><div class="crumb"><span>業者コンソール<span class="sep">/</span><b>${cur ? cur[1] : ''}</b></span><span>${esc(o.name)}</span></div>
    <main class="cs-main" id="main">${inner}</main></div></div>`;
}

/* ---------- 配車状況 ---------- */
function vLive(){
  const o = me(); const db = T.load();
  const cars = carsOf(db, o.id);
  const on = cars.filter(c => !c.stopped && c.status !== 'off');
  const idle = cars.filter(c => !c.stopped && c.status === 'idle' && c.registered).length;
  const jobs = activeJobs(db, o.id);
  const ringing = ringingOf(db, cars);
  const todayOk = db.charges.filter(c => c.opId === o.id && !c.void && T.bizDay(c.at) === T.bizDay(T.now())).length;
  const st = !o.open ? { k:'stop', t:'受付を止めています', s:'全車に依頼が届きません。再開すると、待機中の車に届くようになります。' }
    : o.payStatus === 'suspended' ? { k:'stop', t:'配車停止中', s:'先月分のお支払いが確認できないため、新しい配車を止めています。お支払いが済むと再開します。' }
    : !o.payMethod ? { k:'stop', t:'受付停止', s:'支払方法が未登録のため、配車の対象外になっています。' }
    : idle ? { k:'on', t:'受付中', s:`待機中の${idle}台に、近くの依頼が届きます。` }
    : on.length ? { k:'busy', t:'全車が送迎中', s:'送迎が終わって待機に戻ると、受付を再開します。' }
    : { k:'stop', t:'受付停止', s:'乗務員の稼働開始で受付を再開します。' };
  const counts = { all: cars.length, idle: cars.filter(c => carState(c).k === 'idle').length, job: cars.filter(c => carState(c).k === 'job').length, off: cars.filter(c => ['off','unreg','stop'].includes(carState(c).k)).length };
  const list = cars.filter(c => S.carFilter === 'all' || (S.carFilter === 'off' ? ['off','unreg','stop'].includes(carState(c).k) : carState(c).k === S.carFilter));
  const notify = localStorage.getItem('tadaima_op_notify') === '1';
  return `<section class="op-state ${st.k}"><div><div class="k">営業状態</div><div class="t"><i aria-hidden="true"></i>${st.t}</div><p>${st.s}</p></div>
      ${o.payStatus === 'suspended' || o.payStatus === 'failed' ? `<button class="btn btn-primary" data-act="page" data-arg="bill">お支払いを確認する</button>` : !o.payMethod ? `<button class="btn btn-primary" data-act="page" data-arg="bill">支払方法を登録する</button>` : `<button class="btn ${o.open ? 'btn-ghost' : 'btn-navy'}" data-act="toggleOpen">${o.open ? '会社として受付を止める' : '受付を再開する'}</button>`}</section>
    ${o.payStatus === 'failed' ? `<div class="alert ng">${ico('alert')}<div>先月分の自動決済に失敗しました。カードまたは口座を確かめて、お支払いください。14日たっても未払いの場合は、新しい配車が止まります。</div></div>` : ''}
    <div class="tiles3">
      <div class="kpi sm"><div class="k">新しい依頼</div><div class="v">${ringing.length}<small>件</small></div></div>
      <div class="kpi sm"><div class="k">送迎中</div><div class="v">${counts.job}<small>台</small></div></div>
      <div class="kpi sm"><div class="k">今日の成立</div><div class="v">${todayOk}<small>台</small></div></div>
    </div>
    <div class="live">
      <section class="stack">
        ${ringing.length ? `<div class="stack" aria-live="polite">${ringing.map(x => `<div class="ringing">${ico('send')}<span><b>${x.car.no}号車</b>に依頼を通知中：${esc(x.r.pickup.address || x.r.pickup.label)}${x.r.cars > 1 ? `（${x.r.cars}台）` : ''}</span><span class="sec">${x.left}秒</span></div>`).join('')}</div>` : ''}
        ${jobs.length ? `<h2 class="sec-h">進行中の送迎（${jobs.length}件）</h2>${jobs.map(r => TJob.card(r, 'office')).join('')}` : `<div class="empty-card">${ico('car')}<p>進行中の送迎はありません</p><span>依頼は待機中の随伴車のスマホに直接届きます。</span></div>`}
      </section>
      <section class="box cars-box"><div class="box-h"><h2>車両ごとの状況</h2><span class="note">稼働 ${on.length}/${cars.length}台</span></div>
        <div class="chips" role="group" aria-label="状態で絞り込む">${[['all','すべて'],['idle','待機'],['job','送迎'],['off','稼働前']].map(([k,l]) => `<button class="chip" data-act="carFilter" data-arg="${k}" aria-pressed="${S.carFilter === k}">${l}<span class="c">${counts[k]}</span></button>`).join('')}</div>
        <div class="car-list">${list.map(carCard).join('') || '<p class="muted small" style="padding:var(--s4) 0">該当する車両はありません</p>'}</div>
        <button class="add-car" data-act="carEdit" data-arg="new">${ico('plus')}車両を追加</button>
        <details class="acc"><summary>依頼の通知：${notify ? 'オン' : 'オフ'}${ico('plus')}</summary><div class="acc-body stack">
          <p>この画面を開いているパソコンでも、自社の車に依頼が届いたときに音と通知で知らせます。依頼を受けるのは乗務員のスマホです。</p>
          <div class="between"><span id="nfL">このパソコンで通知を受け取る</span><button class="switch" role="switch" data-act="notify" aria-checked="${notify}" aria-labelledby="nfL"></button></div></div></details>
      </section>
    </div>`;
}
function carCard(c){
  const db = T.load(); const s = carState(c);
  const job = s.k === 'job' && db.requests.find(r => r.status === 'matched' && T.unitsOf(r).some(u => u.carId === c.id && u.status !== 'done'));
  const body = s.k === 'unreg' ? `<p>乗務員のスマホを登録すると、依頼が届くようになります。${c.linkToken ? '<br><span class="badge badge-accent">リンク送信済み</span>' : ''}</p><button class="btn btn-navy btn-block" data-act="carLink" data-arg="${c.id}">乗務員のスマホを登録する</button>`
    : s.k === 'stop' ? `<p>この車両には依頼が届きません。</p><button class="btn btn-ghost btn-block" data-act="carRestart" data-arg="${c.id}">もう一度使う</button>`
    : s.k === 'off' ? `<p>乗務員の稼働開始を待っています。<br><span class="muted">スマホ登録 ${c.deviceAt ? md(c.deviceAt) : '済み'}</span></p>`
    : s.k === 'idle' ? `<p>待機中・${esc(c.crew.join('・') || '乗務員未登録')}<br><span class="muted">${T.hm(c.since)}から待機${T.isHuman(c.id) ? '・画面を開いています' : ''}</span></p>`
    : `<p>${job ? `${esc(job.pickup.address || job.pickup.label)} の送迎` : '送迎中'}<br><span class="muted">${esc(c.crew.join('・'))}</span></p>`;
  return `<article class="car-c k-${s.k}"><div class="car-c-h"><span class="car-ic">${ico('car')}</span><b>${c.no}号車</b><span class="pill ${s.cls}">${s.label}</span>
      <button class="dots" data-act="carMenu" data-arg="${c.id}" aria-label="${c.no}号車のメニュー" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button></div>
    <div class="car-c-b">${body}</div></article>`;
}

/* ---------- 需給状況（このあたりの依頼と自社の車） ---------- */
function vDemand(){
  const o = me(); const db = T.load();
  const hour = db.requests.filter(r => r.status !== 'abandoned' && T.now() - r.createdAt < 3600000);
  const ok = hour.filter(r => r.matchedAt).length;
  const um = db.unmatched.filter(u => T.now() - u.at < 3600000).length;
  const cars = carsOf(db, o.id); const idle = cars.filter(c => c.status === 'idle' && !c.stopped).length;
  // 直近7営業日の時間帯別の依頼（18時〜翌5時）
  const hrs = Array.from({ length: 12 }, (_, i) => (18 + i) % 24);
  const since = T.now() - 7*86400000;
  const byH = hrs.map(h => db.requests.filter(r => r.createdAt >= since && r.status !== 'abandoned' && new Date(r.createdAt).getHours() === h).length);
  const max = Math.max(1, ...byH);
  const nowH = new Date().getHours();
  return `<div class="page-h"><div><div class="eyebrow">業者コンソール</div><h1 tabindex="-1">需給状況</h1><p>このあたりの依頼の数と、自社の車の位置です。稼働する台数を決める目安にしてください。</p></div></div>
    <div class="kpis k3" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr))">
      <div class="kpi sm"><div class="k">このあたりの依頼（1時間）</div><div class="v">${hour.length}<small>件</small></div></div>
      <div class="kpi sm"><div class="k">成立（1時間）</div><div class="v">${ok}<small>件</small></div></div>
      <div class="kpi sm hl"><div class="k">不成立（1時間）</div><div class="v">${um}<small>件</small></div></div>
      <div class="kpi sm"><div class="k">自社の待機中</div><div class="v">${idle}<small>台</small></div></div>
    </div>
    <div class="live">
      <section class="box"><h2>自社の車と最近の依頼</h2><div class="omap"><div class="map" id="omap" aria-label="自社の随伴車と最近1時間の依頼の地図"></div></div>
        <div class="legend"><span><i class="dot-idle"></i>待機中</span><span><i class="dot-job"></i>送迎中</span><span><i class="dot-req"></i>最近1時間の依頼</span></div></section>
      <section class="box"><h2>時間帯別の依頼（直近7日）</h2>
        <div class="hbars">${hrs.map((h, i) => `<div class="hb ${h === nowH ? 'now' : ''}"><span class="n num">${byH[i]}</span><i style="height:${Math.round(byH[i]/max*100)}%"></i><span class="h num">${h}時</span></div>`).join('')}</div>
        <p class="note" style="margin-top:var(--s3)">${byH.indexOf(max) >= 0 && max > 1 ? `依頼がいちばん多いのは${hrs[byH.indexOf(max)]}時台です。` : ''}不成立が続く時間帯は、稼働する台数を増やすと受けられる依頼が増えます。</p></section>
    </div>`;
}

/* ---------- 配車履歴（自社に届いた依頼） ---------- */
function vHistory(){
  const o = me(); const db = T.load();
  const day = T.bizDay(T.now() - S.hDay*86400000); const [, m, d] = day.split('-');
  const ids = new Set(carsOf(db, o.id).map(c => c.id));
  const rows = db.requests.filter(r => T.bizDay(r.createdAt) === day && (r.opId === o.id || r.waves.some(w => w.ops.some(x => ids.has(x))))).sort((a,b) => b.createdAt - a.createdAt).map(r => {
    const mine = r.opId === o.id;
    const asked = r.waves.flatMap(w => w.ops).find(x => ids.has(x));
    const res = asked && r.responses[asked];
    const out = mine ? (r.status === 'done' ? ['送迎完了','badge-ok'] : r.status === 'matched' ? ['送迎中','badge-navy'] : r.status === 'cancelled' ? ['キャンセル',''] : ['成立','badge-navy'])
      : res && res.ans === 'decline' ? ['見送り',''] : r.status === 'searching' || r.status === 'nominee_wait' ? ['探索中',''] : res ? ['他社が成立',''] : ['無応答','badge-accent'];
    return { r, out, car: mine ? T.unitsOf(r).map(u => T.carLabel(db, u.carId)).join('・') : asked ? T.carLabel(db, asked) : '—' };
  });
  const okN = rows.filter(x => x.r.opId === o.id).length;
  return `<div class="page-h"><div><div class="eyebrow">業者コンソール</div><h1 tabindex="-1">配車履歴</h1><p>自社の車に届いた依頼と、その結果です。無応答が多い車は乗務員に確認してください。</p></div>
      <div class="seg"><button data-act="hDay" data-arg="1" aria-label="前の営業日">${ico('back')}</button><b style="padding:0 var(--s3)">${+m}月${+d}日</b><button data-act="hDay" data-arg="-1" aria-label="次の営業日" ${S.hDay <= 0 ? 'disabled style="opacity:.3"' : ''}>${ico('chev')}</button></div></div>
    <div class="tiles3"><div class="kpi sm"><div class="k">届いた依頼</div><div class="v">${rows.length}<small>件</small></div></div><div class="kpi sm hl"><div class="k">成立</div><div class="v">${okN}<small>件</small></div></div><div class="kpi sm"><div class="k">無応答</div><div class="v">${rows.filter(x => x.out[0] === '無応答').length}<small>件</small></div></div></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>受付</th><th>迎車</th><th>帰り</th><th class="r">台数</th><th>担当・通知した車</th><th>結果</th><th>お客様の評価</th></tr></thead><tbody>
      ${rows.map(x => `<tr><td class="num">${T.hm(x.r.createdAt)}</td><td class="wrap">${esc(x.r.pickup.address || x.r.pickup.label || '')}</td><td>${esc(x.r.dest ? x.r.dest.label : '乗車時に伝える')}</td><td class="r">${x.r.cars || 1}</td><td>${esc(x.car)}</td><td><span class="badge ${x.out[1]}">${x.out[0]}</span></td><td>${x.r.rating ? `<span class="stars-s">${'★'.repeat(x.r.rating.stars)}</span>${(x.r.rating.tags || []).length ? ` <span class="tiny muted">${esc(x.r.rating.tags.join('・'))}</span>` : ''}${x.r.rating.comment ? `<div class="tiny">「${esc(x.r.rating.comment)}」</div>` : ''}` : '—'}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">この営業日に届いた依頼はありません</td></tr>'}
    </tbody></table></div>`;
}

/* ---------- 日報（営業日＝昼12時〜翌昼12時） ---------- */
function dayKey(offset){ return T.bizDay(T.now() - offset*86400000); }
function reportRows(day){
  // 1台ごとに1行（複数台の依頼は台数分の行になる）
  return doneUnits(T.load(), me().id, u => T.bizDay(u.doneAt) === day && (S.carFilter2 == null || S.carFilter2 === 'all' || u.carId === S.carFilter2)).sort((a,b) => a.doneAt - b.doneAt);
}
function vReport(){
  const o = me(); const db = T.load();
  const day = dayKey(S.day); const rows = reportRows(day);
  const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  const [, m, d] = day.split('-');
  const cars = carsOf(db, o.id);
  const by = cars.map(c => { const x = rows.filter(r => r.carId === c.id); return { c, n: x.length, fare: x.reduce((s,r) => s + (r.fare||0), 0), km: x.reduce((s,r) => s + (r.distanceKm||0), 0) }; }).filter(x => x.n);
  return `<div class="page-h"><div><div class="eyebrow">業者コンソール</div><h1 tabindex="-1">日報</h1><p>送迎完了の入力から自動でできます。様式は運行管理簿の現物に合わせて調整予定です。</p></div>
      <div class="row no-print" style="flex-wrap:wrap"><div class="seg"><button data-act="day" data-arg="1" aria-label="前の営業日">${ico('back')}</button><b style="padding:0 var(--s3)">${+m}月${+d}日</b><button data-act="day" data-arg="-1" aria-label="次の営業日" ${S.day <= 0 ? 'disabled style="opacity:.3"' : ''}>${ico('chev')}</button></div>
        <select class="select" data-chg="carFilter2" style="width:auto;min-height:48px" aria-label="随伴車で絞り込む"><option value="all">全車</option>${cars.map(x => `<option value="${x.id}" ${S.carFilter2 === x.id ? 'selected' : ''}>${x.no}号車</option>`).join('')}</select></div></div>
    <div class="kpis"><div class="kpi sm"><div class="k">件数</div><div class="v">${rows.length}<small>件</small></div></div><div class="kpi sm hl"><div class="k">売上（代行料）</div><div class="v">${sum('fare').toLocaleString()}<small>円</small></div></div>
      <div class="kpi sm"><div class="k">走行距離</div><div class="v">${Math.round(sum('distanceKm')*10)/10}<small>km</small></div></div><div class="kpi sm"><div class="k">立替駐車場代</div><div class="v">${sum('parkingFee').toLocaleString()}<small>円</small></div></div>
      <div class="kpi sm"><div class="k">手配料の受け取り</div><div class="v">${rows.filter(r => r.feeReceived).length}<small>／${rows.length}件</small></div></div></div>
    ${by.length > 1 ? `<section class="box"><h2>車両別</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>随伴車</th><th class="r">件数</th><th class="r">距離</th><th class="r">代行料</th></tr></thead><tbody>${by.map(x => `<tr><td>${x.c.no}号車</td><td class="r">${x.n}</td><td class="r">${Math.round(x.km*10)/10}km</td><td class="r">${x.fare.toLocaleString()}円</td></tr>`).join('')}</tbody></table></div></section>` : ''}
    <section class="box" style="padding:0">${rows.length ? `<div class="tbl-wrap" style="border:0"><table class="tbl"><thead><tr><th>完了</th><th>随伴車</th><th>お迎え → 送迎先</th><th class="r">距離</th><th class="r">代行料</th><th class="r">立替</th><th>手配料</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="num">${T.hm(r.doneAt)}</td><td>${esc(T.carLabel(db, r.carId))}${r.cars > 1 ? `<br><span class="tiny muted">${r.cars}台口の${r.no}台目</span>` : ''}</td><td class="wrap">${esc(r.pickup.address || r.pickup.label)}<br><span class="muted">→ ${esc(r.dest ? r.dest.label : '—')}</span></td><td class="r">${r.distanceKm}km</td><td class="r">${r.fare != null ? r.fare.toLocaleString() : '—'}</td><td class="r">${(r.parkingFee||0).toLocaleString()}</td><td>${r.feeReceived ? '受領' : '<span style="color:var(--ng);font-weight:700">未受領</span>'}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted small" style="padding:var(--s5);text-align:center">この営業日の送迎はありません</p>`}</section>
    <div class="row no-print"><button class="btn btn-ghost" data-act="csv">${ico('doc')}CSVで保存</button><button class="btn btn-ghost" data-act="print">印刷・PDF</button></div>`;
}

/* ---------- 請求（月末締め・翌月自動決済） ---------- */
function vBill(){
  const o = me(); const db = T.load();
  const d = new Date(); d.setMonth(d.getMonth() - S.month);
  const key = T.monthKey(d.getTime());
  const chs = db.charges.filter(c => c.opId === o.id && T.monthKey(c.at) === key && !c.void);
  const fee = chs.reduce((s,c) => s + c.fee, 0), dep = chs.reduce((s,c) => s + c.deposit, 0);
  const ex = chs.filter(c => c.exempt), exRev = ex.filter(c => c.exempt === 'review').length;
  const due = new Date(d.getFullYear(), d.getMonth() + 1, 27);
  return `<div class="page-h"><div><div class="eyebrow">業者コンソール</div><h1 tabindex="-1">請求</h1><p>成立1台につき利用料${T.FEE_OP}円。お客様から預かった手配料${T.FEE_USER}円は、請求から差し引いて表示します。</p></div>
      <div class="seg"><button data-act="month" data-arg="1" aria-label="前の月">${ico('back')}</button><b style="padding:0 var(--s3)">${d.getFullYear()}年${d.getMonth()+1}月分</b><button data-act="month" data-arg="-1" aria-label="次の月" ${S.month <= 0 ? 'disabled style="opacity:.3"' : ''}>${ico('chev')}</button></div></div>
    ${o.payStatus === 'failed' || o.payStatus === 'suspended' ? `<div class="alert ng">${ico('alert')}<div>${o.payStatus === 'suspended' ? '未払いのため、新しい配車を止めています。' : '先月分の自動決済に失敗しました。'}カードまたは口座を確かめて、お支払いください。<div style="margin-top:var(--s2)"><button class="btn btn-navy" data-act="repay">いまの支払方法でもう一度決済する</button></div></div></div>` : ''}
    <div class="live" style="align-items:start">
    <section class="box bill"><div class="line"><span>成立台数</span><span class="a">${chs.length}<small style="font-size:13px">台</small></span></div>
      <div class="line"><span>請求額<br><span class="tiny muted">利用料${T.FEE_OP}円＋預り金${T.FEE_USER}円 × 台数</span></span><span class="a">${(fee + dep).toLocaleString()}円</span></div>
      <div class="line dep"><span>お預かり済<br><span class="tiny muted">お客様から受け取った手配料</span></span><span class="a">△${dep.toLocaleString()}円</span></div>
      <div class="line total"><b>実質ご負担額</b><span class="a">${fee.toLocaleString()}円</span></div></section>
    <div class="stack">
      <section class="box stack"><div class="between"><b>手配料のもらい忘れ（免除）</b><b>${ex.length}件</b></div>
        ${exRev ? `<p class="small" style="color:var(--warn)">うち${exRev}件は月間成立数の15%を超えたため、運営で確認しています。</p>` : `<p class="small muted">月間成立数の15%までは自動で免除します。</p>`}
        <p class="small muted">立替駐車場代は手配料・利用料とは別に管理し、相殺しません。</p></section>
      <section class="box stack"><div class="between"><b>お支払い方法</b>${o.payMethod ? '<span class="badge badge-ok">登録済み</span>' : '<span class="badge badge-ng">未登録</span>'}</div>
        ${o.payMethod ? `<p class="small muted">${esc(o.payLabel || '口座振替')}・${due.getMonth()+1}月${due.getDate()}日に自動でお支払い</p>` : `<p class="small">支払方法が未登録の間は、配車の対象外になります。</p>`}
        <button class="btn ${o.payMethod ? 'btn-ghost' : 'btn-primary'} btn-block" data-act="pay">${o.payMethod ? '変更する' : '支払方法を登録する'}</button></section>
    </div></div>`;
}

/* ---------- 登録情報 ---------- */
function vSet(){
  const o = me();
  return `<div class="page-h"><div><div class="eyebrow">業者コンソール</div><h1 tabindex="-1">登録情報</h1></div></div>
    <div class="live" style="align-items:start">
    <section class="box stack"><h2>会社情報</h2><dl class="kv"><dt>会社名</dt><dd>${esc(o.name)}</dd><dt>お客様の評価</dt><dd>${(() => { const q = T.ratingOf(T.load(), o.id); return q.avg ? `<span class="stars-s">★${q.avg}</span>（${q.n}件）` : 'まだありません'; })()}</dd><dt>電話</dt><dd class="copyable">${esc(o.phone)}</dd><dt>ログイン</dt><dd style="word-break:break-all">${esc(o.email)}</dd></dl>
      <p class="hint">ログインメールの変更は運営にご連絡ください。</p>
      <div class="between" style="min-height:48px"><span id="s-cashless">キャッシュレス決済に対応</span><button class="switch" role="switch" data-act="cap" data-arg="cashless" aria-checked="${!!o.cashless}" aria-labelledby="s-cashless"></button></div></section>
    <section class="box stack"><div class="between"><h2 style="margin:0">距離別の料金表</h2><button class="btn-text" data-act="tiers">編集</button></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>距離</th><th class="r">運賃</th></tr></thead><tbody>${o.tiers.map((t,i) => `<tr><td>${i ? o.tiers[i-1].upTo : 0}〜${t.upTo}km</td><td class="r">${t.fare.toLocaleString()}円</td></tr>`).join('')}</tbody></table></div>
      <p class="hint">お客様に見せる金額の目安と、送迎完了時の代行料の自動計算に使います。タダイマは運賃に上乗せしません。</p></section></div>`;
}

/* ---------- 地図（需給状況） ---------- */
function mountMap(){
  const el = document.getElementById('omap'); if (!el) return;
  map = TMap.mount(el, { center: D.CENTER, zoom: 14, wheel: false });
  updateMap(true);
  setTimeout(() => { if (map){ map.invalidate(); updateMap(true); } }, 80);
}
function updateMap(fit){
  if (!map) return;
  const o = me(); const db = T.load();
  const jobOf = {}; activeJobs(db, o.id).forEach(r => T.unitsOf(r).forEach(u => { if (u.status !== 'done') jobOf[u.carId] = r; }));
  const cars = carsOf(db, o.id).filter(c => c.status !== 'off').map(c => {
    const r = jobOf[c.id]; const p = r && r.carId === c.id ? T.jobPos(db, r) : T.livePos(c);
    return { ...p, html: `<div class="drv-pin"><span class="p" style="background:${c.status === 'job' ? 'var(--accent)' : 'var(--ok)'}">${c.no}</span><span class="n">${c.no}号車</span></div>` };
  });
  const reqs = db.requests.filter(r => r.status !== 'abandoned' && T.now() - r.createdAt < 3600000 && r.pickup.lat).map(r => ({ lat: r.pickup.lat, lng: r.pickup.lng, html: '<span class="req-dot"></span>' }));
  map.setMarkers([...reqs, ...cars]);
  if (fit) map.fit(cars.length ? cars : reqs, 40);
}

/* ---------- 描画 ---------- */
function render(){
  if (map){ map.remove(); map = null; }
  if (!me()){ app.innerHTML = vLogin(); return; }
  const p = S.page;
  const inner = p === 'live' ? vLive() : p === 'demand' ? vDemand() : p === 'history' ? vHistory() : p === 'report' ? vReport() : p === 'bill' ? vBill() : vSet();
  const st = window.scrollY; app.innerHTML = frame(inner); window.scrollTo(0, st);
  if (p === 'demand') mountMap();
}
// 配車状況は1秒ごとに描き直す（通知中の秒数）。開いている「…」メニューや入力中は待つ
function refreshLive(){
  if (S.page !== 'live' || !me() || document.querySelector('.scrim')) return;
  const m = document.getElementById('main'); if (!m) return;
  const a = document.activeElement; const focusKey = a && a.dataset && a.dataset.act ? `[data-act="${a.dataset.act}"]${a.dataset.arg ? `[data-arg="${a.dataset.arg}"]` : ''}` : null;
  const openAcc = m.querySelector('details.acc[open]');
  const st = window.scrollY;
  m.innerHTML = vLive();
  if (openAcc) m.querySelector('details.acc').open = true;
  if (focusKey){ const el = m.querySelector(focusKey); if (el) el.focus({ preventScroll: true }); }
  window.scrollTo(0, st);
}
let lastRing = 0;
T.subscribe(() => {
  if (!me()) return render();
  // 依頼が届いたら通知（オンのときだけ）
  const db = T.load(); const n = ringingOf(db, carsOf(db, me().id)).length;
  if (n > lastRing && localStorage.getItem('tadaima_op_notify') === '1' && window.Notification && Notification.permission === 'granted') new Notification('タダイマ：自社の車に依頼が届きました', { body: '乗務員のスマホで受けるか決めます。', tag: 'tadaima-op' });
  lastRing = n;
  if (S.page === 'live') refreshLive();
  else if (S.page === 'demand') updateMap();
  else if (!document.querySelector('.scrim') && !(document.activeElement && document.activeElement.matches('input,select'))) render();
});
setInterval(refreshLive, 1000);

app.addEventListener('change', (e) => { const k = e.target.dataset.chg; if (!k) return; S[k] = e.target.value; render(); });
app.addEventListener('submit', async (e) => {
  const f = e.target.dataset.form; if (!f) return; e.preventDefault();
  if (f === 'login'){
    const db = T.load(); const mail = document.getElementById('lgMail').value.trim();
    const o = db.operators.find(x => x.status === 'active' && x.email === mail);
    if (!o || document.getElementById('lgPw').value.length < 4){ UI.toast('メールアドレスかパスワードが違います', 'デモでは下の「ログインする会社」を選んでください'); return; }
    T.session.set('op', { opId: o.id, at: T.now() }); S.page = 'live'; render();
  } else {
    const name = document.getElementById('suName'), tel = document.getElementById('suTel'), mail = document.getElementById('suMail');
    const bad = [!name.value.trim() && name, !/^[0-9０-９-]{10,13}$/.test(tel.value.trim()) && tel, !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail.value.trim()) && mail].filter(Boolean);
    if (bad.length){ bad[0].focus(); UI.toast('入力を確かめてください'); return; }
    await UI.dialog({ title: '申込を受け付けました', body: `${name.value.trim()} さまの申込を受け付けました。運営が認定書類を確認したら、${mail.value.trim()} にログインのご案内を送ります（デモのため送信はしません）。`, actions: [{ label: '閉じる', value: null, kind: 'navy' }] });
    S.lgTab = 'login'; render();
  }
});
app.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act],[data-job]'); if (!b) return;
  const o = me(); const db = T.load();
  if (b.dataset.job === 'fix'){ const r = db.requests.find(x => x.id === b.dataset.arg); await TJob.fixPickup(r, r.carId, b); return; }
  if (b.dataset.job === 'reassign'){
    const r = db.requests.find(x => x.id === b.dataset.arg);
    const unitNo = +(b.dataset.unit || 1); const cur = T.unitsOf(r).find(u => u.no === unitNo);
    const free = carsOf(db, o.id).filter(c => c.status === 'idle' && !c.stopped);
    if (!free.length){ UI.toast('待機中の随伴車がありません'); return; }
    const v = await UI.dialog({ title: '担当を替える', body: `${r.cars > 1 ? unitNo + '台目の' : ''}いまの担当：${T.carLabel(db, cur.carId)}。連絡がつかない時などに使います。お客様にもお知らせします。`,
      html: `<label class="field" style="margin-top:var(--s3)"><span class="label">新しい担当</span><select class="select" id="ra">${free.map(c => `<option value="${c.id}">${c.no}号車（${esc(c.crew.join('・'))}・約${T.etaMin(c, r.pickup)}分）</option>`).join('')}</select></label>`,
      actions: [{ label: '替える', kind: 'navy', collect: (dl) => dl.querySelector('#ra').value }, { label: 'やめる', value: null }] });
    if (v){ const res = await T.api.reassign(r.id, v, T.uid('idem'), unitNo); UI.toast(res.ok ? '担当を替えました' : '替えられませんでした'); }
    return;
  }
  const a = b.dataset.act, arg = b.dataset.arg;
  switch (a){
    case 'lgTab': S.lgTab = arg; render(); document.querySelector(`[data-act="lgTab"][data-arg="${arg}"]`).focus(); break;
    case 'togglePw': { const v = document.getElementById('lgPw').value; S.showPw = !S.showPw; render(); document.getElementById('lgPw').value = v; document.querySelector('[data-act="togglePw"]').focus(); break; }
    case 'resetDone': { const v = document.getElementById('np').value; if (v.length < 8){ UI.toast('8文字以上にしてください'); break; } UI.toast('パスワードを設定しました', 'ログインしてください'); history.replaceState(null, '', location.pathname); params.delete('reset'); render(); break; }
    case 'page': S.page = arg; render(); window.scrollTo(0,0); break;
    case 'logout': if (await UI.confirm2('ログアウトしますか？', '', 'ログアウト', 'navy')){ T.session.set('op', null); render(); } break;
    case 'toggleOpen': {
      if (o.open && !await UI.confirm2('会社として受付を止めますか？', '全車に依頼が届かなくなります。', '止める', 'navy')) break;
      await T.api.setOpen(o.id, !o.open); UI.toast(!o.open ? '受付を再開しました' : '受付を止めました'); break;
    }
    case 'carFilter': S.carFilter = arg; render(); break;
    case 'hDay': S.hDay = Math.max(0, S.hDay + +arg); render(); break;
    case 'notify': {
      const on = localStorage.getItem('tadaima_op_notify') !== '1';
      if (on && window.Notification && Notification.permission === 'default') await Notification.requestPermission();
      if (on && window.Notification && Notification.permission === 'denied'){ UI.toast('ブラウザの設定で通知が止められています'); break; }
      localStorage.setItem('tadaima_op_notify', on ? '1' : '0'); UI.toast(on ? '通知をオンにしました' : '通知をオフにしました'); render(); break;
    }
    case 'carMenu': {
      const c = db.cars.find(x => x.id === arg);
      const v = await UI.dialog({ title: `${c.no}号車`, body: `${TJob.bodyName(c.body)}・${TJob.colorOf(c.color).name}・${c.plate || '番号なし'}／乗務員：${c.crew.join('・') || '未登録'}`,
        actions: [{ label: '車両・乗務員を編集', value: 'edit', kind: 'navy' }, ...(c.registered ? [{ label: '乗務員のスマホを替える', value: 'link' }] : []), ...(c.phone ? [{ label: `電話する（${c.phone}）`, value: 'tel' }] : []),
          ...(c.stopped ? [{ label: 'もう一度使う', value: 'restart' }] : [{ label: 'この車両を停止する', value: 'stop', kind: 'danger' }]), { label: '閉じる', value: null }] });
      if (v === 'edit') editCar(c.id);
      if (v === 'link'){ if (await UI.confirm2('新しいリンクを発行しますか？', '発行すると、いまの端末は使えなくなります。', '新しいリンクを発行する', 'navy')) issueLink(c.id); }
      if (v === 'tel') location.href = 'tel:' + c.phone.replace(/-/g, '');
      if (v === 'restart'){ await T.api.saveCar({ id: c.id, stopped: false }); UI.toast(`${c.no}号車を使えるようにしました`); }
      if (v === 'stop'){
        if (c.status === 'job'){ UI.toast('送迎中は停止できません'); break; }
        if (await UI.confirm2(`${c.no}号車を停止しますか？`, 'この車両には依頼が届かなくなります。日報の記録は残ります。「もう一度使う」で戻せます。', '停止する', 'navy')){ await T.api.setCarStatus(c.id, 'off'); await T.api.saveCar({ id: c.id, stopped: true }); UI.toast('停止しました'); }
      }
      break;
    }
    case 'carRestart': await T.api.saveCar({ id: arg, stopped: false }); UI.toast('使えるようにしました', '乗務員の稼働開始で依頼が届きます'); break;
    case 'carEdit': editCar(arg); break;
    case 'carLink': issueLink(arg); break;
    case 'day': S.day = Math.max(0, S.day + +arg); render(); break;
    case 'month': S.month = Math.max(0, S.month + +arg); render(); break;
    case 'csv': {
      const day = dayKey(S.day); const rows = reportRows(day);
      // 数式として読まれないよう、= + - @ で始まる値は先頭に ' を付ける
      const safe = (v) => { const s = String(v ?? ''); return /^[=+\-@]/.test(s) ? "'" + s : s; };
      const head = ['営業日','完了時刻','随伴車','お迎え','送迎先','距離km','代行料','立替駐車場代','手配料受領'];
      const body = rows.map(r => [day, T.hm(r.doneAt), T.carLabel(db, r.carId), r.pickup.address || r.pickup.label, r.dest ? r.dest.label : '', r.distanceKm, r.fare ?? '', r.parkingFee || 0, r.feeReceived ? '受領' : '未受領']);
      const csv = '﻿' + [head, ...body].map(x => x.map(c => `"${safe(c).replace(/"/g,'""')}"`).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const link = document.createElement('a'); link.href = url; link.download = `日報_${o.name}_${day}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      break;
    }
    case 'print': window.print(); break;
    case 'pay': {
      const v = await UI.dialog({ title: 'お支払い方法', body: '毎月末締め・翌月27日に自動でお支払いいただきます。',
        html: `<div class="stack" style="margin-top:var(--s4)" role="radiogroup" aria-label="お支払い方法">${['口座振替','クレジットカード'].map((x,i) => `<label class="li" style="border:1px solid var(--line);border-radius:var(--r-btn)"><input type="radio" name="pm" value="${x}" ${i===0?'checked':''} style="width:20px;height:20px;accent-color:var(--brand)"><span class="li-main"><span class="li-title">${x}</span></span></label>`).join('')}
          <p class="hint">デモのため、口座番号やカード番号は入力しません（本番では決済会社の画面で登録します）。</p></div>`,
        actions: [{ label: '登録する', kind: 'navy', collect: (d) => d.querySelector('input[name=pm]:checked').value }, { label: 'やめる', value: null }] });
      if (v){ await T.api.saveOperator(o.id, { payMethod: true, payLabel: v }); UI.toast('支払方法を登録しました', '配車の対象になりました'); }
      break;
    }
    case 'repay': { const res = await UI.submit(b, () => T.api.setPayStatus(o.id, 'ok')); if (res && res.ok) UI.toast('お支払いが完了しました', o.payStatus === 'suspended' ? '配車を再開しました' : 'ありがとうございました'); break; }
    case 'cap': await T.api.saveOperator(o.id, { [arg]: !o[arg] }); break;
    case 'tiers': {
      const v = await UI.dialog({ title: '距離別の料金表', html: `<div class="stack" style="margin-top:var(--s3)">${o.tiers.map((t,i) => `<label class="row"><span style="width:96px;font-size:14px">${i ? o.tiers[i-1].upTo : 0}〜${t.upTo}km</span><input class="input num" type="number" step="100" min="0" data-i="${i}" value="${t.fare}" aria-label="${t.upTo}kmまでの運賃"><span>円</span></label>`).join('')}</div>`,
        actions: [{ label: '保存する', kind: 'navy', collect: (d) => o.tiers.map((t,i) => ({ upTo: t.upTo, fare: Math.max(0, parseInt(d.querySelector(`[data-i="${i}"]`).value, 10) || t.fare) })) }, { label: 'やめる', value: null }] });
      if (v){ await T.api.saveOperator(o.id, { tiers: v }); UI.toast('料金表を保存しました'); }
      break;
    }
  }
});
// 車両の追加・編集
async function editCar(arg){
  const o = me(); const db = T.load();
  const nextNo = carsOf(db, o.id).reduce((m, c) => Math.max(m, c.no), 0) + 1;
  const c = arg === 'new' ? { no: nextNo, body:'minivan', color:'white', plate:'', crew:['',''], phone:'', mt:false, lhd:false } : db.cars.find(x => x.id === arg);
  const v = await UI.dialog({ title: arg === 'new' ? '車両を追加' : `${c.no}号車を編集`, html: `<div class="stack" style="margin-top:var(--s3)">
      <div class="row"><label class="field" style="flex:1"><span class="label">形</span><select class="select" id="cb">${D.BODY_TYPES.map(x => `<option value="${x.id}" ${c.body === x.id ? 'selected' : ''}>${x.name}</option>`).join('')}</select></label>
        <label class="field" style="flex:1"><span class="label">色</span><select class="select" id="cc">${D.COLORS.map(x => `<option value="${x.id}" ${c.color === x.id ? 'selected' : ''}>${x.name}</option>`).join('')}</select></label></div>
      <label class="field"><span class="label">車種<span class="opt">任意</span></span><input class="input" id="cmdl" value="${esc(c.model || '')}" maxlength="20" list="opCarModels" placeholder="例：アルファード"><datalist id="opCarModels">${TCar.SUGGEST.map(s => `<option value="${esc(s)}"></option>`).join('')}</datalist></label>
      <label class="field"><span class="label">車両番号</span><input class="input num" id="cp" value="${esc(c.plate)}" maxlength="8"></label>
      <div class="row"><label class="field" style="flex:1"><span class="label">乗務員1</span><input class="input" id="c1" value="${esc(c.crew[0] || '')}" maxlength="20"></label><label class="field" style="flex:1"><span class="label">乗務員2</span><input class="input" id="c2" value="${esc(c.crew[1] || '')}" maxlength="20"></label></div>
      <label class="field"><span class="label">端末の電話番号</span><input class="input num" id="ct" type="tel" value="${esc(c.phone || '')}" maxlength="13"></label>
      <label class="row"><input type="checkbox" id="cmt" ${c.mt ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--brand)">MT車を運転できる</label>
      <label class="row"><input type="checkbox" id="clh" ${c.lhd ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--brand)">左ハンドルを運転できる</label></div>`,
    actions: [{ label: arg === 'new' ? '追加してスマホ登録へ進む' : '保存する', kind: 'navy', collect: (dl) => ({ body: dl.querySelector('#cb').value, color: dl.querySelector('#cc').value, plate: dl.querySelector('#cp').value.trim(),
        model: dl.querySelector('#cmdl').value.trim(), crew: [dl.querySelector('#c1').value.trim(), dl.querySelector('#c2').value.trim()].filter(Boolean), phone: dl.querySelector('#ct').value.trim(), mt: dl.querySelector('#cmt').checked, lhd: dl.querySelector('#clh').checked }) },
      { label: 'やめる', value: null }] });
  if (!v) return;
  if (arg === 'new'){ const id = T.uid('c'); await T.api.saveCar({ id, opId: o.id, no: nextNo, ...v }); UI.toast('車両を追加しました'); issueLink(id); }
  else { await T.api.saveCar({ id: c.id, ...v }); UI.toast('保存しました'); }
}
// 乗務員のスマホを登録するリンク（24時間・1回だけ）
async function issueLink(carId){
  const res = await T.api.issueCarLink(carId);
  const c = T.load().cars.find(x => x.id === carId);
  const url = new URL('../driver/?link=' + res.token, location.href).href;
  let qr = '';
  if (window.qrcode){ const q = qrcode(0, 'M'); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); }
  const v = await UI.dialog({ title: 'このリンクを乗務員のスマホへ送ってください', html: `<p class="d-body">${c.no}号車・24時間以内に1回だけ開けます。</p>
      ${qr ? `<div class="qr" style="margin:var(--s3) auto 0;width:180px">${qr}</div><p class="hint" style="text-align:center">乗務員が目の前にいるなら、QRを読み取ってもらえます</p>` : ''}
      <p class="copyable small" style="word-break:break-all;background:var(--brand-mist);padding:var(--s3);border-radius:var(--r-sm);margin-top:var(--s3)">${esc(url)}</p>`,
    actions: [{ label: 'リンクをコピー', value: 'copy', kind: 'navy' }, { label: '開いてみる（デモ）', value: 'open' }, { label: '閉じる', value: null }] });
  if (v === 'copy'){ try { await navigator.clipboard.writeText(url); UI.toast('コピーしました'); } catch(e){ UI.toast('コピーできませんでした', 'リンクを長押ししてコピーしてください'); } }
  if (v === 'open') window.open(url, '_blank', 'noopener');
}
render();
})();
