/* 地図（Leaflet + 地図タイル）。読み込めない環境では簡易表示に切り替える */
(function(){
function carIcon(eta, label){
  return L.divIcon({ className:'', iconSize:[60,56], iconAnchor:[30,20],
    html:`<div class="map-car"><div class="mc-dot"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16v-3l2-5h14l2 5v3"/><path d="M3 16h18"/><circle cx="7" cy="16" r="2"/><circle cx="17" cy="16" r="2"/></svg></div>${eta != null ? `<div class="mc-eta">${label ? label + ' ' : ''}${eta}分</div>` : ''}</div>` });
}
function mount(el, opts){
  opts = opts || {};
  if (!window.L){
    el.innerHTML = '<div style="height:100%;display:grid;place-items:center;color:var(--ink-muted);font-size:13px;background:repeating-linear-gradient(45deg,var(--subtle) 0 12px,var(--brand-mist) 12px 24px)">地図を読み込めませんでした</div>';
    return { setMarkers(){}, setPickup(){}, setCars(){}, setRoute(){}, fit(){}, center(){ return T.D.CENTER; }, on(){}, invalidate(){}, remove(){} };
  }
  const c = opts.center || T.D.CENTER;
  const map = L.map(el, { zoomControl:false, attributionControl:true, center:[c.lat, c.lng], zoom: opts.zoom || 16, tap:false, scrollWheelZoom: opts.wheel !== false });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom:19,
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
  let pin = null, cars = [], marks = [], route = null;
  const api = {
    map,
    setPickup(p){
      if (!p){ if (pin){ pin.remove(); pin = null; } return; }
      const icon = L.divIcon({ className:'', html: UI.pinSvg, iconSize:[44,52], iconAnchor:[22,50] });
      if (!pin) pin = L.marker([p.lat, p.lng], { icon, keyboard:false, interactive:false }).addTo(map); else pin.setLatLng([p.lat, p.lng]);
    },
    setCars(list){
      cars.forEach(m => m.remove());
      cars = list.map(x => L.marker([x.lat, x.lng], { icon: carIcon(x.eta, x.label), keyboard:false, interactive:false }).addTo(map));
    },
    fit(points, pad){
      const pts = points.filter(Boolean).map(p => [p.lat, p.lng]);
      if (pts.length === 1) map.setView(pts[0], 16); else if (pts.length) map.fitBounds(pts, { padding:[pad||48, pad||48], maxZoom:16 });
    },
    // 任意のHTMLマーカー（業者画面の乗務員表示など）
    setMarkers(list){
      marks.forEach(m => m.remove());
      marks = list.map(x => L.marker([x.lat, x.lng], { icon: L.divIcon({ className:"", html: x.html, iconSize:[80,48], iconAnchor:[40,16] }), keyboard:false, interactive:false }).addTo(map));
    },
    // 車から迎車地までの線（破線。デモでは道なりではなく直線）
    setRoute(from, to){
      if (route){ route.remove(); route = null; }
      if (!from || !to) return;
      route = L.polyline([[from.lat, from.lng], [to.lat, to.lng]], { color: '#17244a', weight: 4, opacity: .7, dashArray: '2 10', lineCap: 'round', interactive: false }).addTo(map);
    },
    center(){ const m = map.getCenter(); return { lat: m.lat, lng: m.lng }; },
    on(evt, fn){ map.on(evt, fn); },
    invalidate(){ map.invalidateSize(); },
    remove(){ map.remove(); },
  };
  return api;
}
window.TMap = { mount };
})();
