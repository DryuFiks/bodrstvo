var STORE = "batumi-progress";
var COLOR = "#0B6E8A";

var saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) {}
var current = ROUTES[saved.route] ? saved.route : 0;
var nextByRoute = saved.next || {};

var map = null, mapReady = false, markers = [], meMarker = null, me = null, centerOnFix = false;

function $(id) { return document.getElementById(id); }
function route() { return ROUTES[current]; }
// Индекс следующей точки; равен числу точек, когда маршрут пройден.
function next() { return Math.min(nextByRoute[current] || 0, route().points.length); }

function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ route: current, next: nextByRoute })); } catch (e) {}
}
function lngLat(p) { return [p.at[1], p.at[0]]; }

function meters(a, b) {
  var r = Math.PI / 180;
  var h = Math.pow(Math.sin((b[0] - a[0]) * r / 2), 2) +
    Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.pow(Math.sin((b[1] - a[1]) * r / 2), 2);
  return 12742000 * Math.asin(Math.sqrt(h));
}
function direction(a, b) {
  var dy = b[0] - a[0], dx = (b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180);
  var names = ["север", "северо-восток", "восток", "юго-восток", "юг", "юго-запад", "запад", "северо-запад"];
  return names[(Math.round(Math.atan2(dx, dy) / (Math.PI / 4)) + 8) % 8];
}
function formatDistance(m) {
  return m < 1000 ? Math.round(m / 10) * 10 + " м" : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace(".", ",") + " км";
}

$("status").onclick = function () { showStatus(""); };

function showStatus(text) {
  $("status").textContent = text || "";
  $("status").hidden = !text;
}

/* ---------- панель ---------- */
function renderTabs() {
  $("tabs").innerHTML = "";
  ROUTES.forEach(function (r, i) {
    var b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", i === current);
    b.textContent = r.tab;
    b.onclick = function () { current = i; save(); render(); fitRoute(); };
    $("tabs").appendChild(b);
  });
}

function renderDistance() {
  var p = route().points[next()];
  if (!p) { $("dist").textContent = ""; return; }
  if (!me) { $("dist").textContent = "Расстояние появится, когда определится ваше место."; return; }
  var m = meters(me, p.at);
  $("dist").textContent = m < 70 ? "Вы на месте" : formatDistance(m) + " по прямой, на " + direction(me, p.at);
}

function renderPanel() {
  var pts = route().points, n = next(), p = pts[n];
  $("step").textContent = p ? "Идём дальше: " + (n + 1) + " из " + pts.length + (p.optional ? " (по желанию)" : "") : route().title;
  $("name").textContent = p ? p.name : "Маршрут пройден";
  $("note").textContent = p ? p.note : "Выберите другую вкладку или любую точку из списка.";
  $("about").textContent = route().title + ". " + route().about;
  $("btn-prev").disabled = n === 0;
  $("btn-done").disabled = !p;
  $("google").hidden = $("yandex").hidden = !p;
  if (p) {
    var ll = p.at[0] + "," + p.at[1], walk = route().mode === "walk";
    $("google").href = "https://www.google.com/maps/dir/?api=1&destination=" + ll + "&travelmode=" + (walk ? "walking" : "driving");
    $("yandex").href = "https://yandex.com/maps/?rtext=~" + ll + "&rtt=" + (walk ? "pd" : "auto");
  }
  $("list").innerHTML = "";
  pts.forEach(function (pt, i) {
    var li = document.createElement("li"), b = document.createElement("button");
    b.type = "button";
    b.className = i < n ? "done" : i === n ? "now" : "";
    b.textContent = pt.name + (pt.optional ? " (по желанию)" : "");
    b.onclick = function () { choose(i); };
    li.appendChild(b);
    $("list").appendChild(li);
  });
  renderDistance();
}

function choose(i) {
  nextByRoute[current] = i;
  save();
  render();
  var p = route().points[i];
  if (p && mapReady) map.easeTo({ center: lngLat(p), zoom: Math.max(map.getZoom(), 14) });
}

