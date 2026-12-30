/* Intelligence tab — CSV rows, nested links, same map pins as the Map page. */
(function () {
  "use strict";

  const GLOBE = { center: [10, 24], zoom: 2.15, pitch: 0, bearing: 0 };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
  const reduced = () => {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (e) { return false; }
  };

  let map = null;
  let overlay = null;
  let listItems = [];
  let mapItems = [];
  let searchTerm = "";
  let selectedId = null;

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("on");
    setTimeout(() => el.classList.remove("on"), 2800);
  }

  function visibleList() {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return listItems;
    return listItems.filter((item) => {
      const blob = [item.title, item.category, item.address, item.details, item.date, item.source, item.id].join(" ").toLowerCase();
      return blob.indexOf(q) !== -1;
    });
  }

  function visibleMap() {
    const ids = {};
    visibleList().forEach((item) => { ids[item.id] = true; });
    return mapItems.filter((item) => ids[item.sourceId]);
  }

  function renderList() {
    const rows = visibleList();
    $("rows").innerHTML = rows.map((item) => (
      '<li><button type="button" class="intel-row" data-id="' + esc(item.id) + '"' +
        (selectedId === "intel:" + item.id || selectedId === item.id ? ' aria-current="true"' : "") + ">" +
        "<strong>" + esc(item.title) + "</strong>" +
        "<small>" + esc(item.category || "row") + (item.pinned ? " · on map" : " · nested only") +
        (item.address ? " · " + esc(item.address) : "") + "</small>" +
      "</button></li>"
    )).join("") || '<li class="note">No rows match.</li>';
  }

  function renderMap() {
    if (overlay) overlay.setItems(visibleMap());
  }

  function refresh() {
    renderList();
    renderMap();
  }

  function openRow(id) {
    const item = listItems.find((x) => x.id === id);
    if (!item) return;
    selectedId = item.pinned ? "intel:" + item.id : item.id;
    renderList();
    if (item.pinned && overlay) overlay.open("intel:" + item.id);
    else if (overlay) {
      overlay.close();
      toast(item.title + " has no coordinates, so it stays in the list and nested buttons.");
    }
  }

  function resetGlobe() {
    if (!map) return;
    map.flyTo({
      center: GLOBE.center,
      zoom: GLOBE.zoom,
      pitch: 0,
      bearing: 0,
      duration: reduced() ? 0 : 1200,
      essential: true,
    });
  }

  function initMap() {
    if (!window.maplibregl) {
      $("source-banner").textContent = "Map library failed to load.";
      return;
    }
    map = new maplibregl.Map({
      container: "map",
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: GLOBE.center,
      zoom: GLOBE.zoom,
      pitch: 0,
      attributionControl: true,
      projection: { type: "globe" },
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
    overlay = window.RudiMapOverlay ? RudiMapOverlay.create({
      map: map,
      host: document.body,
      onOpen: function (item) { selectedId = item.id; renderList(); },
      onClose: function () { selectedId = null; renderList(); },
    }) : null;
    map.on("style.load", () => {
      try { map.setProjection({ type: "globe" }); } catch (e) {}
      renderMap();
    });
    map.on("load", () => { map.resize(); });
    window.addEventListener("resize", () => { if (map) map.resize(); }, { passive: true });
  }

  async function boot() {
    try {
      const loaded = await IntelligenceCsv.loadRows({ base: "" });
      const byId = IntelligenceCsv.toEntities(loaded.rows);
      listItems = IntelligenceCsv.toListItems(byId);
      mapItems = IntelligenceCsv.toMapItems(byId);
      const label = loaded.source === "sheet"
        ? "Reading the published Google Sheet CSV."
        : loaded.source === "sample-fallback"
          ? "Sheet could not be read, so the local sample CSV is shown."
          : "Using the local sample CSV. Set csvUrl in intelligence/config.js when the sheet is published.";
      $("source-banner").textContent = label + " " + listItems.length + " rows.";
      refresh();
    } catch (e) {
      $("source-banner").textContent = (e && e.message) || "Could not load Intelligence rows.";
    }
  }

  $("search").addEventListener("input", (ev) => {
    searchTerm = ev.target.value || "";
    refresh();
  });
  $("btn-globe").addEventListener("click", resetGlobe);
  $("btn-list").addEventListener("click", () => {
    const list = $("intel-list");
    const open = list.hidden;
    list.hidden = !open;
    $("btn-list").setAttribute("aria-pressed", open ? "true" : "false");
  });
  $("rows").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-id]");
    if (!btn) return;
    openRow(btn.getAttribute("data-id"));
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && overlay) overlay.close();
  });

  initMap();
  boot();
})();
