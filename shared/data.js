/* デモ用の初期データ（店名・会社名はすべて架空） */
(function(){
const CENTER = { lat: 34.2262, lng: 135.1745 }; // 和歌山市 アロチ周辺

// 建物（POIにほぼ必ずある）
const BUILDINGS = [
  { id:'b1', name:'アロチ第一ビル', lat:34.22655, lng:135.17418, floors:5 },
  { id:'b2', name:'新内センタービル', lat:34.22598, lng:135.17502, floors:6 },
  { id:'b3', name:'友田町レジャービル', lat:34.22712, lng:135.17560, floors:4 },
  { id:'b4', name:'ぶらくり会館', lat:34.22540, lng:135.17366, floors:3 },
  { id:'b5', name:'北ノ新地プラザ', lat:34.22770, lng:135.17330, floors:7 },
  { id:'b6', name:'雑賀町ハイツ', lat:34.22488, lng:135.17610, floors:4 },
];

// 店舗マスタ（加盟店は member:true で QR トークン・合流写真・迎車メモ付き）
const SHOPS = [
  { id:'s1', name:'居酒屋 灯り', building:'b1', floor:'1F', member:true, token:'akari', memo:'店の正面に停車してください', photo:'front', parking:'ビル裏の月極（P-3）' },
  { id:'s2', name:'Bar 月の舟', building:'b1', floor:'3F', member:true, token:'tsukinofune', memo:'エレベーターで3F、右手奥', photo:'elevator', parking:'' },
  { id:'s3', name:'スナック 千鳥', building:'b1', floor:'4F', member:false },
  { id:'s4', name:'炉端 しおさい', building:'b2', floor:'1F', member:true, token:'shiosai', memo:'南側駐車場へ', photo:'south', parking:'南側コインP' },
  { id:'s5', name:'ラウンジ 凛', building:'b2', floor:'5F', member:false },
  { id:'s6', name:'カラオケ ルミナ', building:'b2', floor:'2F', member:false },
  { id:'s7', name:'焼鳥 とりまる', building:'b3', floor:'1F', member:false },
  { id:'s8', name:'Bar NOIR', building:'b3', floor:'3F', member:false },
  { id:'s9', name:'小料理 はまゆう', building:'b4', floor:'2F', member:true, token:'hamayu', memo:'1階の花屋の横の階段から', photo:'stairs', parking:'' },
  { id:'s10', name:'クラブ ステラ', building:'b5', floor:'6F', member:false },
  { id:'s11', name:'スナック ゆかり', building:'b5', floor:'2F', member:false },
  { id:'s12', name:'ダイニング 紀の香', building:'b6', floor:'1F', member:false },
];

// 帰り先（市→地区の粗い粒度。km はアロチからの概算距離）
const AREAS = [
  { city:'和歌山市', list:[
    { id:'w-center', name:'中心部', km:3, spread:1.5 },
    { id:'w-north', name:'北部（紀伊・六十谷）', km:8, spread:3 },
    { id:'w-east', name:'東部（和歌山駅東・岡崎）', km:6, spread:2.5 },
    { id:'w-south', name:'南部（紀三井寺・布引）', km:7, spread:2.5 },
    { id:'w-west', name:'西部（和歌浦・雑賀崎）', km:5, spread:2 },
  ]},
  { city:'近隣', list:[
    { id:'iwade', name:'岩出市方面', km:16, spread:4 },
    { id:'kainan', name:'海南市方面', km:12, spread:4 },
    { id:'kinokawa', name:'紀の川市方面', km:22, spread:5 },
    { id:'arida', name:'有田方面', km:28, spread:6 },
  ]},
];

// 距離別料金表（fareTiers）
const T = (m)=>[[3,2000],[5,2500],[8,3200],[12,4000],[16,5000],[22,6500],[30,8200],[40,10500]].map(([upTo,fare])=>({upTo,fare:Math.round(fare*m/100)*100}));

const OPERATORS = [
  { id:'o1', name:'みなと代行', phone:'073-000-1001', lat:34.2301, lng:135.1802, free:2, at:true, mt:true, lhd:false, cashless:true, tiers:T(1.00), rating:4.8, years:12 },
  { id:'o2', name:'紀州代行', phone:'073-000-1002', lat:34.2215, lng:135.1690, free:1, at:true, mt:false, lhd:false, cashless:false, tiers:T(0.95), rating:4.6, years:8 },
  { id:'o3', name:'わかば代行', phone:'073-000-1003', lat:34.2350, lng:135.1888, free:3, at:true, mt:true, lhd:true, cashless:true, tiers:T(1.05), rating:4.7, years:5 },
  { id:'o4', name:'さくら代行', phone:'073-000-1004', lat:34.2180, lng:135.1820, free:1, at:true, mt:true, lhd:false, cashless:false, tiers:T(0.92), rating:4.5, years:15 },
  { id:'o5', name:'ほしぞら代行', phone:'073-000-1005', lat:34.2420, lng:135.1650, free:2, at:true, mt:false, lhd:false, cashless:true, tiers:T(1.10), rating:4.9, years:3 },
  { id:'o6', name:'つばめ代行', phone:'073-000-1006', lat:34.2100, lng:135.1950, free:1, at:true, mt:true, lhd:false, cashless:false, tiers:T(0.98), rating:4.4, years:20 },
  { id:'o7', name:'かもめ代行', phone:'073-000-1007', lat:34.2480, lng:135.2050, free:2, at:true, mt:true, lhd:true, cashless:true, tiers:T(1.02), rating:4.6, years:7 },
];

const BODY_TYPES = [
  { id:'kei', name:'軽' }, { id:'compact', name:'コンパクト' }, { id:'sedan', name:'セダン' },
  { id:'suv', name:'SUV' }, { id:'minivan', name:'ミニバン' }, { id:'van', name:'1BOX・バン' }, { id:'other', name:'その他' },
];
const COLORS = [
  { id:'white', name:'白', hex:'#f4f5f7' }, { id:'silver', name:'シルバー', hex:'#c3c8cf' }, { id:'gray', name:'グレー', hex:'#7d838c' },
  { id:'black', name:'黒', hex:'#23262b' }, { id:'red', name:'赤', hex:'#c0302b' }, { id:'blue', name:'青', hex:'#2c5aa0' },
  { id:'green', name:'緑', hex:'#3f7a4c' }, { id:'brown', name:'茶・ベージュ', hex:'#a78763' }, { id:'yellow', name:'黄', hex:'#e5bd2e' }, { id:'orange', name:'オレンジ', hex:'#e8742c' },
  { id:'other', name:'その他', hex:'#9aa3b5' },
];

// 座標はアロチ（新内・友田町あたり）に合わせて補正
const SHIFT = { lat: -0.0016, lng: 0.0052 };
[CENTER, ...BUILDINGS, ...OPERATORS].forEach(p => { p.lat = +(p.lat + SHIFT.lat).toFixed(5); p.lng = +(p.lng + SHIFT.lng).toFixed(5); });

window.TDATA = { CENTER, BUILDINGS, SHOPS, AREAS, OPERATORS, BODY_TYPES, COLORS };
})();