/* ---------- карта ---------- */
function line(coords) {
  return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } };
}
function renderLines() {
  if (!mapReady) return;
  var pts = route().points, p = pts[next()];
  map.getSource("route").setData(line(pts.map(lngLat)));
  map.getSource("leg").setData(line(me && p ? [[me[1], me[0]], lngLat(p)] : []));
}
function renderMarkers() {
  if (!map) return;
  markers.forEach(function (m) { m.remove(); });
  var n = next();
  markers = route().points.map(function (p, i) {
    var el = document.createElement("button");
    el.type = "button";
    el.className = "pin" + (i < n ? " done" : i === n ? " now" : "");
    el.textContent = i + 1;
    el.setAttribute("aria-label", p.name);
    el.onclick = function () { choose(i); };
    return new maplibregl.Marker({ element: el }).setLngLat(lngLat(p)).addTo(map);
  });
}
function fitRoute() {
  if (!map) return;
  map.resize();
  var b = new maplibregl.LngLatBounds();
  route().points.forEach(function (p) { b.extend(lngLat(p)); });
  map.fitBounds(b, { padding: { top: 110, bottom: 100, left: 45, right: 55 }, maxZoom: 15, duration: 600 });
}

function render() {
  renderTabs();
  renderPanel();
  renderMarkers();
  renderLines();
}

// Подписи улиц по-русски, а где их нет — латиницей вместо грузинского письма.
function localizeLabels() {
  var name = ["coalesce", ["get", "name:ru"], ["get", "name:latin"], ["get", "name_en"], ["get", "name"]];
  map.getStyle().layers.forEach(function (layer) {
    var text = layer.layout && layer.layout["text-field"];
    if (layer.type === "symbol" && text && JSON.stringify(text).indexOf("name") !== -1) {
      map.setLayoutProperty(layer.id, "text-field", name);
    }
  });
}

function initMap() {
  try {
    map = new maplibregl.Map({
      container: "map",
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [41.64, 41.65],
      zoom: 13,
      attributionControl: { compact: true }
    });
  } catch (e) {
    map = null;
    showStatus("Карта не загрузилась. Проверьте интернет и обновите страницу. Список точек ниже работает.");
    return;
  }
  map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
  map.on("load", function () {
    localizeLabels();
    var empty = line([]);
    map.addSource("route", { type: "geojson", data: empty });
    map.addSource("leg", { type: "geojson", data: empty });
    map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": COLOR, "line-width": 3, "line-opacity": 0.6, "line-dasharray": [1, 2] } });
    map.addLayer({ id: "leg", type: "line", source: "leg", paint: { "line-color": "#E4572E", "line-width": 4, "line-dasharray": [2, 1] } });
    mapReady = true;
    renderLines();
  });
}

/* ---------- где мы ---------- */
function onPosition(pos) {
  me = [pos.coords.latitude, pos.coords.longitude];
  showStatus("");
  if (map) {
    if (!meMarker) {
      var el = document.createElement("div");
      el.className = "me";
      meMarker = new maplibregl.Marker({ element: el }).setLngLat([me[1], me[0]]).addTo(map);
    } else {
      meMarker.setLngLat([me[1], me[0]]);
    }
    if (centerOnFix) map.easeTo({ center: [me[1], me[0]], zoom: 16 });
  }
  centerOnFix = false;
  renderDistance();
  renderLines();
}
function onPositionError(err) {
  centerOnFix = false;
  showStatus(err.code === 1
    ? "Доступ к геолокации запрещён. Разрешите его для этой страницы в настройках браузера и обновите её."
    : "Пока не получается определить место. Выйдите на открытое пространство.");
}
var watchId = null;
function startWatch() {
  if (!navigator.geolocation) { showStatus("Этот браузер не умеет определять место."); return; }
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = navigator.geolocation.watchPosition(onPosition, onPositionError, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}

$("btn-me").onclick = function () {
  if (me && map) { map.easeTo({ center: [me[1], me[0]], zoom: 16 }); return; }
  centerOnFix = true;
  startWatch();
};
$("btn-all").onclick = fitRoute;
$("btn-done").onclick = function () { choose(next() + 1); };
$("btn-prev").onclick = function () { choose(Math.max(next() - 1, 0)); };

initMap();
render();
fitRoute();
startWatch();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
