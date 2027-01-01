var STORE = "batumi-progress";
var COLOR = "#0F5E6E";
var ICON_DOWN = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';

var saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) {}
var current = ROUTES[saved.route] ? saved.route : 0;
var states = saved.states || {};
var listOpen = false, editing = false, waysOpen = false, opened = {};

var map = null, mapReady = false, markers = [], meMarker = null, me = null, centerOnFix = false;

function $(id) { return document.getElementById(id); }
function route() { return ROUTES[current]; }
// Для каждого маршрута храним порядок мест, посещённые и выбранное следующим.
function state() {
  var s = states[current] || (states[current] = {});
  var all = route().points.map(function (p) { return p.name; });
  var order = (s.order || []).filter(function (n) { return all.indexOf(n) !== -1; });
  s.order = order.concat(all.filter(function (n) { return order.indexOf(n) === -1; }));
  s.done = s.done || [];
  return s;
}
function points() {
  return state().order.map(function (name) {
    return route().points.filter(function (p) { return p.name === name; })[0];
  });
}
function isDone(p) { return state().done.indexOf(p.name) !== -1; }
// Следующее место: выбранное вручную, иначе первое непосещённое по порядку.
function nextPoint() {
  var left = points().filter(function (p) { return !isDone(p); });
  return left.filter(function (p) { return p.name === state().pick; })[0] || left[0];
}

function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ route: current, states: states })); } catch (e) {}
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
    b.onclick = function () { current = i; editing = false; waysOpen = false; opened = {}; save(); render(); fitRoute(); };
    $("tabs").appendChild(b);
    if (i === current) b.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}

function renderDistance() {
  var p = nextPoint();
  $("dist").hidden = !p || !me;
  if (!p || !me) return;
  var m = meters(me, p.at);
  $("dist").textContent = m < 70 ? "Вы на месте" : formatDistance(m) + " · " + direction(me, p.at);
}

function renderPanel() {
  var pts = points(), p = nextPoint();
  $("step").textContent = p ? "Идём дальше · " + (pts.indexOf(p) + 1) + " из " + pts.length + (p.optional ? " · по желанию" : "") : route().title;
  $("progress").innerHTML = "";
  pts.forEach(function (q) {
    var seg = document.createElement("span");
    seg.className = isDone(q) ? "done" : q === p ? "now" : "";
    $("progress").appendChild(seg);
  });
  $("name").textContent = p ? p.name : "Маршрут пройден";
  $("note").textContent = p ? p.note : "Выберите другую вкладку или любое место из списка.";
  $("more").hidden = !p;
  $("info").hidden = !p || !opened.card;
  $("info").textContent = p ? p.info : "";
  $("more").setAttribute("aria-expanded", !!opened.card);
  $("about").textContent = route().about;
  $("list-title").textContent = route().title;
  $("btn-prev").disabled = state().done.length === 0;
  $("btn-done").disabled = !p;
  $("btn-way").hidden = !p;
  $("btn-way").setAttribute("aria-expanded", waysOpen);
  $("ways").hidden = !p || !waysOpen;
  if (p) {
    var ll = p.at[0] + "," + p.at[1], walk = route().mode === "walk";
    $("google").href = "https://www.google.com/maps/dir/?api=1&destination=" + ll + "&travelmode=" + (walk ? "walking" : "driving");
    $("yandex").href = "https://yandex.com/maps/?rtext=~" + ll + "&rtt=" + (walk ? "pd" : "auto");
  }
  renderList();
  renderDistance();
}

function button(cls, text, label, onclick) {
  var b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.textContent = text;
  if (label) b.setAttribute("aria-label", label);
  b.onclick = onclick;
  return b;
}

function renderList() {
  document.body.classList.toggle("list-open", listOpen);
  $("card").hidden = listOpen;
  $("listbox").hidden = !listOpen;
  $("btn-sort").textContent = editing ? "✓ Готово" : "⇅ Порядок";
  $("btn-reset").hidden = !editing;
  $("list").innerHTML = "";
  var pts = points(), next = nextPoint();
  pts.forEach(function (p, i) {
    var li = document.createElement("li"), row = document.createElement("div");
    li.className = isDone(p) ? "done" : p === next ? "now" : "";
    row.className = "row";
    var num = document.createElement("span");
    num.className = "num";
    num.textContent = isDone(p) ? "✓" : i + 1;
    var title = button("title", p.name + (p.optional ? " (по желанию)" : ""), "", function () { setList(false); choose(p.name); });
    row.appendChild(num);
    row.appendChild(title);
    if (editing) {
      var up = button("icon", "▲", "Поднять: " + p.name, function () { move(i, -1); });
      var down = button("icon", "▼", "Опустить: " + p.name, function () { move(i, 1); });
      up.disabled = i === 0;
      down.disabled = i === pts.length - 1;
      row.appendChild(up);
      row.appendChild(down);
      li.appendChild(row);
    } else {
      var arrow = button("icon arrow", "", "Описание: " + p.name, function () { opened[p.name] = !opened[p.name]; renderList(); });
      arrow.innerHTML = ICON_DOWN;
      arrow.setAttribute("aria-expanded", !!opened[p.name]);
      row.appendChild(arrow);
      li.appendChild(row);
      if (opened[p.name]) {
        var text = document.createElement("p");
        text.className = "info";
        text.textContent = p.info;
        li.appendChild(text);
      }
    }
    $("list").appendChild(li);
  });
}
function setList(open) {
  listOpen = open;
  if (!open) editing = false;
  renderList();
  $("panel").scrollTop = 0;
}

