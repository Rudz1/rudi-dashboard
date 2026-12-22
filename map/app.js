/* Rudi Map — client-only. Research stays encrypted until this page decrypts it in the browser. */
(function () {
  "use strict";

  const PIN_STORE = "rudi_research_map_pins_v1";
  const GEO_STORE = "rudi_research_map_geocode_v1";
  const SESSION_KEY = "rudi_research_map_unlock_v1";
  const NOMINATIM = "https://nominatim.openstreetmap.org/search";
  const STYLES = [
    { id: "liberty", label: "Liberty", url: "https://tiles.openfreemap.org/styles/liberty" },
    { id: "positron", label: "Positron", url: "https://tiles.openfreemap.org/styles/positron" },
    { id: "dark", label: "Dark", url: "https://tiles.openfreemap.org/styles/dark" },
  ];
  const SUBJECTS = [
    { id: "lizzie", label: "Lizzie", file: "../research/data.enc.json", color: "#ff8fa3", optional: false },
    { id: "heather", label: "Heather", file: "../research/data-heather.enc.json", color: "#6cc7ff", optional: true },
    { id: "jodie", label: "Jodie", file: "../research/data-jodie.enc.json", color: "#f5c451", optional: true },
    { id: "jodie-tinder", label: "Jodie Tinder", file: "../research/data-jodie-tinder.enc.json", color: "#f08cf0", optional: true },
    { id: "karen", label: "Karen", file: "../research/data-karen.enc.json", color: "#7be0b0", optional: true },
    { id: "krish", label: "Krish", file: "../research/data-krish.enc.json", color: "#ffa94d", optional: true, probeOnUnlock: true },
  ];
  const PLACE_TYPES = {
    place: true, location: true, address: true, home: true, work: true, venue: true, city: true,
    "place/address": true,
  };
  const LOC_KEY = /^(address|location|home|town|city|postcode|workplace|lat|lng|lon|latitude|longitude|coords|coordinates)$/i;
  const GLOBE = { center: [10, 24], zoom: 2.15, pitch: 0, bearing: 0 };
  const HOUSE = { zoom: 18.5, pitch: 48, bearing: -18 };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
  const reduced = () => {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (e) { return false; }
  };

  let map = null;
  let styleIndex = 0;
  let blobs = {};
  let graphs = {};
  let unlocked = {};
  let locations = [];
  let markers = [];
  let filterPerson = "all";
  let searchTerm = "";
  let selectedId = null;
  let mode = null;
  let pendingPlaceId = null;
  let pendingAdd = null;
  let locateBusy = false;
  let lastNominatim = 0;
  let toastTimer = null;
  let styleReady = false;

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("on"), 2800);
  }

  function loadStore() {
    try { return JSON.parse(localStorage.getItem(PIN_STORE) || "null") || { pins: {}, custom: [] }; }
    catch (e) { return { pins: {}, custom: [] }; }
  }
  function saveStore(store) {
    try { localStorage.setItem(PIN_STORE, JSON.stringify(store)); }
    catch (e) { toast("Could not save pins on this device."); }
  }
  function loadGeoCache() {
    try { return JSON.parse(localStorage.getItem(GEO_STORE) || "null") || {}; }
    catch (e) { return {}; }
  }
  function saveGeoCache(cache) {
    try { localStorage.setItem(GEO_STORE, JSON.stringify(cache)); }
    catch (e) {}
  }

  function rememberSession(passphrases) {
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ passphrases: passphrases })); }
    catch (e) {}
  }
  function readSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed.passphrases) ? parsed.passphrases.filter(Boolean) : [];
    } catch (e) { return []; }
  }
  function clearSession() {
    try { sessionStorage.removeItem(SESSION_KEY); }
    catch (e) {}
  }

  function displayName(e) {
    if (!e) return "";
    return e.display || e.value || e.id || "";
  }
  function typeKey(t) {
    return String(t || "").trim().toLowerCase();
  }
  function isPlaceType(t) {
    return !!PLACE_TYPES[typeKey(t)];
  }
  function subjectById(id) {
    return SUBJECTS.find((s) => s.id === id) || SUBJECTS[0];
  }
  function num(v) {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : parseFloat(String(v).trim());
    return Number.isFinite(n) ? n : null;
  }
  function validCoord(lat, lng) {
    return lat != null && lng != null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  }
  function coordsFrom(obj) {
    if (!obj || typeof obj !== "object") return null;
    let lat = num(obj.lat != null ? obj.lat : obj.latitude);
    let lng = num(obj.lng != null ? obj.lng : (obj.lon != null ? obj.lon : obj.longitude));
    if (validCoord(lat, lng)) return { lat: lat, lng: lng };
    const raw = obj.coords != null ? obj.coords : obj.coordinates;
    if (Array.isArray(raw) && raw.length >= 2) {
      const a = num(raw[0]);
      const b = num(raw[1]);
      if (validCoord(a, b)) return { lat: a, lng: b };
      if (validCoord(b, a)) return { lat: b, lng: a };
    }
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      lat = num(raw.lat != null ? raw.lat : raw.latitude);
      lng = num(raw.lng != null ? raw.lng : (raw.lon != null ? raw.lon : raw.longitude));
      if (validCoord(lat, lng)) return { lat: lat, lng: lng };
    }
    if (typeof raw === "string") {
      const m = raw.match(/(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/);
      if (m) {
        lat = num(m[1]); lng = num(m[2]);
        if (validCoord(lat, lng)) return { lat: lat, lng: lng };
      }
    }
    return null;
  }
  function textOf(v) {
    if (v == null) return "";
    if (typeof v === "string" || typeof v === "number") return String(v).trim();
    return "";
  }
  function locQuery(parts) {
    const seen = {};
    const out = [];
    parts.forEach((p) => {
      const t = textOf(p);
      if (!t) return;
      const k = t.toLowerCase();
      if (seen[k]) return;
      seen[k] = true;
      out.push(t);
    });
    return out.join(", ");
  }
  function entityMap(graph) {
    const mapById = {};
    ((graph && graph.entities) || []).forEach((e) => { if (e && e.id) mapById[e.id] = e; });
    return mapById;
  }
  function linksFor(graph, id) {
    return ((graph && graph.links) || []).filter((l) => l && (l.from === id || l.to === id));
  }
  function neighbours(graph, id, byId) {
    return linksFor(graph, id).map((l) => {
      const otherId = l.from === id ? l.to : l.from;
      return { link: l, entity: byId[otherId] || null };
    }).filter((x) => x.entity);
  }

  function extractFromGraph(subject, graph) {
    const byId = entityMap(graph);
    const found = [];
    const seen = {};

    function pushLoc(item) {
      if (!item || !item.id || seen[item.id]) return;
      seen[item.id] = true;
      found.push(item);
    }

    ((graph && graph.entities) || []).forEach((e) => {
      if (!e) return;
      const props = e.properties || {};
      const linked = neighbours(graph, e.id, byId);
      const people = linked.filter((x) => typeKey(x.entity.type) === "person").map((x) => ({
        id: x.entity.id,
        name: displayName(x.entity),
        role: x.link.label || "",
      }));
      const facts = linked.filter((x) => /^(fact|note|conversation|topic)$/i.test(x.entity.type)).map((x) => ({
        title: displayName(x.entity),
        notes: x.entity.notes || "",
        label: x.link.label || "",
      }));
      const contextPeople = people.slice();
      if (typeKey(e.type) === "person") {
        contextPeople.unshift({ id: e.id, name: displayName(e), role: props.relationship || props.role || "" });
      }

      if (isPlaceType(e.type)) {
        const title = displayName(e) || textOf(props.address) || textOf(props.location) || "Place";
        const query = locQuery([
          props.address, props.location, title, props.town, props.city, props.postcode, props.workplace,
        ]);
        pushLoc({
          id: subject.id + ":" + e.id,
          subjectId: subject.id,
          subjectLabel: subject.label,
          color: subject.color,
          entityId: e.id,
          title: title,
          category: e.type || "Place",
          query: query,
          address: textOf(props.address) || textOf(props.location) || title,
          town: textOf(props.town) || textOf(props.city),
          postcode: textOf(props.postcode),
          role: textOf(props.role) || textOf(props.category) || (linked[0] && linked[0].link.label) || "",
          notes: e.notes || textOf(props.notes) || textOf(props.description) || "",
          sources: e.sources || "",
          people: contextPeople,
          facts: facts,
          coords: coordsFrom(props) || coordsFrom(e),
          custom: false,
        });
      }

      if (typeKey(e.type) === "person" || typeKey(e.type) === "fact") {
        Object.keys(props).forEach((key) => {
          if (!LOC_KEY.test(key)) return;
          if (/^(lat|lng|lon|latitude|longitude|coords|coordinates)$/i.test(key)) return;
          const value = textOf(props[key]);
          if (!value) return;
          const query = locQuery([
            value,
            key.toLowerCase() === "address" || key.toLowerCase() === "location" ? "" : props.address,
            props.town, props.city, props.postcode,
          ]);
          pushLoc({
            id: subject.id + ":" + e.id + ":" + key,
            subjectId: subject.id,
            subjectLabel: subject.label,
            color: subject.color,
            entityId: e.id,
            title: value,
            category: key.replace(/_/g, " "),
            query: query || value,
            address: textOf(props.address) || value,
            town: textOf(props.town) || textOf(props.city),
            postcode: textOf(props.postcode),
            role: textOf(props.role) || textOf(props.relationship) || key,
            notes: e.notes || "",
            sources: e.sources || "",
            people: contextPeople.length ? contextPeople : [{ id: e.id, name: displayName(e), role: key }],
            facts: facts,
            coords: coordsFrom(props),
            custom: false,
          });
        });
        const onlyCoords = coordsFrom(props);
        if (onlyCoords && !Object.keys(props).some((k) => LOC_KEY.test(k) && !/^(lat|lng|lon|latitude|longitude|coords|coordinates)$/i.test(k) && textOf(props[k]))) {
          pushLoc({
            id: subject.id + ":" + e.id + ":coords",
            subjectId: subject.id,
            subjectLabel: subject.label,
            color: subject.color,
            entityId: e.id,
            title: displayName(e) || "Pinned place",
            category: e.type || "Place",
            query: displayName(e),
            address: "",
            town: "",
            postcode: "",
            role: "",
            notes: e.notes || "",
            sources: e.sources || "",
            people: contextPeople,
            facts: facts,
            coords: onlyCoords,
            custom: false,
          });
        }
      }
    });
    return found;
  }

  function applySavedPins(list) {
    const store = loadStore();
    const pins = store.pins || {};
    list.forEach((loc) => {
      const saved = pins[loc.id];
      if (saved && validCoord(num(saved.lat), num(saved.lng))) {
        loc.coords = { lat: num(saved.lat), lng: num(saved.lng) };
        loc.saved = true;
      }
    });
    (store.custom || []).forEach((c) => {
      if (!c || !c.id || !validCoord(num(c.lat), num(c.lng))) return;
      const sub = subjectById(c.subjectId || "lizzie");
      list.push({
        id: c.id,
        subjectId: c.subjectId || "",
        subjectLabel: c.subjectId ? sub.label : "Private pin",
        color: c.subjectId ? sub.color : "#5ce1c5",
        entityId: "",
        title: c.title || "Private pin",
        category: "Custom pin",
        query: c.title || "",
        address: c.title || "",
        town: "",
        postcode: "",
        role: "",
        notes: c.note || "",
        sources: "",
        people: c.subjectId ? [{ id: c.subjectId, name: sub.label, role: "custom pin" }] : [],
        facts: [],
        coords: { lat: num(c.lat), lng: num(c.lng) },
        custom: true,
      });
    });
    return list;
  }

  function rebuildLocations() {
    const list = [];
    SUBJECTS.forEach((s) => {
      if (graphs[s.id]) extractFromGraph(s, graphs[s.id]).forEach((loc) => list.push(loc));
    });
    locations = applySavedPins(list);
  }

  function visibleLocations() {
    const q = searchTerm.trim().toLowerCase();
    return locations.filter((loc) => {
      if (filterPerson !== "all" && loc.subjectId !== filterPerson) return false;
      if (!q) return true;
      const blob = [
        loc.title, loc.address, loc.town, loc.postcode, loc.notes, loc.category, loc.role,
        loc.subjectLabel, (loc.people || []).map((p) => p.name + " " + p.role).join(" "),
        (loc.facts || []).map((f) => f.title + " " + f.notes).join(" "),
      ].join(" ").toLowerCase();
      return blob.indexOf(q) !== -1;
    });
  }

  function clearMarkers() {
    markers.forEach((m) => m.remove());
    markers = [];
  }

  function clusterItems(items, zoom) {
    if (zoom >= 11.2) return items.map((loc) => ({ type: "pin", loc: loc, lat: loc.coords.lat, lng: loc.coords.lng }));
    const cell = zoom < 3 ? 16 : zoom < 5 ? 8 : zoom < 7.5 ? 3.2 : zoom < 9.5 ? 1.1 : 0.28;
    const buckets = {};
    items.forEach((loc) => {
      const key = Math.round(loc.coords.lat / cell) + ":" + Math.round(loc.coords.lng / cell);
      if (!buckets[key]) buckets[key] = [];
      buckets[key].push(loc);
    });
    return Object.keys(buckets).map((key) => {
      const group = buckets[key];
      if (group.length === 1) {
        return { type: "pin", loc: group[0], lat: group[0].coords.lat, lng: group[0].coords.lng };
      }
      const lat = group.reduce((s, x) => s + x.coords.lat, 0) / group.length;
      const lng = group.reduce((s, x) => s + x.coords.lng, 0) / group.length;
      return { type: "cluster", group: group, lat: lat, lng: lng };
    });
  }

  function renderMarkers() {
    if (!map) return;
    clearMarkers();
    const pinned = visibleLocations().filter((loc) => loc.coords);
    const zoom = map.getZoom();
    clusterItems(pinned, zoom).forEach((item) => {
      const el = document.createElement("button");
      el.type = "button";
      if (item.type === "cluster") {
        el.className = "cluster";
        el.textContent = String(item.group.length);
        el.setAttribute("aria-label", item.group.length + " places");
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          flyToPoint(item.lng, item.lat, Math.min(12, map.getZoom() + 2.4), 20);
        });
      } else {
        el.className = "pin" + (item.loc.custom ? " custom" : "");
        el.style.setProperty("--c", item.loc.color);
        el.title = item.loc.title;
        el.setAttribute("aria-label", item.loc.title);
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          openLocation(item.loc.id, true);
        });
      }
      const marker = new maplibregl.Marker({ element: el, anchor: item.type === "cluster" ? "center" : "bottom" })
        .setLngLat([item.lng, item.lat])
        .addTo(map);
      markers.push(marker);
    });
  }

  function flyToPoint(lng, lat, zoom, pitch) {
    if (!map) return;
    map.flyTo({
      center: [lng, lat],
      zoom: zoom,
      pitch: pitch == null ? map.getPitch() : pitch,
      bearing: zoom >= 16 ? HOUSE.bearing : 0,
      duration: reduced() ? 0 : 1600,
      essential: true,
      curve: 1.45,
    });
  }

  function flyHouse(loc) {
    if (!loc || !loc.coords) return;
    flyToPoint(loc.coords.lng, loc.coords.lat, HOUSE.zoom, HOUSE.pitch);
  }

  function resetGlobe() {
    if (!map) return;
    map.flyTo({
      center: GLOBE.center,
      zoom: GLOBE.zoom,
      pitch: GLOBE.pitch,
      bearing: GLOBE.bearing,
      duration: reduced() ? 0 : 1800,
      essential: true,
    });
  }

  function applyGlobe() {
    if (!map) return;
    try { map.setProjection({ type: "globe" }); }
    catch (e) {}
  }

  function setStyle(index) {
    styleIndex = (index + STYLES.length) % STYLES.length;
    const style = STYLES[styleIndex];
    $("btn-style").textContent = style.label;
    if (!map) return;
    styleReady = false;
    map.setStyle(style.url);
  }

  function remainingSubjects() {
    return SUBJECTS.filter((s) => blobs[s.id] && !unlocked[s.id]);
  }

  function renderChips() {
    const el = $("chips");
    const unlockedList = SUBJECTS.filter((s) => unlocked[s.id]);
    const chips = ['<button type="button" class="chip' + (filterPerson === "all" ? " on" : "") + '" data-person="all">All</button>']
      .concat(unlockedList.map((s) =>
        '<button type="button" class="chip' + (filterPerson === s.id ? " on" : "") + '" data-person="' + esc(s.id) + '" style="color:' + esc(s.color) + '"><i></i>' + esc(s.label) + "</button>"
      ));
    el.innerHTML = chips.join("");
  }

  function renderUnpinned() {
    const items = visibleLocations().filter((loc) => !loc.coords);
    const count = $("unpinned-count");
    count.textContent = String(items.length);
    count.hidden = items.length === 0;
    const list = $("unpinned-list");
    if (!items.length) {
      list.innerHTML = '<li class="note" style="padding:.4rem 0">Every visible place is pinned.</li>';
      return;
    }
    list.innerHTML = items.map((loc) => (
      '<li class="unpinned-item" data-id="' + esc(loc.id) + '">' +
        "<strong>" + esc(loc.title) + "</strong>" +
        "<small>" + esc(loc.subjectLabel) + " · " + esc(loc.category) + (loc.query ? " · " + esc(loc.query) : "") + "</small>" +
        '<div class="row">' +
          '<button type="button" class="iconish gold" data-locate="' + esc(loc.id) + '">Locate</button>' +
          '<button type="button" class="iconish" data-place="' + esc(loc.id) + '">Place on map</button>' +
        "</div>" +
      "</li>"
    )).join("");
  }

  function refreshUi() {
    renderChips();
    renderUnpinned();
    renderMarkers();
    const more = remainingSubjects();
    $("btn-unlock-more").hidden = more.length === 0;
    if (selectedId) {
      const loc = locations.find((x) => x.id === selectedId);
      if (loc) fillCard(loc);
      else closeCard();
    }
  }

  function fillCard(loc) {
    const people = (loc.people || []).map((p) => {
      const sub = loc.subjectId;
      return '<span class="person-pill" style="color:' + esc(loc.color) + '">' + esc(p.name) +
        (p.role ? " · " + esc(p.role) : "") +
        ' · <a class="research-link" href="../research/#' + esc(sub) + '">Open in Research</a></span>';
    }).join(" ");
    const facts = (loc.facts || []).map((f) =>
      "<p class=\"notes\"><strong>" + esc(f.title) + "</strong>" + (f.label ? " · " + esc(f.label) : "") +
      (f.notes ? "<br>" + esc(f.notes) : "") + "</p>"
    ).join("");
    const rows = [
      ["Address", loc.address],
      ["Town", loc.town],
      ["Postcode", loc.postcode],
      ["Role", loc.role],
      ["Tab", loc.subjectLabel],
      ["Sources", loc.sources],
    ].filter((r) => r[1]).map((r) =>
      '<div class="kv"><div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + "</div></div>"
    ).join("");
    $("card-body").innerHTML =
      '<div class="kicker-row"><span class="type-pill">' + esc(loc.category) + "</span>" +
      '<span class="type-pill" style="color:' + esc(loc.color) + '">' + esc(loc.subjectLabel) + "</span></div>" +
      '<h2 class="title" id="card-title">' + esc(loc.title) + "</h2>" +
      '<div class="meta">' + (loc.coords ? "Pinned on this device or from Research" : "Not pinned yet") + "</div>" +
      (people ? '<div class="sec">Linked people</div><div class="kicker-row">' + people + "</div>" : "") +
      rows +
      (loc.notes ? '<div class="sec">Notes</div><p class="notes">' + esc(loc.notes) + "</p>" : "") +
      (facts ? '<div class="sec">Linked facts</div>' + facts : "") +
      '<div class="actions">' +
        (loc.coords ? '<button type="button" class="iconish gold" data-zoom="' + esc(loc.id) + '">Zoom to house</button>' : "") +
        '<button type="button" class="iconish" data-move="' + esc(loc.id) + '">Move pin</button>' +
        (loc.custom ? '<button type="button" class="iconish" data-delete="' + esc(loc.id) + '">Delete custom pin</button>' : "") +
      "</div>";
  }

  function openLocation(id, fly) {
    const loc = locations.find((x) => x.id === id);
    if (!loc) return;
    selectedId = id;
    fillCard(loc);
    $("info-card").hidden = false;
    $("unpinned").hidden = true;
    if (fly && loc.coords) flyHouse(loc);
  }
  function closeCard() {
    selectedId = null;
    $("info-card").hidden = true;
  }

  function setMode(next, message) {
    mode = next;
    $("btn-add").setAttribute("aria-pressed", next === "add" ? "true" : "false");
    const banner = $("mode-banner");
    if (!next) {
      banner.hidden = true;
      banner.textContent = "";
      return;
    }
    banner.hidden = false;
    banner.textContent = message || "";
  }

  function savePinCoord(id, lat, lng) {
    const store = loadStore();
    store.pins = store.pins || {};
    const loc = locations.find((x) => x.id === id);
    if (loc && loc.custom) {
      store.custom = (store.custom || []).map((c) => c.id === id ? Object.assign({}, c, { lat: lat, lng: lng }) : c);
    } else {
      store.pins[id] = { lat: lat, lng: lng };
    }
    saveStore(store);
    rebuildLocations();
    refreshUi();
  }

  async function waitNominatim() {
    const wait = Math.max(0, 1000 - (Date.now() - lastNominatim));
    if (wait) await new Promise((r) => setTimeout(r, wait));
    lastNominatim = Date.now();
  }

  async function geocode(query) {
    const q = String(query || "").trim();
    if (!q) return null;
    const cache = loadGeoCache();
    if (cache[q]) return cache[q];
    await waitNominatim();
    const url = NOMINATIM + "?format=jsonv2&limit=1&q=" + encodeURIComponent(q);
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("OpenStreetMap lookup failed.");
    const data = await res.json();
    const hit = data && data[0];
    if (!hit) {
      cache[q] = null;
      saveGeoCache(cache);
      return null;
    }
    const coords = { lat: parseFloat(hit.lat), lng: parseFloat(hit.lon), label: hit.display_name || q };
    cache[q] = coords;
    saveGeoCache(cache);
    return coords;
  }

  async function locateOne(id) {
    const loc = locations.find((x) => x.id === id);
    if (!loc) return;
    toast("Looking up on OpenStreetMap…");
    try {
      const hit = await geocode(loc.query || loc.title);
      if (!hit) { toast("No OpenStreetMap match for that place."); return; }
      savePinCoord(id, hit.lat, hit.lng);
      openLocation(id, true);
      toast("Pinned from OpenStreetMap.");
    } catch (e) {
      toast((e && e.message) || "Lookup failed.");
    }
  }

  async function locateAll() {
    if (locateBusy) return;
    const items = visibleLocations().filter((loc) => !loc.coords);
    if (!items.length) { toast("Nothing left to locate."); return; }
    locateBusy = true;
    $("btn-locate-all").disabled = true;
    let ok = 0;
    for (let i = 0; i < items.length; i++) {
      try {
        const hit = await geocode(items[i].query || items[i].title);
        if (hit) { savePinCoord(items[i].id, hit.lat, hit.lng); ok += 1; }
      } catch (e) {}
    }
    locateBusy = false;
    $("btn-locate-all").disabled = false;
    toast(ok ? ("Located " + ok + " place" + (ok === 1 ? "" : "s") + " via OpenStreetMap.") : "No OpenStreetMap matches.");
  }

  async function fetchBlob(subject) {
    try {
      const res = await fetch(subject.file + "?t=" + Date.now(), { cache: "no-store" });
      if (res.status === 404) return { missing: true };
      if (!res.ok) return { error: true };
      const blob = await res.json();
      return { blob: blob };
    } catch (e) {
      return { error: true };
    }
  }

  async function discover(includeLater) {
    const next = Object.assign({}, blobs);
    for (let i = 0; i < SUBJECTS.length; i++) {
      const s = SUBJECTS[i];
      if (s.probeOnUnlock && !includeLater) continue;
      if (next[s.id]) continue;
      const result = await fetchBlob(s);
      if (result.blob) next[s.id] = result.blob;
    }
    blobs = next;
  }
  function gatePadding() {
    if (window.innerWidth > 820) return { left: 420, right: 24, top: 24, bottom: 24 };
    return { left: 12, right: 12, top: 12, bottom: Math.round(window.innerHeight * 0.46) };
  }
  function applyGateView() {
    if (!map) return;
    map.setPadding(gatePadding());
    map.jumpTo({ center: GLOBE.center, zoom: window.innerWidth > 820 ? GLOBE.zoom : 1.85, pitch: 0, bearing: 0 });
  }
  function clearGatePadding() {
    if (!map) return;
    map.setPadding({ left: 0, right: 0, top: 0, bottom: 0 });
  }

  async function unlockWith(passphrase, onlyRemaining) {
    const pw = String(passphrase || "").trim();
    if (!pw) return { opened: 0, failed: 0 };
    let opened = 0;
    let failed = 0;
    for (let i = 0; i < SUBJECTS.length; i++) {
      const s = SUBJECTS[i];
      if (!blobs[s.id]) continue;
      if (unlocked[s.id]) continue;
      if (onlyRemaining && unlocked[s.id]) continue;
      try {
        const graph = await PeopleCrypto.decrypt(blobs[s.id], pw);
        if (!graph || typeof graph !== "object" || Array.isArray(graph)) throw new Error("bad");
        graphs[s.id] = graph;
        unlocked[s.id] = true;
        opened += 1;
      } catch (e) {
        failed += 1;
      }
    }
    return { opened: opened, failed: failed };
  }

  function showApp() {
    $("gate").style.display = "none";
    $("app").hidden = false;
    rebuildLocations();
    refreshUi();
    clearGatePadding();
    if (map) map.resize();
  }

  function lockAll(msg) {
    graphs = {};
    unlocked = {};
    locations = [];
    selectedId = null;
    filterPerson = "all";
    searchTerm = "";
    $("search").value = "";
    clearMarkers();
    closeCard();
    $("unpinned").hidden = true;
    $("unlock-more").hidden = true;
    $("add-modal").hidden = true;
    setMode(null);
    clearSession();
    $("app").hidden = true;
    $("gate").style.display = "flex";
    applyGateView();
    $("pw").value = "";
    $("err").textContent = msg || "";
    $("pw").focus();
  }

  function initMap() {
    if (!window.maplibregl) {
      $("err").textContent = "Map library failed to load.";
      return;
    }
    map = new maplibregl.Map({
      container: "map",
      style: STYLES[0].url,
      center: GLOBE.center,
      zoom: GLOBE.zoom,
      pitch: 0,
      attributionControl: true,
      projection: { type: "globe" },
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
    map.on("style.load", () => {
      applyGlobe();
      styleReady = true;
      if ($("gate").style.display !== "none") applyGateView();
      renderMarkers();
    });
    map.on("load", () => {
      applyGlobe();
      applyGateView();
      map.resize();
    });
    map.on("zoomend", renderMarkers);
    map.on("moveend", renderMarkers);
    map.on("click", (ev) => {
      if (mode === "place" && pendingPlaceId) {
        savePinCoord(pendingPlaceId, ev.lngLat.lat, ev.lngLat.lng);
        const id = pendingPlaceId;
        pendingPlaceId = null;
        setMode(null);
        openLocation(id, true);
        toast("Pin placed.");
        return;
      }
      if (mode === "move" && pendingPlaceId) {
        savePinCoord(pendingPlaceId, ev.lngLat.lat, ev.lngLat.lng);
        const id = pendingPlaceId;
        pendingPlaceId = null;
        setMode(null);
        openLocation(id, true);
        toast("Pin moved.");
        return;
      }
      if (mode === "add") {
        pendingAdd = { lat: ev.lngLat.lat, lng: ev.lngLat.lng };
        fillAddPeople();
        $("add-modal").hidden = false;
        $("add-title-input").focus();
      }
    });
    window.addEventListener("resize", () => {
      if (!map) return;
      map.resize();
      if ($("gate").style.display !== "none") applyGateView();
    }, { passive: true });
  }

  function fillAddPeople() {
    const sel = $("add-person");
    const opts = ['<option value="">No person</option>'].concat(
      SUBJECTS.filter((s) => unlocked[s.id]).map((s) => '<option value="' + esc(s.id) + '">' + esc(s.label) + "</option>")
    );
    sel.innerHTML = opts.join("");
  }

  async function bootUnlock() {
    await discover();
    const session = readSession();
    if (session.length) {
      let opened = 0;
      for (let i = 0; i < session.length; i++) {
        const result = await unlockWith(session[i], true);
        opened += result.opened;
      }
      if (opened) {
        rememberSession(session);
        showApp();
        return;
      }
      clearSession();
    }
    $("pw").focus();
  }

  $("unlock-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = $("unlock-btn");
    const pw = ($("pw").value || "").trim();
    if (!pw || btn.disabled) return;
    btn.disabled = true;
    $("err").textContent = "Checking…";
    try {
      await discover(true);
      const result = await unlockWith(pw, false);
      if (!result.opened) {
        $("err").textContent = "Could not decrypt any Research tab. Check the passphrase.";
        btn.disabled = false;
        return;
      }
      rememberSession([pw]);
      $("pw").value = "";
      $("err").textContent = "";
      showApp();
      if (remainingSubjects().length) toast("Some tabs need a different passphrase.");
    } catch (e) {
      $("err").textContent = (e && e.message) || "Could not unlock.";
    }
    btn.disabled = false;
  });

  $("unlock-more-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = $("unlock-more-btn");
    const pw = ($("pw-more").value || "").trim();
    if (!pw || btn.disabled) return;
    btn.disabled = true;
    $("err-more").textContent = "Checking…";
    const result = await unlockWith(pw, true);
    if (!result.opened) {
      $("err-more").textContent = "That passphrase did not unlock any remaining tab.";
      btn.disabled = false;
      return;
    }
    const session = readSession();
    if (session.indexOf(pw) === -1) session.push(pw);
    rememberSession(session);
    $("pw-more").value = "";
    $("err-more").textContent = "";
    $("unlock-more").hidden = true;
    rebuildLocations();
    refreshUi();
    toast("Unlocked " + result.opened + " more tab" + (result.opened === 1 ? "" : "s") + ".");
    btn.disabled = false;
  });

  $("btn-unlock-more").addEventListener("click", () => {
    $("unlock-more").hidden = false;
    $("pw-more").focus();
  });
  $("unlock-more-close").addEventListener("click", () => { $("unlock-more").hidden = true; });
  $("btn-lock").addEventListener("click", () => lockAll("Locked."));
  $("btn-globe").addEventListener("click", resetGlobe);
  $("btn-style").addEventListener("click", () => setStyle(styleIndex + 1));
  $("btn-unpinned").addEventListener("click", () => {
    const open = $("unpinned").hidden;
    $("unpinned").hidden = !open;
    if (open) closeCard();
    renderUnpinned();
  });
  $("btn-close-unpinned").addEventListener("click", () => { $("unpinned").hidden = true; });
  $("btn-close-card").addEventListener("click", closeCard);
  $("btn-locate-all").addEventListener("click", locateAll);
  $("btn-add").addEventListener("click", () => {
    if (mode === "add") { setMode(null); return; }
    pendingPlaceId = null;
    setMode("add", "Tap a house on the map to drop a private pin.");
    closeCard();
  });
  $("search").addEventListener("input", (ev) => {
    searchTerm = ev.target.value || "";
    refreshUi();
  });
  $("chips").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-person]");
    if (!btn) return;
    filterPerson = btn.getAttribute("data-person") || "all";
    refreshUi();
  });
  $("unpinned-list").addEventListener("click", (ev) => {
    const locate = ev.target.closest("[data-locate]");
    const place = ev.target.closest("[data-place]");
    if (locate) { locateOne(locate.getAttribute("data-locate")); return; }
    if (place) {
      pendingPlaceId = place.getAttribute("data-place");
      setMode("place", "Tap the exact house footprint to pin this place.");
      $("unpinned").hidden = true;
    }
  });
  $("card-body").addEventListener("click", (ev) => {
    const zoom = ev.target.closest("[data-zoom]");
    const move = ev.target.closest("[data-move]");
    const del = ev.target.closest("[data-delete]");
    if (zoom) {
      const loc = locations.find((x) => x.id === zoom.getAttribute("data-zoom"));
      if (loc) flyHouse(loc);
      return;
    }
    if (move) {
      pendingPlaceId = move.getAttribute("data-move");
      setMode("move", "Tap the map to move this pin.");
      return;
    }
    if (del) {
      const id = del.getAttribute("data-delete");
      const store = loadStore();
      store.custom = (store.custom || []).filter((c) => c.id !== id);
      saveStore(store);
      closeCard();
      rebuildLocations();
      refreshUi();
      toast("Custom pin deleted.");
    }
  });
  $("add-cancel").addEventListener("click", () => {
    $("add-modal").hidden = true;
    pendingAdd = null;
    setMode(null);
  });
  $("add-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (!pendingAdd) return;
    const title = ($("add-title-input").value || "").trim();
    if (!title) return;
    const store = loadStore();
    store.custom = store.custom || [];
    const id = "custom:" + Date.now().toString(36);
    store.custom.push({
      id: id,
      title: title,
      note: ($("add-note").value || "").trim(),
      subjectId: $("add-person").value || "",
      lat: pendingAdd.lat,
      lng: pendingAdd.lng,
    });
    saveStore(store);
    $("add-form").reset();
    $("add-modal").hidden = true;
    pendingAdd = null;
    setMode(null);
    rebuildLocations();
    refreshUi();
    openLocation(id, true);
    toast("Private pin saved on this device.");
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (!$("add-modal").hidden) { $("add-modal").hidden = true; pendingAdd = null; setMode(null); return; }
    if (!$("unlock-more").hidden) { $("unlock-more").hidden = true; return; }
    if (!$("info-card").hidden) { closeCard(); return; }
    if (!$("unpinned").hidden) { $("unpinned").hidden = true; return; }
    if (mode) setMode(null);
  });

  initMap();
  bootUnlock();
})();
