/* 運営管理（タダイマ社内用）：概況・業者・店舗・依頼・日報・不成立の記録・請求 */
(function(){
const { esc, ico } = UI;
const D = T.D;
const app = document.getElementById('app');
const today = () => T.bizDay(T.now());
const S = { page: 'dash', period: 'month', reason: 'all', billMonth: 0, agg: 'day', aggDate: today(), reqFilter: 'all', nFrom: T.bizDay(T.now() - 6*86400000), nTo: today(), nOp: 'all', showPw: false };
const bld = (id) => D.BUILDINGS.find(b => b.id === id);
const REASON = { all_declined:'全社見送り', no_response:'無応答', no_operator:'対象の会社なし', mixed:'見送り＋無応答', abandon_before_send:'送信前の離脱', cancel_searching:'マッチング中の取消' };
const STATUS = { applied:'申込', review:'審査待ち', approved:'承認', active:'受付中', stopped:'停止' };
const RSTATUS = { scheduled:['予約','badge-accent'], searching:['探索中',''], nominee_wait:['探索中',''], nominee_declined:['指名先が見送り','badge-accent'], matched:['成立','badge-navy'], done:['送迎完了','badge-ok'], cancelled:['キャンセル',''], unmatched:['不成立','badge-accent'] };
const condText = (c) => [c && c.mt ? 'MT' : '', c && c.lhd ? '左ハンドル' : '', c && c.cashless ? 'キャッシュレス' : ''].filter(Boolean).join('・') || '—';
const dt = (t) => { const d = new Date(t); return `${d.getMonth()+1}/${d.getDate()} ${T.hm(t)}`; };

/* ---------- 期間の絞り込み ---------- */
function inPeriod(t){
  const now = new Date();
  if (S.period === 'day') return T.bizDay(t) === T.bizDay(now.getTime());
  if (S.period === 'month') return T.monthKey(t) === T.monthKey(now.getTime());
  return new Date(t).getFullYear() === now.getFullYear();
}
const PLABEL = { day: '今日の営業日', month: '今月', year: '今年' };
// 取引の集計：日別＝その営業日、月別・年別＝対象日を含む月・年
function inAgg(t){
  const k = T.bizDay(t), d = S.aggDate;
  return S.agg === 'day' ? k === d : S.agg === 'month' ? k.slice(0, 7) === d.slice(0, 7) : k.slice(0, 4) === d.slice(0, 4);
}
// 送迎完了した1台ごとの記録（日報の1行）
const doneUnits = (db) => db.requests.flatMap(r => T.unitsOf(r).filter(u => u.status === 'done').map(u => ({ ...u, r })));

/* ---------- 概況（今日の状況＋取引の集計） ---------- */
function vDash(){
  const db = T.load();
  const td = db.requests.filter(r => T.bizDay(r.createdAt) === today() && r.status !== 'abandoned');
  const settled = td.filter(r => !['searching','nominee_wait','cancelled'].includes(r.status));
  const okReqs = td.filter(r => r.matchedAt);
  const okCars = okReqs.reduce((s, r) => s + (r.cars || 1), 0);
  const rate = settled.length ? Math.round(okReqs.length / settled.length * 100) + '<small>%</small>' : '—';
  const active = db.operators.filter(o => o.status === 'active');
  const open = active.filter(o => o.open && T.freeCars(db, o.id));
  const monthFee = db.charges.filter(c => !c.void && T.monthKey(c.at) === T.monthKey(T.now())).reduce((s, c) => s + (c.fee || 0), 0);
  const agg = doneUnits(db).filter(u => inAgg(u.doneAt));
  const [y, m, d] = S.aggDate.split('-');
  const aggTitle = S.agg === 'day' ? `${y}年${+m}月${+d}日` : S.agg === 'month' ? `${y}年${+m}月` : `${y}年`;
  const um = db.unmatched.filter(u => inPeriod(u.at));
  const done = db.requests.filter(r => inPeriod(r.createdAt) && r.status === 'done');
  const chs = db.charges.filter(c => inPeriod(c.at) && !c.void);
  const byOp = db.operators.map(o => {
    const mm = done.filter(r => r.opId === o.id); const miss = mm.filter(r => !r.feeReceived).length; const c = chs.filter(x => x.opId === o.id);
    return { o, n: c.length, rate: mm.length ? miss / mm.length : 0, review: c.filter(x => x.exempt === 'review').length };
  }).filter(x => x.n || x.o.status === 'active');
  return `<div class="page-h"><div><div class="eyebrow">運営ダッシュボード</div><h1 tabindex="-1">今日の状況</h1></div><p>表示中は自動で更新します</p></div>
    <div class="kpis k3">
      <div class="kpi"><div class="k">今日の依頼</div><div class="v">${td.length}<small>件</small></div></div>
      <div class="kpi hl"><div class="k">今日の成立台数</div><div class="v">${okCars}<small>台</small></div></div>
      <div class="kpi"><div class="k">今日の成立率</div><div class="v">${rate}</div></div>
      <div class="kpi"><div class="k">受付中 / 承認済み業者</div><div class="v">${open.length} / ${active.length}<small>社</small></div></div>
      <div class="kpi"><div class="k">導入店舗</div><div class="v">${db.shops.filter(s => s.member).length}<small>店</small></div></div>
      <div class="kpi"><div class="k">今月の手数料売上（税込）</div><div class="v">${monthFee.toLocaleString()}<small>円</small></div></div>
    </div>
    <p class="note">営業日（昼12時〜翌昼12時）で集計します。成立率は結果が決まった依頼が対象です（探索中・キャンセルは除く）。</p>
    <div class="links3">
      <button class="link-card" data-act="page" data-arg="reqs"><span><b>配車依頼を確認</b><span>探索・成立の状況を見る</span></span>${ico('chev')}</button>
      <button class="link-card" data-act="page" data-arg="ops"><span><b>業者を管理</b><span>審査・受付・ログインを確認</span></span>${ico('chev')}</button>
      <button class="link-card" data-act="page" data-arg="nippo"><span><b>日報を確認</b><span>取引と料金の記録を見る</span></span>${ico('chev')}</button>
    </div>
    <section class="box"><div class="box-h"><h2>取引の集計</h2><span class="note">送迎完了の日報から</span></div>
      <div class="filters"><label class="field"><span class="label">集計単位</span><select class="select" data-chg="agg">${[['day','日別'],['month','月別'],['year','年別']].map(([k,l]) => `<option value="${k}" ${S.agg === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span class="label">対象日</span><input class="input" type="date" data-chg="aggDate" value="${S.aggDate}"></label></div>
      <p class="note" style="margin-top:var(--s2)">${({ day:'選んだ日の取引を表示します。', month:'選んだ日を含む月の取引を表示します。', year:'選んだ日を含む年の取引を表示します。' })[S.agg]}</p>
      <h3 style="font-size:15px;margin:var(--s5) 0 var(--s3)">${aggTitle}</h3>
      <div class="stats4">
        <div><div class="k">取引数</div><div class="v">${agg.length}<small>件</small></div></div>
        <div><div class="k">代行料金</div><div class="v">${agg.reduce((s,u) => s + (u.fare || 0), 0).toLocaleString()}<small>円</small></div></div>
        <div><div class="k">立替駐車料</div><div class="v">${agg.reduce((s,u) => s + (u.parkingFee || 0), 0).toLocaleString()}<small>円</small></div></div>
        <div><div class="k">金額未入力</div><div class="v">${agg.filter(u => u.fare == null).length}<small>件</small></div></div>
      </div>
      <details class="acc" style="margin-top:var(--s4)"><summary>集計の範囲・金額について${ico('plus')}</summary><div class="acc-body">1台ごとの送迎完了（日報）を数えます。代行料金は乗務員が入力した金額です。立替駐車料は代行料金・手配料とは別の立替金です。手配料（1台250円）の売上は上の「今月の手数料売上」に出ます。</div></details>
    </section>
    <div class="page-h" style="margin-top:var(--s4)"><div><h2 style="font-size:18px">傾向</h2><p>${PLABEL[S.period]}</p></div>
      <div class="seg" role="group" aria-label="期間">${['day','month','year'].map(p => `<button data-act="period" data-arg="${p}" aria-pressed="${S.period === p}">${({day:'日',month:'月',year:'年'})[p]}</button>`).join('')}</div></div>
    <div class="two">
      <section class="box"><h2>直近14営業日の成立数</h2>${chart(db)}<p class="note" style="margin-top:var(--s2)">棒にカーソルを合わせると依頼数と成立率が出ます。</p></section>
      <section class="box"><h2>不成立の理由</h2>${reasonBars(um)}<p class="note" style="margin-top:var(--s3)">1件ずつの記録は「不成立の記録」で見られます。</p></section>
    </div>
    <section class="box"><h2>代行会社別</h2>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>会社</th><th>状態</th><th class="r">成立台数</th><th class="r">手配料 未回収率</th><th class="r">運営確認待ち</th><th>お客様の評価</th><th>支払方法</th></tr></thead><tbody>
      ${byOp.map(x => `<tr><td><b>${esc(x.o.name)}</b></td><td>${statusBadge(x.o)}</td><td class="r">${x.n}</td><td class="r" ${x.rate > T.EXEMPT_RATE ? 'style="color:var(--ng);font-weight:700"' : ''}>${Math.round(x.rate*100)}%</td><td class="r">${x.review || '—'}</td><td>${(() => { const q = T.ratingOf(db, x.o.id); return q.avg ? `<span class="stars-s">★${q.avg}</span> <span class="tiny muted">${q.n}件</span>` : '—'; })()}</td><td>${x.o.payMethod ? '<span class="badge badge-ok">登録済み</span>' : '<span class="badge badge-ng">未登録</span>'}</td></tr>`).join('')}
      </tbody></table></div><p class="note" style="margin-top:var(--s2)">未回収率が15%を超えた会社は赤で表示します（免除の自動承認は月間成立数の15%まで）。</p></section>`;
}

/* ---------- 依頼（配車依頼の一覧） ---------- */
const REQ_GROUPS = [['all','すべて'],['live','探索・成立中'],['done','送迎完了'],['unmatched','不成立'],['cancelled','キャンセル']];
function vReqs(){
  const db = T.load();
  const all = db.requests.filter(r => r.status !== 'abandoned').sort((a,b) => b.createdAt - a.createdAt);
  const pick = (r) => S.reqFilter === 'all' || (S.reqFilter === 'live' ? ['searching','nominee_wait','matched','nominee_declined'].includes(r.status) : r.status === S.reqFilter);
  const hit = all.filter(pick);
  return `<div class="page-h"><div><div class="eyebrow">運営コンソール</div><h1 tabindex="-1">配車依頼</h1><p>新しい順。迎車場所・帰り先・依頼元・結果を1件ずつ確認できます。</p></div></div>
    <div class="chips" role="group" aria-label="状態で絞り込む">${REQ_GROUPS.map(([k,l]) => `<button class="chip" data-act="reqFilter" data-arg="${k}" aria-pressed="${S.reqFilter === k}">${l}<span class="muted">${k === 'all' ? all.length : all.filter(r => k === 'live' ? ['searching','nominee_wait','matched','nominee_declined'].includes(r.status) : r.status === k).length}</span></button>`).join('')}</div>
    <div class="tbl-wrap" style="max-height:72vh"><table class="tbl"><thead><tr><th>日時</th><th>受付番号</th><th>迎車</th><th>帰り</th><th>依頼元</th><th class="r">台数</th><th>代行会社</th><th>状態</th></tr></thead><tbody>
    ${hit.slice(0, 200).map(r => { const st = RSTATUS[r.status] || [r.status, '']; return `<tr><td class="num">${dt(r.createdAt)}</td><td class="num">${esc(r.code || '')}</td><td class="wrap">${esc(r.pickup.address || r.pickup.label || '')}</td><td>${esc(r.dest ? r.dest.label : '乗車時に伝える')}</td><td>${r.source === 'shop' ? '店舗QR' : r.source === 'proxy' ? '代理手配' : '利用者'}</td><td class="r">${r.cars || 1}</td><td>${esc(T.opName(db, r.opId) || '—')}</td><td><span class="badge ${st[1]}">${st[0]}</span></td></tr>`; }).join('') || '<tr><td colspan="8" class="muted">該当する依頼はありません</td></tr>'}
    </tbody></table></div>${hit.length > 200 ? '<p class="note">新しい200件を表示しています。</p>' : ''}`;
}

/* ---------- 日報（全業者） ---------- */
function nippoRows(db){
  return doneUnits(db).filter(u => { const k = T.bizDay(u.doneAt); return k >= S.nFrom && k <= S.nTo && (S.nOp === 'all' || u.r.opId === S.nOp); }).sort((a,b) => b.doneAt - a.doneAt);
}
function vNippo(){
  const db = T.load(); const rows = nippoRows(db);
  const km = Math.round(rows.reduce((s,u) => s + (u.distanceKm || 0), 0) * 10) / 10;
  return `<div class="page-h"><div><div class="eyebrow">運営コンソール</div><h1 tabindex="-1">日報（全業者）</h1><p>乗務員の送迎完了の入力から自動でできる日報を、業者をまたいで見られます。</p></div><button class="btn btn-ghost" data-act="nippoCsv">${ico('doc')}CSVダウンロード</button></div>
    <section class="box"><div class="filters">
      <label class="field"><span class="label">開始（営業日）</span><input class="input" type="date" data-chg="nFrom" value="${S.nFrom}"></label>
      <label class="field"><span class="label">終了（営業日）</span><input class="input" type="date" data-chg="nTo" value="${S.nTo}"></label>
      <label class="field" style="min-width:220px"><span class="label">業者</span><select class="select" data-chg="nOp"><option value="all">すべての業者</option>${db.operators.map(o => `<option value="${o.id}" ${S.nOp === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label></div>
      <div class="stats4" style="margin-top:var(--s5)">
        <div><div class="k">取引数</div><div class="v">${rows.length}<small>件</small></div></div>
        <div><div class="k">走行距離</div><div class="v">${km}<small>km</small></div></div>
        <div><div class="k">代行料金</div><div class="v">${rows.reduce((s,u) => s + (u.fare || 0), 0).toLocaleString()}<small>円</small></div></div>
        <div><div class="k">立替駐車料</div><div class="v">${rows.reduce((s,u) => s + (u.parkingFee || 0), 0).toLocaleString()}<small>円</small></div></div>
      </div></section>
    <div class="tbl-wrap" style="max-height:70vh"><table class="tbl"><thead><tr><th>日時</th><th>業者</th><th>随伴車</th><th>出発地</th><th>目的地</th><th class="r">距離</th><th class="r">代行料金</th></tr></thead><tbody>
    ${rows.slice(0, 300).map(u => `<tr><td class="num">${dt(u.doneAt)}</td><td>${esc(T.opName(db, u.r.opId))}</td><td>${esc(T.carLabel(db, u.carId))}</td><td class="wrap">${esc(u.r.pickup.address || u.r.pickup.label || '')}</td><td>${esc(u.r.dest ? u.r.dest.label : '—')}</td><td class="r">${u.distanceKm ?? '—'}km</td><td class="r">${u.fare != null ? T.yen(u.fare) : '未入力'}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">この期間の日報はありません</td></tr>'}
    </tbody></table></div>`;
}

function chart(db){
  const days = Array.from({ length: 14 }, (_, i) => T.bizDay(T.now() - (13 - i) * 86400000));
  const data = days.map(d => {
    const rs = db.requests.filter(r => T.bizDay(r.createdAt) === d && r.status !== 'abandoned');
    return { d, req: rs.length, ok: rs.filter(r => r.matchedAt).length };
  });
  const max = Math.max(4, ...data.map(x => x.ok));
  const W = 560, H = 200, pl = 28, pb = 24, bw = (W - pl) / data.length;
  const ticks = [0, Math.round(max/2), max];
  return `<div style="position:relative"><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="直近14営業日の成立数の棒グラフ">
    ${ticks.map(t => { const y = H - pb - (t / max) * (H - pb - 10); return `<line x1="${pl}" x2="${W}" y1="${y}" y2="${y}" stroke="var(--line)" stroke-width="1"/><text x="${pl - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="var(--ink-muted)">${t}</text>`; }).join('')}
    ${data.map((x, i) => { const h = (x.ok / max) * (H - pb - 10); const X = pl + i * bw + bw * 0.22, w = bw * 0.56, Y = H - pb - h;
      const [, m, dd] = x.d.split('-');
      return `<g class="bar" data-tip="${+m}/${+dd}　依頼 ${x.req}件・成立 ${x.ok}件（${x.req ? Math.round(x.ok / x.req * 100) : 0}%）"><rect x="${pl + i*bw}" y="0" width="${bw}" height="${H - pb}" fill="transparent"/>
        <path d="M${X} ${H - pb}V${Y + Math.min(4, h)}q0-4 4-4h${w - 8}q4 0 4 4V${H - pb}z" fill="var(--brand)"/>
        ${i % 2 === 1 || i === 13 ? `<text x="${X + w/2}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--ink-muted)">${+m}/${+dd}</text>` : ''}</g>`; }).join('')}
    </svg><div id="tip" role="status" style="position:absolute;pointer-events:none;background:var(--brand);color:#fff;font-size:12px;font-weight:700;padding:6px 10px;border-radius:8px;white-space:nowrap;display:none"></div></div>
    <details style="margin-top:var(--s2)"><summary class="small muted" style="cursor:pointer;min-height:48px;display:flex;align-items:center">表で見る</summary><div class="tbl-wrap" style="margin-top:var(--s2)"><table class="tbl"><thead><tr><th>営業日</th><th class="r">依頼</th><th class="r">成立</th></tr></thead><tbody>${data.map(x => `<tr><td>${x.d}</td><td class="r">${x.req}</td><td class="r">${x.ok}</td></tr>`).join('')}</tbody></table></div></details>`;
}
function reasonBars(um){
  const counts = Object.keys(REASON).map(k => ({ k, n: um.filter(u => u.reason === k).length }));
  const max = Math.max(1, ...counts.map(c => c.n));
  return counts.map(c => `<div class="bar-row"><span>${REASON[c.k]}</span><span class="bar"><i style="width:${c.n / max * 100}%"></i></span><b class="num" style="text-align:right">${c.n}</b></div>`).join('');
}
function statusBadge(o){
  const cls = o.status === 'active' ? 'badge-ok' : o.status === 'stopped' ? 'badge-ng' : 'badge-accent';
  return `<span class="badge ${cls}">${STATUS[o.status] || o.status}</span>`;
}

/* ---------- 不成立の記録（1件ずつ） ---------- */
function vUnmatched(){
  const db = T.load();
  const list = db.unmatched.filter(u => S.reason === 'all' || u.reason === S.reason).sort((a,b) => b.at - a.at);
  return `<div class="page-h"><div><h1>不成立の記録</h1><p>依頼があったのに成立しなかった案件を1件ずつ残しています。後から作れないデータです。</p></div><button class="btn btn-ghost" data-act="umCsv">${ico('doc')}CSVで保存</button></div>
    <div class="reasons" role="group" aria-label="理由で絞り込む"><button class="chip" data-act="reason" data-arg="all" aria-pressed="${S.reason === 'all'}">すべて（${db.unmatched.length}）</button>${Object.entries(REASON).map(([k,l]) => `<button class="chip" data-act="reason" data-arg="${k}" aria-pressed="${S.reason === k}">${l}（${db.unmatched.filter(u => u.reason === k).length}）</button>`).join('')}</div>
    <div class="box" style="padding:0"><div class="tbl-wrap" style="border:0;max-height:70vh"><table class="tbl"><thead><tr><th>日時</th><th>迎車エリア</th><th>迎車地点</th><th>目的地方面</th><th>条件</th><th class="r">通知社数</th><th>理由</th></tr></thead><tbody>
      ${list.slice(0, 300).map(u => `<tr><td class="num">${dt(u.at)}</td><td>${esc(u.area)}</td><td class="wrap">${esc(u.pickup || '—')}</td><td>${esc(u.dest)}</td><td>${esc(condText(u.conds))}</td><td class="r">${u.notified}</td><td><span class="badge ${u.reason.startsWith('abandon') || u.reason === 'cancel_searching' ? '' : 'badge-accent'}">${REASON[u.reason] || u.reason}</span></td></tr>`).join('')}
    </tbody></table></div></div>${list.length > 300 ? `<p class="note">新しい300件を表示しています（CSVには全件が入ります）。</p>` : ''}`;
}

/* ---------- 代行会社 ---------- */
function vOps(){
  const db = T.load();
  return `<div class="page-h"><div><h1>業者</h1><p>申込 → 審査待ち → 承認 → 受付中。支払方法が未登録の会社は配車の対象外です。</p></div></div>
    <div class="box" style="padding:0"><div class="tbl-wrap" style="border:0"><table class="tbl"><thead><tr><th>会社</th><th>状態</th><th>営業</th><th>支払方法</th><th>ログインメール</th><th>操作</th></tr></thead><tbody>
    ${db.operators.map(o => `<tr><td><b>${esc(o.name)}</b><br><span class="tiny muted">${esc(o.phone)}</span></td><td>${statusBadge(o)}</td><td>${o.status === 'active' ? (o.open ? `受付中・空き${T.freeCars(db, o.id)}台・稼働${db.cars.filter(c => c.opId === o.id && c.status !== "off").length}台` : '休止') : '—'}${T.isHuman(o.id) ? ' <span class="badge">画面を開いています</span>' : ''}</td>
      <td>${o.payMethod ? '<span class="badge badge-ok">登録済み</span>' : '<span class="badge badge-ng">未登録</span>'}</td><td>${esc(o.email)}</td>
      <td><div class="row" style="gap:4px">${o.status === 'review' || o.status === 'applied' ? `<button class="btn btn-navy" style="min-height:48px;font-size:13px;padding:0 12px" data-act="approve" data-arg="${o.id}">承認する</button>` : o.status === 'active' ? `<button class="btn btn-ghost" style="min-height:48px;font-size:13px;padding:0 12px" data-act="stop" data-arg="${o.id}">停止</button>` : `<button class="btn btn-ghost" style="min-height:48px;font-size:13px;padding:0 12px" data-act="approve" data-arg="${o.id}">再開</button>`}
        <button class="btn btn-ghost" style="min-height:48px;font-size:13px;padding:0 12px" data-act="reset" data-arg="${o.id}">再設定リンクを発行</button>
        <button class="btn btn-text" style="min-height:48px;font-size:13px" data-act="email" data-arg="${o.id}">メール変更</button></div></td></tr>`).join('')}
    </tbody></table></div></div>
    <p class="note">パスワードはハッシュ化して保存し、運営でも見ることはできません。運営ができるのは再設定リンクの発行だけです。</p>`;
}

/* ---------- 店舗 ---------- */
function vShops(){
  const db = T.load();
  const list = [...db.shops].sort((a,b) => (b.member - a.member) || a.name.localeCompare(b.name, 'ja'));
  return `<div class="page-h"><div><h1>店舗</h1><p>加盟店はQRから開くと迎車場所の入力がいりません。合流地点の写真は導入時に撮影してください。</p></div><button class="btn btn-navy" data-act="shopEdit" data-arg="new">${ico('plus')}店舗を登録</button></div>
    <div class="box" style="padding:0"><div class="tbl-wrap" style="border:0"><table class="tbl"><thead><tr><th>店名</th><th>建物・階</th><th>区分</th><th>迎車メモ</th><th>写真</th><th>操作</th></tr></thead><tbody>
    ${list.map(s => `<tr><td><b>${esc(s.name)}</b>${s.learned ? ' <span class="badge">乗務員の補正で追加</span>' : ''}</td><td>${esc(bld(s.building) ? bld(s.building).name : '')} ${esc(s.floor)}</td><td>${s.member ? '<span class="badge badge-navy">加盟店</span>' : '<span class="tiny muted">店舗マスタ</span>'}</td>
      <td class="wrap">${esc(s.memo || '—')}</td><td>${s.photoData ? '<span class="badge badge-ok">あり</span>' : s.photo ? '<span class="badge">サンプル</span>' : '—'}</td>
      <td><div class="row" style="gap:4px"><button class="btn btn-ghost" style="min-height:48px;font-size:13px;padding:0 12px" data-act="shopEdit" data-arg="${s.id}">編集</button>${s.member ? `<button class="btn btn-ghost" style="min-height:48px;font-size:13px;padding:0 12px" data-act="qr" data-arg="${s.id}">${ico('qr')}QR</button>` : ''}</div></td></tr>`).join('')}
    </tbody></table></div></div>`;
}

/* ---------- 請求 ---------- */
// 決済の状態：決済済み／失敗（再通知中）／未払いで配車停止。デモでは運営が切り替える
function payCell(o){
  if (!o.payMethod) return '<span class="badge badge-ng">支払方法なし</span>';
  const st = o.payStatus || 'ok';
  if (st === 'failed') return `<div class="pay-cell"><span class="badge badge-accent">決済失敗・再通知中</span><button class="btn btn-ghost mini-btn" data-act="payStatus" data-arg="${o.id}|suspended">配車を止める</button><button class="btn btn-ghost mini-btn" data-act="payStatus" data-arg="${o.id}|ok">入金を確認</button></div>`;
  if (st === 'suspended') return `<div class="pay-cell"><span class="badge badge-ng">未払い・配車停止中</span><button class="btn btn-ghost mini-btn" data-act="payStatus" data-arg="${o.id}|ok">入金を確認して再開</button></div>`;
  return `<div class="pay-cell">${S.billMonth === 0 ? '<span class="tiny muted">締め前</span>' : '<span class="badge badge-ok">決済済み</span>'}<button class="btn btn-ghost mini-btn" data-act="payStatus" data-arg="${o.id}|failed">決済失敗にする（デモ）</button></div>`;
}
function vBill(){
  const db = T.load();
  const d = new Date(); d.setMonth(d.getMonth() - S.billMonth); const key = T.monthKey(d.getTime());
  const rows = db.operators.map(o => {
    const c = db.charges.filter(x => x.opId === o.id && T.monthKey(x.at) === key && !x.void);
    const fee = c.reduce((s,x) => s + x.fee, 0), dep = c.reduce((s,x) => s + x.deposit, 0);
    return { o, n: c.length, fee, dep, review: c.filter(x => x.exempt === 'review'), auto: c.filter(x => x.exempt === 'auto').length };
  }).filter(x => x.n);
  const tot = rows.reduce((s, x) => ({ n: s.n + x.n, fee: s.fee + x.fee, dep: s.dep + x.dep }), { n:0, fee:0, dep:0 });
  return `<div class="page-h"><div><h1>請求</h1><p>月末締め・翌月27日に自動決済。請求書には「請求額」「お預かり済」「実質ご負担額」を表示します。</p></div>
      <div class="seg"><button data-act="billM" data-arg="1" aria-label="前の月">${ico('back')}</button><button aria-pressed="true" tabindex="-1">${d.getFullYear()}年${d.getMonth()+1}月</button><button data-act="billM" data-arg="-1" aria-label="次の月" ${S.billMonth <= 0 ? 'disabled style="opacity:.3"' : ''}>${ico('chev')}</button></div></div>
    <div class="kpis">${[['成立台数', tot.n, '台'], ['請求額', (tot.fee + tot.dep).toLocaleString(), '円'], ['お預かり済', tot.dep.toLocaleString(), '円'], ['実質ご負担額（売上）', tot.fee.toLocaleString(), '円']].map(([k,v,u]) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}<small>${u}</small></div></div>`).join('')}</div>
    <div class="box" style="padding:0"><div class="tbl-wrap" style="border:0"><table class="tbl"><thead><tr><th>会社</th><th class="r">成立台数</th><th class="r">請求額</th><th class="r">お預かり済</th><th class="r">実質ご負担額</th><th class="r">自動免除</th><th>運営確認</th><th>決済</th></tr></thead><tbody>
    ${rows.map(x => `<tr><td><b>${esc(x.o.name)}</b></td><td class="r">${x.n}</td><td class="r">${(x.fee + x.dep).toLocaleString()}</td><td class="r">△${x.dep.toLocaleString()}</td><td class="r"><b>${x.fee.toLocaleString()}</b></td><td class="r">${x.auto || '—'}</td>
      <td>${x.review.length ? `<button class="btn btn-ghost" style="min-height:48px;font-size:13px;padding:0 12px" data-act="review" data-arg="${x.o.id}|${key}">${x.review.length}件を確認</button>` : '—'}</td>
      <td>${payCell(x.o)}</td></tr>`).join('')}
    </tbody></table></div></div>
    <p class="note">自動決済に失敗した会社には、3日ごとにメールとSMSで再通知します。14日たっても未払いなら、新しい配車を止めます（デモではボタンで切り替えます）。</p>
    <p class="note">立替駐車場代は役務の対価ではない立替金のため、ここには含めず相殺もしません。成立後30秒以内の取消は請求の対象外にしています。</p>`;
}

/* ---------- 枠（白いサイドメニュー＋パンくず） ---------- */
const NAV = [['dash','概況','chart'],['ops','業者','building'],['shops','店舗','home'],['reqs','依頼','car'],['nippo','日報','doc'],['unmatched','不成立の記録','alert'],['bill','請求','yen']];
function frame(inner){
  const db = T.load();
  const pending = db.operators.filter(o => o.status === 'review' || o.status === 'applied').length;
  const cur = NAV.find(n => n[0] === S.page);
  return `<div class="cs"><nav class="cs-side" aria-label="運営メニュー"><div class="brand">${TBrand.lockup({ cls: 'logo' })}<small>管理システム（運営）</small></div>
    ${NAV.map(([k,l,i]) => `<button class="nav-i" data-act="page" data-arg="${k}" ${S.page === k ? 'aria-current="page"' : ''}>${ico(i)}${l}${k === 'ops' && pending ? `<span class="cnt">${pending}</span>` : ''}</button>`).join('')}
    <div class="foot"><span class="who">運営管理者</span><button class="btn btn-ghost" data-act="resetDemo">デモを初期化</button><button class="btn btn-ghost" data-act="logout">ログアウト</button></div></nav>
    <div class="cs-body"><div class="crumb"><span>運営コンソール<span class="sep">/</span><b>${cur ? cur[1] : ''}</b></span><span>運営管理者</span></div>
    <main class="cs-main" id="main">${inner}</main></div></div>`;
}
/* ---------- ログイン（ロゴ＋役割ピル・メール・パスワード） ---------- */
function vLogin(){
  return `<div class="lg"><div class="lg-top">${TBrand.lockup({ cls: 'logo' })}<span class="role-pill">運営管理</span></div>
    <h1>管理者ログイン</h1>
    <form class="lg-card" data-form="login" novalidate>
      <label class="field"><span class="label">メールアドレス</span><input class="input" id="lgMail" type="email" autocomplete="username" placeholder="mail@example.com" value="admin@tadaima.demo"></label>
      <div class="field"><label class="label" for="lgPw">パスワード</label><div class="pw"><input class="input" id="lgPw" type="${S.showPw ? 'text' : 'password'}" autocomplete="current-password" value="tadaima-demo"><button type="button" class="btn btn-soft" data-act="togglePw" aria-pressed="${S.showPw}">${S.showPw ? '隠す' : '表示'}</button></div></div>
      <button type="submit" class="btn btn-navy btn-block btn-lg">ログインする</button>
      <p class="demo">デモ用のアカウントを入れてあります。そのまま「ログインする」を押してください。</p>
    </form>
    <details class="acc-card"><summary>ログインできないときは${ico('plus')}</summary><div class="acc-in"><p>パスワードを忘れたときは、社内の管理担当者が再設定します。</p><p>パスワードはハッシュ化して保存しているため、運営からも見ることはできません。</p></div></details>
    <a class="btn btn-text" href="../" style="justify-self:center">${ico('back')}利用者の画面へ</a></div>`;
}
function render(){
  if (!T.session.get('admin')){ app.innerHTML = vLogin(); return; }
  const p = S.page;
  const inner = p === 'dash' ? vDash() : p === 'reqs' ? vReqs() : p === 'nippo' ? vNippo() : p === 'unmatched' ? vUnmatched() : p === 'ops' ? vOps() : p === 'shops' ? vShops() : vBill();
  const st = window.scrollY; app.innerHTML = frame(inner); window.scrollTo(0, st);
}
app.addEventListener('submit', (e) => {
  if (e.target.dataset.form !== 'login') return;
  e.preventDefault();
  const mail = document.getElementById('lgMail').value.trim(), pw = document.getElementById('lgPw').value;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail) || pw.length < 4){ UI.toast('メールアドレスとパスワードを確かめてください'); return; }
  T.session.set('admin', { at: T.now(), mail }); render();
});
app.addEventListener('change', (e) => {
  const k = e.target.dataset.chg; if (!k || !e.target.value) return;
  S[k] = e.target.value; render();
});
function download(name, rows){
  const csv = '﻿' + rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g,'""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type:'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function editShop(id){
  const db = T.load();
  const s = id === 'new' ? { name:'', building: D.BUILDINGS[0].id, floor:'1F', member:true, memo:'', address:'', parking:'' } : db.shops.find(x => x.id === id);
  let photo = s.photoData || null;
  const v = await UI.dialog({ title: id === 'new' ? '店舗を登録' : '店舗を編集', html: `<div class="stack" style="margin-top:var(--s3)">
      <label class="field"><span class="label">店名</span><input class="input" id="sn" value="${esc(s.name)}" maxlength="30"></label>
      <label class="field"><span class="label">住所（固定迎車場所）</span><input class="input" id="sa" value="${esc(s.address || '')}" placeholder="和歌山市友田町〇丁目〇-〇" maxlength="60"></label>
      <div class="row"><label class="field" style="flex:2"><span class="label">建物</span><select class="select" id="sb">${D.BUILDINGS.map(b => `<option value="${b.id}" ${s.building === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
        <label class="field" style="flex:1"><span class="label">階</span><select class="select" id="sf">${Array.from({length:8},(_,i)=>`<option ${s.floor === (i+1)+'F' ? 'selected' : ''}>${i+1}F</option>`).join('')}</select></label></div>
      <label class="field"><span class="label">迎車メモ</span><input class="input" id="sm" value="${esc(s.memo || '')}" placeholder="例：南側駐車場へ" maxlength="40"></label>
      <label class="field"><span class="label">お店の駐車場</span><input class="input" id="sp" value="${esc(s.parking || '')}" placeholder="例：ビル裏の月極（P-3）" maxlength="40"></label>
      <div class="field"><span class="label">合流地点の写真</span><input type="file" id="sph" accept="image/*" class="small"><div id="phv">${photo ? `<img class="photo-prev" src="${photo}" alt="合流地点の写真">` : ''}</div><span class="hint">乗務員が実際に見る景色を撮ってください。</span></div>
      <div class="between"><span id="smL">加盟店（QRで呼べる）</span><button class="switch" role="switch" id="smem" aria-checked="${!!s.member}" aria-labelledby="smL" type="button"></button></div></div>`,
    actions: [{ label:'保存する', kind:'navy', collect: (d) => {
      const name = d.querySelector('#sn').value.trim(); if (!name){ d.querySelector('#sn').focus(); return false; }
      return { id: s.id, name, address: d.querySelector('#sa').value.trim(), building: d.querySelector('#sb').value, floor: d.querySelector('#sf').value, memo: d.querySelector('#sm').value.trim(), parking: d.querySelector('#sp').value.trim(),
        member: d.querySelector('#smem').getAttribute('aria-checked') === 'true', token: s.token || Math.random().toString(36).slice(2, 10), photoData: window.__shopPhoto || photo };
    } }, { label:'やめる', value:null }] });
  if (v){ if (!v.id) delete v.id; await T.api.saveShop(v); UI.toast('保存しました'); }
}
document.addEventListener('change', (e) => {
  if (e.target.id !== 'sph') return;
  const file = e.target.files[0]; if (!file) return;
  const img = new Image(); const url = URL.createObjectURL(file);
  img.onload = () => { const c = document.createElement('canvas'); const k = Math.min(1, 480 / img.width); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/jpeg', .72); document.getElementById('phv').innerHTML = `<img class="photo-prev" src="${data}" alt="合流地点の写真">`; window.__shopPhoto = data; URL.revokeObjectURL(url); };
  img.src = url;
});
document.addEventListener('click', (e) => { const sw = e.target.closest('#smem'); if (sw) sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') === 'true' ? 'false' : 'true'); });

app.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, arg = b.dataset.arg; const db = T.load();
  switch (a){
    case 'togglePw': { const v = document.getElementById('lgPw').value, m = document.getElementById('lgMail').value; S.showPw = !S.showPw; render(); document.getElementById('lgPw').value = v; document.getElementById('lgMail').value = m; document.querySelector('[data-act="togglePw"]').focus(); break; }
    case 'reqFilter': S.reqFilter = arg; render(); break;
    case 'payStatus': {
      const [opId, st] = arg.split('|'); const o = db.operators.find(x => x.id === opId);
      if (st === 'suspended' && !await UI.confirm2(`${o.name}の新しい配車を止めますか？`, '未払いが解消するまで、この会社には依頼が届かなくなります。進行中の送迎はそのまま続きます。', '配車を止める', 'navy')) break;
      await T.api.setPayStatus(opId, st);
      UI.toast({ failed: '決済失敗にしました', suspended: '新しい配車を止めました', ok: '入金を確認しました' }[st], st === 'failed' ? '業者へ再通知します（デモ）' : st === 'ok' ? '配車の対象に戻りました' : '');
      break;
    }
    case 'nippoCsv': download(`日報_全業者_${S.nFrom}_${S.nTo}.csv`, [['日時','業者','随伴車','出発地','目的地','距離km','代行料金','立替駐車料'], ...nippoRows(db).map(u => [new Date(u.doneAt).toLocaleString('ja-JP'), T.opName(db, u.r.opId), T.carLabel(db, u.carId), u.r.pickup.address || u.r.pickup.label, u.r.dest ? u.r.dest.label : '', u.distanceKm, u.fare ?? '', u.parkingFee || 0])]); break;
    case 'logout': T.session.set('admin', null); render(); break;
    case 'page': S.page = arg; render(); window.scrollTo(0,0); document.getElementById('main').querySelector('h1')?.focus?.(); break;
    case 'period': S.period = arg; render(); break;
    case 'reason': S.reason = arg; render(); break;
    case 'billM': S.billMonth = Math.max(0, S.billMonth + +arg); render(); break;
    case 'umCsv': download(`不成立の記録_${T.bizDay(T.now())}.csv`, [['日時','迎車エリア','迎車地点','目的地方面','条件','通知社数','理由'], ...db.unmatched.sort((x,y) => x.at - y.at).map(u => [new Date(u.at).toLocaleString('ja-JP'), u.area, u.pickup, u.dest, condText(u.conds), u.notified, REASON[u.reason] || u.reason])]); break;
    case 'approve': await T.api.approve(arg, 'active'); UI.toast('受付を開始しました'); break;
    case 'stop': if (await UI.confirm2('この会社を停止しますか？', '新しい依頼が届かなくなります。', '停止する', 'navy')){ await T.api.approve(arg, 'stopped'); } break;
    case 'reset': {
      const o = db.operators.find(x => x.id === arg);
      if (!await UI.confirm2('再設定リンクを発行しますか？', `${o.name}（${o.email}）にリンクを送ります。今のパスワードは運営からは見えません。`, '発行する', 'navy')) break;
      const r = await T.api.issueReset(arg);
      UI.dialog({ title:'再設定リンクを発行しました', html:`<p class="d-body">デモのため、メールの代わりにここに表示します。</p><p class="copyable small" style="word-break:break-all;background:var(--brand-mist);padding:var(--s3);border-radius:var(--r-sm);margin-top:var(--s3)">${esc(r.url)}</p>`, actions:[{ label:'閉じる', value:null }] });
      break;
    }
    case 'email': {
      const o = db.operators.find(x => x.id === arg);
      const v = await UI.dialog({ title:'ログインメールの変更', html:`<label class="field" style="margin-top:var(--s3)"><span class="label">新しいメールアドレス</span><input class="input" id="em" type="email" value="${esc(o.email)}"></label>`,
        actions:[{ label:'変更する', kind:'navy', collect:(d) => { const v = d.querySelector('#em').value.trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)){ d.querySelector('#em').focus(); return false; } return v; } }, { label:'やめる', value:null }] });
      if (v){ await T.api.saveOperator(arg, { email: v }); UI.toast('変更しました'); }
      break;
    }
    case 'shopEdit': window.__shopPhoto = undefined; await editShop(arg); break;
    case 'qr': {
      const s = db.shops.find(x => x.id === arg);
      const url = new URL('../shop/?t=' + s.token, location.href).href;
      let img = '';
      if (window.qrcode){ const q = qrcode(0, 'M'); q.addData(url); q.make(); img = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); }
      UI.dialog({ title: `${s.name} の店舗QR`, html: `<div class="qr" style="margin-top:var(--s3)">${img || '<p class="muted small">QRを作れませんでした</p>'}<p class="copyable small" style="word-break:break-all;text-align:center">${esc(url)}</p><p class="hint">入口・第1駐車場など、場所ごとに複数発行できます（本番）。</p></div>`,
        actions: [{ label:'開いてみる', value:'open', kind:'navy' }, { label:'閉じる', value:null }] }).then(v => { if (v === 'open') window.open(url, '_blank', 'noopener'); });
      break;
    }
    case 'review': {
      const [opId, key] = arg.split('|');
      const list = db.charges.filter(c => c.opId === opId && T.monthKey(c.at) === key && c.exempt === 'review');
      const v = await UI.dialog({ title:'手配料の免除を確認', body:`月間成立数の15%を超えた免除申告が${list.length}件あります。`, actions:[{ label:'免除を認める', value:'ok', kind:'navy' }, { label:'免除しない（請求する）', value:'ng' }, { label:'あとで', value:null }] });
      if (v){ await T.api.reviewExempt(list.map(c => c.id), v === 'ok'); UI.toast('確認しました'); }
      break;
    }
    case 'resetDemo': if (await UI.confirm2('デモを初期化しますか？', 'すべての依頼・設定がはじめの状態に戻ります。', '初期化する', 'navy')){ T.api.reset(); UI.toast('初期化しました'); } break;
  }
});

// グラフのツールチップ
app.addEventListener('pointermove', (e) => {
  const g = e.target.closest('.bar'); const tip = document.getElementById('tip'); if (!tip) return;
  if (!g){ tip.style.display = 'none'; return; }
  const box = tip.parentElement.getBoundingClientRect();
  tip.textContent = g.dataset.tip; tip.style.display = 'block';
  tip.style.left = Math.min(box.width - tip.offsetWidth, Math.max(0, e.clientX - box.left - tip.offsetWidth/2)) + 'px';
  tip.style.top = Math.max(0, e.clientY - box.top - 44) + 'px';
});
app.addEventListener('pointerleave', () => { const tip = document.getElementById('tip'); if (tip) tip.style.display = 'none'; }, true);
T.subscribe(() => { if (!document.querySelector('.scrim') && !(document.activeElement && document.activeElement.matches('input,select'))) render(); });
render();
})();