function show(p) {
  if (p && mapReady) map.easeTo({ center: lngLat(p), zoom: Math.max(map.getZoom(), 14) });
}
// Выбрать место следующим; если оно уже было посещено, снова делаем его непосещённым.
function choose(name) {
  var s = state();
  s.done = s.done.filter(function (n) { return n !== name; });
  s.pick = name;
  opened.card = false;
  waysOpen = false;
  save();
  render();
  show(nextPoint());
}
function arrived() {
  var p = nextPoint();
  if (!p) return;
  state().done.push(p.name);
  var after = points().slice(points().indexOf(p) + 1).filter(function (q) { return !isDone(q); })[0];
  state().pick = after ? after.name : null;
  opened.card = false;
  waysOpen = false;
  save();
  render();
  show(nextPoint());
}
function back() {
  var name = state().done.pop();
  if (name) choose(name);
}
function move(i, delta) {
  var order = state().order, name = order[i];
  order[i] = order[i + delta];
  order[i + delta] = name;
  state().pick = null;
  save();
  render();
}

/* ---------- карта ---------- */
function line(coords) {
  return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } };
}
function renderLines() {
  if (!mapReady) return;
  var pts = points(), p = nextPoint();
  map.getSource("route").setData(line(pts.map(lngLat)));
  map.getSource("leg").setData(line(me && p ? [[me[1], me[0]], lngLat(p)] : []));
}
function renderMarkers() {
  if (!map) return;
  markers.forEach(function (m) { m.remove(); });
  var next = nextPoint();
  markers = points().map(function (p, i) {
    var el = document.createElement("button");
    el.type = "button";
    el.className = "pin" + (isDone(p) ? " done" : p === next ? " now" : "");
    el.textContent = i + 1;
    el.setAttribute("aria-label", p.name);
    el.onclick = function () { choose(p.name); };
    return new maplibregl.Marker({ element: el }).setLngLat(lngLat(p)).addTo(map);
  });
}
function fitRoute() {
  if (!map) return;
  map.resize();
  var b = new maplibregl.LngLatBounds();
  route().points.forEach(function (p) { b.extend(lngLat(p)); });
  map.fitBounds(b, { padding: { top: 90, bottom: 45, left: 35, right: 80 }, maxZoom: 15, duration: 600 });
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
      attributionControl: false
    });
  } catch (e) {
    map = null;
    showStatus("Карта не загрузилась. Проверьте интернет и обновите страницу. Список точек ниже работает.");
    return;
  }
  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
  map.once("style.load", function () {
    localizeLabels();
    var empty = line([]);
    map.addSource("route", { type: "geojson", data: empty });
    map.addSource("leg", { type: "geojson", data: empty });
    map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": COLOR, "line-width": 3, "line-opacity": 0.6, "line-dasharray": [1, 2] } });
    map.addLayer({ id: "leg", type: "line", source: "leg", paint: { "line-color": "#E4572E", "line-width": 4, "line-dasharray": [2, 1] } });
    mapReady = true;
    // Подпись об источниках карты сворачиваем в значок «i», чтобы не закрывала карту.
    var credit = document.querySelector(".maplibregl-ctrl-attrib");
    setTimeout(function () { credit.classList.remove("maplibregl-compact-show"); credit.removeAttribute("open"); }, 4000);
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
$("btn-done").onclick = arrived;
$("btn-prev").onclick = back;
$("more").onclick = function () { opened.card = !opened.card; renderPanel(); };
$("btn-way").onclick = function () { waysOpen = !waysOpen; renderPanel(); };
$("btn-list").onclick = function () { setList(true); };
$("btn-close").onclick = function () { setList(false); };
$("handle").onclick = function () { setList(!listOpen); };
$("btn-order").onclick = function () { editing = true; setList(true); };
$("btn-sort").onclick = function () { editing = !editing; renderList(); };
$("btn-reset").onclick = function () {
  state().order = [];
  state().pick = null;
  save();
  render();
};

// Установка на главный экран: на Android кнопкой, на iPhone — подсказкой.
var installPrompt = null;
var standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
window.addEventListener("beforeinstallprompt", function (e) {
  e.preventDefault();
  installPrompt = e;
  $("install").hidden = false;
});
$("install").onclick = function () {
  if (installPrompt) installPrompt.prompt();
  installPrompt = null;
  $("install").hidden = true;
};
if (!standalone && /iphone|ipad|ipod/i.test(navigator.userAgent)) $("ios-hint").hidden = false;

initMap();
render();
fitRoute();
startWatch();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
