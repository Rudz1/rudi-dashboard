/* Intelligence tab — locked until the Research passphrase decrypts profile files. */
(function () {
  "use strict";

  const GLOBE = { center: [10, 24], zoom: 2.15, pitch: 0, bearing: 0 };
  const SUBJECTS = [
    { id: "lizzie", label: "Tab 1", file: "../research/data.enc.json", color: "#ff8fa3" },
    { id: "heather", label: "Tab 2", file: "../research/data-heather.enc.json", color: "#6cc7ff" },
    { id: "jodie", label: "Tab 3", file: "../research/data-jodie.enc.json", color: "#f5c451" },
    { id: "jodie-tinder", label: "Tab 4", file: "../research/data-jodie-tinder.enc.json", color: "#f08cf0" },
    { id: "karen", label: "Karen", file: "../research/data-karen.enc.json", color: "#7be0b0" },
    { id: "krish", label: "Tab 6", file: "../research/data-krish.enc.json", color: "#ffa94d" },
  ];
  const LIST_TYPES = { person: true, address: true, place: true, vehicle: true, plate: true, pet: true, organisation: true, event: true };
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
  let blobs = {};
  let graphs = {};
  let unlocked = {};
  let listItems = [];
  let mapItems = [];
  let searchTerm = "";
  let selectedId = null;
  let expanded = {};
  let passphrases = [];

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("on");
    setTimeout(() => el.classList.remove("on"), 2800);
  }

  function remainingSubjects() {
    return SUBJECTS.filter((s) => blobs[s.id] && !unlocked[s.id]);
  }

  function visibleList() {
    const q = searchTerm.trim().toLowerCase();
    const primary = listItems.filter((item) => LIST_TYPES[String(item.category || "").toLowerCase()]);
    const pool = primary.length ? primary : listItems;
    if (!q) return pool;
    return pool.filter((item) => {
      const blob = [item.title, item.category, item.address, item.details, item.date, item.source, item.id, item.plate, item.make, item.model, item.colour].join(" ").toLowerCase();
      return blob.indexOf(q) !== -1;
    });
  }

  function visibleMap() {
    const ids = {};
    visibleList().forEach((item) => { ids[item.id] = true; });
    listItems.forEach((item) => {
      if (item.pinned && searchTerm.trim()) {
        const blob = [item.title, item.category, item.address, item.details, item.plate].join(" ").toLowerCase();
        if (blob.indexOf(searchTerm.trim().toLowerCase()) !== -1) ids[item.id] = true;
      }
    });
    if (!searchTerm.trim()) {
      return mapItems;
    }
    return mapItems.filter((item) => ids[item.sourceId]);
  }

  function nestedHtml(nodes, path) {
    if (!nodes || !nodes.length) return "";
    return nodes.map((node, idx) => {
      const key = path + "/" + (node.id || idx);
      const openNow = !!expanded[key];
      return (
        '<button type="button" class="linked-btn" data-expand="' + esc(key) + '" data-open-id="' + esc(node.id || "") + '" aria-expanded="' + (openNow ? "true" : "false") + '">' +
          esc(node.label || node.title || "Linked") +
        "</button>" +
        '<div class="linked-body" data-body="' + esc(key) + '"' + (openNow ? "" : " hidden") + ">" +
          (openNow
            ? ("<strong>" + esc(node.title || node.label || "") + "</strong>" +
              (node.category ? "<small>" + esc(node.category) + "</small>" : "") +
              (node.details ? '<p class="notes">' + esc(node.details) + "</p>" : "") +
              nestedHtml(node.linked, key))
            : "") +
        "</div>"
      );
    }).join("");
  }

  function renderList() {
    const rows = visibleList();
    $("rows").innerHTML = rows.map((item) => {
      const key = "list/" + item.id;
      const openNow = !!expanded[key];
      return (
        '<li class="intel-item">' +
          '<button type="button" class="intel-row" data-id="' + esc(item.id) + '"' +
            (selectedId === "intel:" + item.id || selectedId === item.id ? ' aria-current="true"' : "") + ">" +
            "<strong>" + esc(item.title) + "</strong>" +
            "<small>" + esc(item.category || "row") + (item.pinned ? " · on map" : " · nested only") +
            (item.address ? " · " + esc(item.address) : "") +
            (item.plate ? " · " + esc(item.plate) : "") + "</small>" +
          "</button>" +
          ((item.linked && item.linked.length)
            ? '<button type="button" class="linked-btn" data-expand="' + esc(key) + '" aria-expanded="' + (openNow ? "true" : "false") + '">Linked (' + item.linked.length + ")</button>" +
              '<div class="linked-body" data-body="' + esc(key) + '"' + (openNow ? "" : " hidden") + ">" + (openNow ? nestedHtml(item.linked, key) : "") + "</div>"
            : "") +
        "</li>"
      );
    }).join("") || '<li class="note">No rows match.</li>';
  }

  function renderMap() {
    if (overlay) overlay.setItems($("app").hidden ? [] : visibleMap());
  }

  function refresh() {
    renderList();
    renderMap();
    $("btn-unlock-more").hidden = remainingSubjects().length === 0;
  }

  function openRow(id) {
    const item = listItems.find((x) => x.id === id);
    if (!item) return;
    selectedId = item.pinned ? "intel:" + item.id : item.id;
    renderList();
    if (item.pinned && overlay) overlay.open("intel:" + item.id);
    else if (overlay) {
      overlay.close();
      toast("That record has no coordinates, so it stays in the list and nested links.");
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

  function initMap() {
    if (!window.maplibregl) {
      $("err").textContent = "Map library failed to load.";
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
      if ($("gate").style.display !== "none") applyGateView();
      renderMap();
    });
    map.on("load", () => {
      applyGateView();
      map.resize();
    });
    window.addEventListener("resize", () => {
      if (!map) return;
      map.resize();
      if ($("gate").style.display !== "none") applyGateView();
    }, { passive: true });
  }

  function clearPlaintext() {
    graphs = {};
    unlocked = {};
    listItems = [];
    mapItems = [];
    selectedId = null;
    expanded = {};
    searchTerm = "";
    passphrases = [];
    if ($("search")) $("search").value = "";
    if ($("rows")) $("rows").innerHTML = "";
    if (overlay) {
      overlay.setItems([]);
      overlay.close();
    }
  }

  function applyUnlocked() {
    const model = IntelligenceFromResearch.modelFromUnlocked(graphs, SUBJECTS);
    const rows = IntelligenceFromResearch.toRows(model);
    const byId = IntelligenceCsv.toEntities(rows);
    listItems = IntelligenceCsv.toListItems(byId);
    mapItems = IntelligenceCsv.toMapItems(byId);
    const opened = SUBJECTS.filter((s) => unlocked[s.id]).length;
    $("source-banner").textContent = opened
      ? ("Unlocked Research profiles. " + listItems.length + " linked records from " + opened + " tab" + (opened === 1 ? "" : "s") + ".")
      : "No research data is published.";
    refresh();
  }

  function showApp() {
    $("gate").style.display = "none";
    $("app").hidden = false;
    applyUnlocked();
    clearGatePadding();
    if (map) map.resize();
  }

  function lockAll(msg) {
    clearPlaintext();
    blobs = {};
    $("app").hidden = true;
    $("unlock-more").hidden = true;
    $("gate").style.display = "flex";
    $("pw").value = "";
    $("err").textContent = msg || "";
    $("source-banner").textContent = "Unlock to load encrypted Research profiles.";
    applyGateView();
    $("pw").focus();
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

  function cryptoReady() {
    return typeof PeopleCrypto !== "undefined" && PeopleCrypto && typeof PeopleCrypto.decrypt === "function";
  }

  async function discover() {
    const next = Object.assign({}, blobs);
    const pending = SUBJECTS.filter((s) => !next[s.id]);
    const results = await Promise.all(pending.map((s) => fetchBlob(s).then((result) => ({ id: s.id, result: result }))));
    results.forEach((row) => {
      if (row.result && row.result.blob) next[row.id] = row.result.blob;
    });
    blobs = next;
  }

  async function unlockWith(passphrase) {
    const pw = String(passphrase || "").trim();
    if (!pw) return { opened: 0 };
    if (!cryptoReady()) {
      throw new Error("Decrypt helper failed to load.");
    }
    const pending = SUBJECTS.filter((s) => blobs[s.id] && !unlocked[s.id]);
    const results = await Promise.all(pending.map(async (s) => {
      try {
        const graph = await PeopleCrypto.decrypt(blobs[s.id], pw);
        if (!graph || typeof graph !== "object" || Array.isArray(graph)) throw new Error("bad");
        return { id: s.id, graph: graph };
      } catch (e) {
        return { id: s.id, graph: null };
      }
    }));
    let opened = 0;
    results.forEach((row) => {
      if (!row.graph) return;
      graphs[row.id] = row.graph;
      unlocked[row.id] = true;
      opened += 1;
    });
    return { opened: opened };
  }

  $("unlock-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = $("unlock-btn");
    const pw = ($("pw").value || "").trim();
    if (!pw || btn.disabled) return;
    btn.disabled = true;
    $("err").textContent = "Unlocking…";
    try {
      await discover();
      const anyFiles = SUBJECTS.some((s) => blobs[s.id]);
      if (!anyFiles) {
        passphrases = [];
        $("pw").value = "";
        $("err").textContent = "";
        showApp();
        $("source-banner").textContent = "No research data is published.";
        btn.disabled = false;
        return;
      }
      const result = await unlockWith(pw);
      if (!result.opened) {
        $("err").textContent = "Could not decrypt any Research tab. Check the passphrase.";
        btn.disabled = false;
        return;
      }
      passphrases = [pw];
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
    $("err-more").textContent = "Unlocking…";
    try {
      const result = await unlockWith(pw);
      if (!result.opened) {
        $("err-more").textContent = "That passphrase did not unlock any remaining tab.";
        btn.disabled = false;
        return;
      }
      if (passphrases.indexOf(pw) === -1) passphrases.push(pw);
      $("pw-more").value = "";
      $("err-more").textContent = "";
      $("unlock-more").hidden = true;
      applyUnlocked();
      toast("Unlocked " + result.opened + " more tab" + (result.opened === 1 ? "" : "s") + ".");
    } catch (e) {
      $("err-more").textContent = (e && e.message) || "Could not unlock.";
    }
    btn.disabled = false;
  });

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
  $("btn-lock").addEventListener("click", () => lockAll("Locked."));
  $("btn-unlock-more").addEventListener("click", () => {
    $("unlock-more").hidden = false;
    $("pw-more").focus();
  });
  $("unlock-more-close").addEventListener("click", () => { $("unlock-more").hidden = true; });
  $("rows").addEventListener("click", (ev) => {
    const expand = ev.target.closest("[data-expand]");
    if (expand) {
      const key = expand.getAttribute("data-expand");
      expanded[key] = !expanded[key];
      renderList();
      const openId = expand.getAttribute("data-open-id");
      if (openId) {
        const linked = listItems.find((x) => x.id === openId);
        if (linked && linked.pinned && overlay) overlay.open("intel:" + linked.id);
      }
      return;
    }
    const btn = ev.target.closest("[data-id]");
    if (!btn) return;
    openRow(btn.getAttribute("data-id"));
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (!$("unlock-more").hidden) { $("unlock-more").hidden = true; return; }
    if (overlay) overlay.close();
  });

  initMap();
  lockAll("");
})();
