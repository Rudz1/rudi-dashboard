/* Rudi Research — client-only, encrypted at rest. */
(function () {
  "use strict";

  const TYPES = {
    Person: { label: "Person", color: "#ff8fa3", prefix: "P" },
    Pet: { label: "Pet", color: "#ffa94d", prefix: "PET" },
    Place: { label: "Place / Address", color: "#6cc7ff", prefix: "PL" },
    Like: { label: "Likes", color: "#5eead4", prefix: "I" },
    Dislike: { label: "Dislikes", color: "#ff6b6b", prefix: "D" },
    KeyEvent: { label: "Key event", color: "#f5c451", prefix: "KE" },
    Event: { label: "Event", color: "#d4e157", prefix: "E" },
    Conversation: { label: "Conversation", color: "#b9a4ff", prefix: "C" },
    Topic: { label: "Topic to raise", color: "#ff9d80", prefix: "T" },
    Fact: { label: "Fact / Note", color: "#7be0b0", prefix: "F" },
    Organisation: { label: "Organisation", color: "#f08cf0", prefix: "O" },
  };
  const TYPE_ORDER = Object.keys(TYPES);
  /* Conversation, Topic and Fact stay in the unlocked graph for search and editing,
     but they are not drawn on the canvas. Some maps have thousands of them. */
  const GRAPH_HIDDEN_TYPES = new Set(["Conversation", "Topic", "Fact"]);
  /* Labelled areas for the Grouped layout. An entity lands in the area for its type,
     unless properties.group names another area (People, Likes, Dislikes, Key events,
     Events, Pets, Places, Organisations). */
  const AREAS = [
    { key: "people", label: "People", types: ["Person"], color: "#ff8fa3" },
    { key: "likes", label: "Likes", types: ["Like"], color: "#5eead4" },
    { key: "dislikes", label: "Dislikes", types: ["Dislike"], color: "#ff6b6b" },
    { key: "keyevents", label: "Key events", types: ["KeyEvent"], color: "#f5c451", timeline: true },
    { key: "events", label: "Events", types: ["Event"], color: "#d4e157", timeline: true },
    { key: "pets", label: "Pets", types: ["Pet"], color: "#ffa94d" },
    { key: "places", label: "Places", types: ["Place"], color: "#6cc7ff" },
    { key: "orgs", label: "Organisations", types: ["Organisation"], color: "#f08cf0" },
    { key: "other", label: "Other", types: [], color: "#b5c7d3" },
  ];
  const AREA_ALIASES = {
    people: "people", person: "people", likes: "likes", like: "likes", interests: "likes", interest: "likes",
    dislikes: "dislikes", dislike: "dislikes", "key events": "keyevents", "key event": "keyevents", keyevents: "keyevents",
    events: "events", event: "events", pets: "pets", pet: "pets", places: "places", place: "places",
    organisations: "orgs", organisation: "orgs", organizations: "orgs", orgs: "orgs",
    other: "other",
  };
  const currentLayout = "grouped";
  const collapsedAreas = new Set();
  const touchedAreas = new Set(); // areas Rudi has folded/unfolded himself
  const AUTO_FOLD = {};
  const LINK_SUGGESTIONS = [
    "mum of", "dad of", "sister of", "brother of", "sibling of", "partner of",
    "friend of", "family of", "lives at", "owns", "loves", "likes",
    "looks after", "works at", "was at", "attending", "mentioned", "topic for", "fact about",
  ];
  const LS_MENU = "people-map-chrome-menu";
  const LS_PANEL = "people-map-panel";
  const IDLE_MS = 30 * 60 * 1000;
  const TZ = "Europe/London";
  /* Separate encrypted files per tab. Never merged, never loaded together. */
  const SUBJECTS = {
    lizzie: {
      id: "lizzie",
      label: "Lizzie",
      file: "data.enc.json",
      remotePath: "research/data.enc.json",
      draftKey: "people-map-blob",
      downloadName: "research.enc.json",
      allowMissing: false,
    },
    heather: {
      id: "heather",
      label: "Heather",
      file: "data-heather.enc.json",
      remotePath: "research/data-heather.enc.json",
      draftKey: "people-map-blob-heather",
      downloadName: "data-heather.enc.json",
      allowMissing: true,
    },
    jodie: {
      id: "jodie",
      label: "Jodie",
      file: "data-jodie.enc.json",
      remotePath: "research/data-jodie.enc.json",
      draftKey: "people-map-blob-jodie",
      downloadName: "data-jodie.enc.json",
      allowMissing: true,
    },
    "jodie-tinder": {
      id: "jodie-tinder",
      label: "Jodie Tinder",
      file: "data-jodie-tinder.enc.json",
      remotePath: "research/data-jodie-tinder.enc.json",
      draftKey: "people-map-blob-jodie-tinder",
      downloadName: "data-jodie-tinder.enc.json",
      allowMissing: true,
    },
    karen: {
      id: "karen",
      label: "Karen",
      file: "data-karen.enc.json",
      remotePath: "research/data-karen.enc.json",
      draftKey: "people-map-blob-karen",
      downloadName: "data-karen.enc.json",
      allowMissing: true,
    },
    krish: {
      id: "krish",
      label: "Krish",
      file: "data-krish.enc.json",
      remotePath: "research/data-krish.enc.json",
      draftKey: "people-map-blob-krish",
      downloadName: "data-krish.enc.json",
      allowMissing: true,
    },
  };
  const LIZZIE_MISSING_MSG = "Encrypted data file is missing. Serve this folder over http and keep data.enc.json next to index.html.";

  let publishedBlob = null;
  let passphrase = null;
  const tabPassphrases = {};
  const knownPassphrases = [];
  let subjectId = "lizzie";
  let loadGen = 0;
  let saveInFlight = false;
  let githubToken = null;
  let graph = null;
  let cy = null;
  let currentView = "graph";
  let selectedId = null;
  /* Graph photo is view-only. It stays on the starting map, then tucks away while panning or zooming. */
  let graphPhotoAway = false;
  let graphPhotoHome = null;
  let graphPhotoHold = null;
  let graphPhotoMute = 0;
  let typeFilter = new Set(TYPE_ORDER);
  let dirty = false;
  let usingLocalDraft = false;
  let idleTimer = null;
  let searchTerm = "";
  /* View-only. Never written onto the graph and never part of Save. */
  let heroId = null;
  let heroSelectSilent = false;

  function blankSession() {
    return {
      loaded: false,
      graph: null,
      publishedBlob: null,
      usingLocalDraft: false,
      dirty: false,
      selectedId: null,
      heroId: null,
      searchTerm: "",
      currentView: "graph",
    };
  }
  const sessions = { lizzie: blankSession(), heather: blankSession(), jodie: blankSession(), "jodie-tinder": blankSession(), karen: blankSession(), krish: blankSession() };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);

  function typeInfo(t) {
    return TYPES[t] || { label: t || "Unknown", color: "#b5c7d3", prefix: "X" };
  }
  function entityById(id) {
    return ((graph && graph.entities) || []).find((e) => e.id === id) || null;
  }
  function activeSubject() {
    return SUBJECTS[subjectId] || SUBJECTS.lizzie;
  }
  function subjectFromHash() {
    let h = "";
    try { h = decodeURIComponent(String(location.hash || "").replace(/^#/, "")); }
    catch (e) { h = String(location.hash || "").replace(/^#/, ""); }
    h = h.trim().toLowerCase();
    return SUBJECTS[h] ? h : "lizzie";
  }
  function writeHash(id) {
    const next = "#" + id;
    if (String(location.hash || "").toLowerCase() === next) return;
    location.hash = id;
  }
  function clearHash() {
    if (!location.hash) return;
    history.replaceState(null, "", location.pathname + location.search);
  }
  function decryptFailMessage(id) {
    const label = (SUBJECTS[id] || SUBJECTS.lizzie).label;
    return "Could not decrypt " + label + "'s research. Check the passphrase.";
  }
  function gateFailMessage() {
    return "Could not unlock. Check the passphrase.";
  }
  function rememberPassphrase(id, pw) {
    const cleaned = String(pw || "").trim();
    if (!cleaned) return;
    passphrase = cleaned;
    if (id && SUBJECTS[id]) tabPassphrases[id] = cleaned;
    if (knownPassphrases.indexOf(cleaned) === -1) knownPassphrases.push(cleaned);
  }
  function forgetPassphrases() {
    passphrase = null;
    knownPassphrases.length = 0;
    Object.keys(tabPassphrases).forEach((key) => { delete tabPassphrases[key]; });
  }
  function candidatePassphrases(id, typed) {
    const out = [];
    const add = (pw) => {
      const cleaned = String(pw || "").trim();
      if (cleaned && out.indexOf(cleaned) === -1) out.push(cleaned);
    };
    add(typed);
    add(tabPassphrases[id]);
    add(passphrase);
    knownPassphrases.forEach(add);
    return out;
  }
  function renderSubjectTabs() {
    const host = $("subject-switch");
    if (!host) return;
    if (!host.dataset.ready) {
      host.innerHTML = Object.keys(SUBJECTS).map((id) => {
        const label = SUBJECTS[id].label;
        return '<button type="button" class="subject-tab" role="tab" data-subject="' + esc(id) + '" aria-selected="false">' + esc(label) + "</button>";
      }).join("");
      host.dataset.ready = "1";
    }
    syncSubjectTabs();
  }
  function clearSubjectTabs() {
    const host = $("subject-switch");
    if (!host) return;
    host.innerHTML = "";
    delete host.dataset.ready;
  }
  function pinRemotePath(id) {
    const subject = SUBJECTS[id] || SUBJECTS.lizzie;
    if (window.ResearchSave && ResearchSave.CONFIG) ResearchSave.CONFIG.path = subject.remotePath;
    return subject;
  }
  function syncSubjectTabs() {
    document.querySelectorAll(".subject-switch [data-subject]").forEach((btn) => {
      const on = btn.dataset.subject === subjectId;
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
    });
  }
  function gateIsOpen() {
    return !$("app").classList.contains("show");
  }
  function displayName(e) {
    if (!e) return "";
    return e.display || e.value || e.id;
  }
  function shortLabel(s) {
    const t = String(s || "").replace(/\s+/g, " ").trim();
    return t.length > 20 ? t.slice(0, 19) + "\u2026" : t;
  }
  function pairKey(a, b) {
    return a < b ? a + "\0" + b : b + "\0" + a;
  }
  /** One link per unordered pair; prefer the outgoing link from `fromId` if given. */
  function uniquePairLinks(links, fromId) {
    const best = new Map();
    (links || []).forEach((l) => {
      if (!l || !l.from || !l.to || l.from === l.to) return;
      const key = pairKey(l.from, l.to);
      const prev = best.get(key);
      if (!prev) { best.set(key, l); return; }
      const curS = linkStatus(l), prevS = linkStatus(prev);
      if (curS === "confirmed" && prevS === "research") { best.set(key, l); return; }
      if (curS === "research" && prevS === "confirmed") return;
      if (fromId && l.from === fromId && prev.from !== fromId) best.set(key, l);
    });
    return [...best.values()];
  }
  function linkDateForDisplay(link, a, b) {
    const d = String((link && link.date) || "").trim();
    if (!d) return "";
    const norm = (s) => String(s || "").trim();
    const bdays = [a, b].map((e) => e && e.properties && e.properties.birthday).filter(Boolean).map(norm);
    if (bdays.some((bd) => bd === d || (bd.length === 5 && d.endsWith("-" + bd)) || (d.length === 5 && bd.endsWith("-" + d)))) return "";
    return d;
  }
  function linkStatus(l) {
    const s = String((l && l.status) || "confirmed").trim().toLowerCase();
    if (s === "research" || s === "possible" || s === "unconfirmed" || s === "maybe") return "research";
    return "confirmed";
  }
  function bumpIdle() {
    if (!passphrase) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => lock(""), IDLE_MS);
  }
  let toastTimer = null;
  function toast(msg, ms) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("on"), ms || 2800);
  }
  function londonNow() {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(new Date());
    const get = (t) => parts.find((p) => p.type === t).value;
    return new Date(+get("year"), +get("month") - 1, +get("day"), +get("hour"), +get("minute"));
  }
  function ymd(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function fmtDate(s) {
    const d = s instanceof Date ? s : parseDate(s);
    if (!d) return s || "";
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() !== londonNow().getFullYear() ? "numeric" : undefined });
  }
  function parseDate(s, yearHint) {
    if (!s) return null;
    const str = String(s).trim();
    let m = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = str.match(/^(\d{2})-(\d{2})$/);
    if (m) return new Date(yearHint || londonNow().getFullYear(), +m[1] - 1, +m[2]);
    return null;
  }
  function nextOccurrence(s, recurring) {
    const today = new Date(londonNow().getFullYear(), londonNow().getMonth(), londonNow().getDate());
    const annual = /annual|yearly|birthday|recurring/i.test(String(recurring || "")) || /^\d{2}-\d{2}$/.test(String(s || "").trim());
    if (annual) {
      const thisYear = parseDate(String(s).replace(/^\d{4}-/, ""), today.getFullYear()) || parseDate(s, today.getFullYear());
      if (!thisYear) return null;
      const d = new Date(thisYear);
      d.setFullYear(today.getFullYear());
      if (d < today) d.setFullYear(today.getFullYear() + 1);
      return d;
    }
    return parseDate(s);
  }
  function inNextDays(d, n) {
    if (!d) return false;
    const today = new Date(londonNow().getFullYear(), londonNow().getMonth(), londonNow().getDate());
    const end = new Date(today);
    end.setDate(end.getDate() + n);
    return d >= today && d <= end;
  }

  function normalizeType(t) {
    const map = {
      "place/address": "Place", place: "Place", address: "Place",
      "interest/likes": "Like", "interest / likes": "Like", interest: "Like", interests: "Like", like: "Like", likes: "Like",
      dislike: "Dislike", dislikes: "Dislike",
      "key event": "KeyEvent", "key events": "KeyEvent", "key-event": "KeyEvent", key_event: "KeyEvent", keyevent: "KeyEvent",
      "event/date": "Event", "event / date": "Event", event: "Event", events: "Event", date: "Event",
      "topic-to-raise": "Topic", topic: "Topic",
      "fact/note": "Fact", fact: "Fact", note: "Fact",
      organization: "Organisation", organisation: "Organisation",
      pet: "Pet", person: "Person", conversation: "Conversation",
    };
    const key = String(t || "").trim().toLowerCase();
    return map[key] || t || "Fact";
  }
  /** Backward-compatible clean-up applied on load (older files used Interest / Event only). */
  function normalizeEntity(e) {
    e.type = normalizeType(e.type);
    const p = e.properties || {};
    const kind = String(p.kind || "").trim().toLowerCase();
    if (e.type === "Like" && (kind === "dislike" || kind === "dislikes")) e.type = "Dislike";
    if (e.type === "Event" && (kind === "key event" || kind === "key" || /^(yes|y|true|1)$/i.test(String(p.key || "").trim()))) e.type = "KeyEvent";
    return e;
  }

  function nextId(type) {
    const prefix = typeInfo(type).prefix;
    const ids = new Set((graph.entities || []).map((e) => e.id).concat((graph.links || []).map((l) => l.id)));
    let n = 1;
    while (ids.has(`${prefix}-${String(n).padStart(4, "0")}`)) n += 1;
    return `${prefix}-${String(n).padStart(4, "0")}`;
  }

  /* ---------- lock / unlock ---------- */
  function showGate(msg) {
    $("err").textContent = msg || "";
    $("app").classList.remove("show", "note-on");
    $("app").style.display = "none";
    $("app").style.visibility = "hidden";
    $("gate").style.display = "flex";
    const note = $("subject-note");
    if (note) {
      note.hidden = true;
      note.classList.remove("error");
    }
    $("pw").value = "";
    $("pw").focus();
  }
  function showShell() {
    $("gate").style.display = "none";
    $("app").style.display = "flex";
    $("app").style.visibility = "visible";
    $("app").classList.add("show");
    $("pw").value = "";
    renderSubjectTabs();
    applyChrome();
  }
  function hideTabUnlock() {
    const form = $("tab-unlock-form");
    if (form) form.hidden = true;
    const tabErr = $("tab-err");
    if (tabErr) tabErr.textContent = "";
    const tabPw = $("tab-pw");
    if (tabPw) tabPw.value = "";
    const tabBtn = $("tab-unlock-btn");
    if (tabBtn) tabBtn.disabled = false;
  }
  function hideNote() {
    $("app").classList.remove("note-on");
    const note = $("subject-note");
    if (!note) return;
    note.hidden = true;
    note.classList.remove("error");
    $("subject-note-text").textContent = "";
    hideTabUnlock();
  }
  function showNote(kind, text) {
    showShell();
    $("app").classList.add("note-on");
    const note = $("subject-note");
    note.hidden = false;
    note.classList.toggle("error", kind === "error" || kind === "unlock");
    $("subject-note-text").textContent = text || "";
    const form = $("tab-unlock-form");
    if (!form) return;
    if (kind === "unlock") {
      form.hidden = false;
      $("tab-err").textContent = text || "";
      $("subject-note-text").textContent = "";
      $("tab-pw").value = "";
      $("tab-pw").focus();
    } else {
      hideTabUnlock();
    }
  }
  function showApp() {
    hideNote();
    showShell();
    $("err").textContent = "";
  }
  function lock(msg) {
    Object.keys(SUBJECTS).forEach((key) => { sessions[key] = blankSession(); });
    graph = null;
    forgetPassphrases();
    githubToken = null;
    selectedId = null;
    heroId = null;
    dirty = false;
    usingLocalDraft = false;
    publishedBlob = null;
    if (cy) {
      cy.destroy();
      cy = null;
    }
    $("panel").innerHTML = "<p class=\"empty\">Click a person, pet, place, like or event to see how they connect. Tap an area heading to fold it away.</p>";
    $("person-profile").innerHTML = "";
    $("upcoming-list").innerHTML = "";
    clearGraphPhoto();
    hideNodeCard();
    const search = $("search");
    if (search) search.value = "";
    heroSelectSilent = true;
    try {
      const hero = $("hero-select");
      const person = $("person-select");
      if (hero) hero.innerHTML = "";
      if (person) person.innerHTML = "";
    } finally {
      heroSelectSilent = false;
    }
    currentView = "graph";
    document.querySelectorAll(".nav [data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === "graph"));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.dataset.view === "graph"));
    $("workspace").classList.remove("no-panel");
    applyPanelCollapsed();
    clearTimeout(idleTimer);
    clearSubjectTabs();
    clearHash();
    showGate(msg || "");
  }

  async function tryDecrypt(blob, pw) {
    return PeopleCrypto.decrypt(blob, pw);
  }

  async function loadPublishedFromPages(subject) {
    const res = await fetch(subject.file + "?t=" + Date.now(), { cache: "no-store" });
    if (res.status === 404) {
      const err = new Error("missing");
      err.code = "missing";
      throw err;
    }
    if (!res.ok) throw new Error("Could not load the encrypted data file.");
    try {
      return await res.json();
    } catch (e) {
      throw new Error("Could not read the encrypted data file.");
    }
  }

  async function loadTokenFromDevice(pw) {
    githubToken = null;
    const raw = localStorage.getItem(ResearchSave.CONFIG.tokenLsKey);
    if (!raw) return null;
    try {
      const blob = JSON.parse(raw);
      githubToken = await ResearchSave.unwrapToken(blob, pw, PeopleCrypto.decrypt);
      return githubToken;
    } catch (e) {
      githubToken = null;
      return null;
    }
  }

  function rememberSession() {
    const s = sessions[subjectId];
    if (!s) return;
    s.loaded = !!graph;
    s.graph = graph;
    s.publishedBlob = publishedBlob;
    s.usingLocalDraft = usingLocalDraft;
    s.dirty = dirty;
    s.selectedId = selectedId;
    s.heroId = heroId;
    s.searchTerm = searchTerm;
    s.currentView = currentView;
  }

  function clearVisibleData() {
    if (cy) {
      cy.destroy();
      cy = null;
    }
    graph = null;
    publishedBlob = null;
    usingLocalDraft = false;
    dirty = false;
    selectedId = null;
    heroId = null;
    searchTerm = "";
    collapsedAreas.clear();
    touchedAreas.clear();
    currentView = "graph";
    const search = $("search");
    if (search) search.value = "";
    $("panel").innerHTML = "<p class=\"empty\">Click a person, pet, place, like or event to see how they connect. Tap an area heading to fold it away.</p>";
    $("person-profile").innerHTML = "";
    $("upcoming-list").innerHTML = "";
    clearGraphPhoto();
    hideNodeCard();
    heroSelectSilent = true;
    try {
      $("hero-select").innerHTML = "";
      $("person-select").innerHTML = "";
    } finally {
      heroSelectSilent = false;
    }
    $("example-banner").style.display = "none";
    $("local-banner").hidden = true;
    document.querySelectorAll(".nav [data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === "graph"));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.dataset.view === "graph"));
    $("workspace").classList.remove("no-panel");
    applyPanelCollapsed();
    closeModal();
    closeSaveSettings();
    closeDraftOffer();
  }

  function adoptSession(id) {
    const s = sessions[id];
    graph = s.graph;
    publishedBlob = s.publishedBlob;
    usingLocalDraft = s.usingLocalDraft;
    dirty = s.dirty;
    selectedId = s.selectedId;
    heroId = s.heroId;
    searchTerm = s.searchTerm || "";
    currentView = s.currentView || "graph";
    const search = $("search");
    if (search) search.value = searchTerm;
  }

  /* Load and decrypt only `id`'s file. The other subject's graph is never read here. */
  async function readSubject(id, pw) {
    const subject = pinRemotePath(id);
    let localGraph = null;
    let localOk = false;
    const localRaw = localStorage.getItem(subject.draftKey);
    if (localRaw) {
      try {
        localGraph = await tryDecrypt(JSON.parse(localRaw), pw);
        localOk = !!(localGraph && typeof localGraph === "object" && !Array.isArray(localGraph));
      } catch (e) {
        localOk = false;
      }
    }

    await loadTokenFromDevice(pw);
    pinRemotePath(id);

    let fileBlob = null;
    let missing = false;
    try {
      fileBlob = await loadPublishedFromPages(subject);
    } catch (e) {
      if (e && e.code === "missing") missing = true;
      else throw e;
    }

    if (githubToken) {
      try {
        pinRemotePath(id);
        const remote = await ResearchSave.getRemoteFile(githubToken);
        if (remote && remote.blob) {
          fileBlob = remote.blob;
          missing = false;
        }
      } catch (e) {
        // Stay with this subject's Pages copy. A miss here is not the other file.
      }
    }

    if (missing && !fileBlob) {
      if (localOk) return { kind: "ok", graph: localGraph, publishedBlob: null, usingLocalDraft: true };
      if (subject.allowMissing) return { kind: "empty" };
      return { kind: "error", message: LIZZIE_MISSING_MSG };
    }

    let published = null;
    if (fileBlob) {
      try {
        published = await tryDecrypt(fileBlob, pw);
      } catch (e) {
        if (!localOk) return { kind: "error", message: decryptFailMessage(id) };
      }
    }
    if (published && (typeof published !== "object" || Array.isArray(published))) {
      if (!localOk) return { kind: "error", message: decryptFailMessage(id) };
      published = null;
    }

    if (localOk && published) {
      const lu = ResearchSave.graphTime(localGraph);
      const pu = ResearchSave.graphTime(published);
      if (lu > pu) {
        return {
          kind: "ok",
          graph: published,
          publishedBlob: fileBlob,
          usingLocalDraft: false,
          offerDraft: { local: localGraph, published: published },
        };
      }
      return { kind: "ok", graph: published, publishedBlob: fileBlob, usingLocalDraft: false };
    }
    if (localOk) return { kind: "ok", graph: localGraph, publishedBlob: fileBlob, usingLocalDraft: true };
    if (!published) return { kind: "error", message: decryptFailMessage(id) };
    return { kind: "ok", graph: published, publishedBlob: fileBlob, usingLocalDraft: false };
  }

  async function readSubjectWithKnown(id, typed) {
    const candidates = candidatePassphrases(id, typed);
    let lastError = { kind: "error", message: decryptFailMessage(id) };
    for (let i = 0; i < candidates.length; i++) {
      const pw = candidates[i];
      const result = await readSubject(id, pw);
      if (result.kind === "ok" || result.kind === "empty") {
        rememberPassphrase(id, pw);
        return result;
      }
      lastError = result;
      if (result.kind === "error" && result.message === LIZZIE_MISSING_MSG) return result;
    }
    return lastError;
  }

  async function unlockDefaultTab(pw) {
    const cleaned = String(pw || "").trim();
    if (!cleaned) return { kind: "error", message: gateFailMessage() };
    rememberPassphrase(subjectId, cleaned);
    const order = [subjectId].concat(Object.keys(SUBJECTS).filter((id) => id !== subjectId));
    let lastError = { kind: "error", message: gateFailMessage() };
    for (let i = 0; i < order.length; i++) {
      const id = order[i];
      const result = await readSubject(id, cleaned);
      if (result.kind === "ok" || result.kind === "empty") {
        if (id !== subjectId) {
          if (sessions[subjectId] && sessions[subjectId].loaded) rememberSession();
          subjectId = id;
        }
        rememberPassphrase(id, cleaned);
        return result;
      }
      lastError = result;
      if (result.kind === "error" && result.message === LIZZIE_MISSING_MSG && id === "lizzie" && subjectId === "lizzie") {
        return result;
      }
    }
    forgetPassphrases();
    return { kind: "error", message: lastError && lastError.message === LIZZIE_MISSING_MSG ? LIZZIE_MISSING_MSG : gateFailMessage() };
  }

  function applyUnlockedGraph(next, isLocal, opts) {
    const keep = !!(opts && opts.keepIds);
    graph = next || { entities: [], links: [] };
    if (!graph.entities || !Array.isArray(graph.entities)) graph.entities = [];
    if (!graph.links || !Array.isArray(graph.links)) graph.links = [];
    usingLocalDraft = !!isLocal;
    graph.entities.forEach(normalizeEntity);
    if (!keep) {
      selectedId = null;
      heroId = null;
      heroId = defaultHeroId();
      currentView = "graph";
      searchTerm = "";
      const search = $("search");
      if (search) search.value = "";
    } else if (!heroEntityOk(heroId)) {
      heroId = defaultHeroId();
    }
    showApp();
    writeHash(subjectId);
    $("local-banner").hidden = !usingLocalDraft;
    const isExample = /EXAMPLE/i.test(graph.title || "") || /EXAMPLE/i.test(graph.disclaimer || "");
    $("example-banner").style.display = isExample ? "block" : "none";
    renderAll();
    setView(keep ? (currentView || "graph") : "graph");
    bumpIdle();
    updateSavingButton();
    rememberSession();
  }

  async function loadSubject(id) {
    if (!SUBJECTS[id]) id = "lizzie";
    if (saveInFlight && id !== subjectId) {
      toast("Save is still finishing.");
      writeHash(subjectId);
      return;
    }
    const gen = ++loadGen;
    if (id !== subjectId) {
      if (sessions[subjectId] && sessions[subjectId].loaded) rememberSession();
      subjectId = id;
    }
    if (!gateIsOpen()) {
      syncSubjectTabs();
      writeHash(id);
    }
    pinRemotePath(id);

    const cached = sessions[id];
    if ((passphrase || tabPassphrases[id]) && cached && cached.loaded && cached.graph) {
      if (tabPassphrases[id]) passphrase = tabPassphrases[id];
      clearVisibleData();
      adoptSession(id);
      try {
        applyUnlockedGraph(cached.graph, cached.usingLocalDraft, { keepIds: true });
      } catch (e) {
        sessions[id] = blankSession();
        showNote("unlock", "");
      }
      return;
    }

    clearVisibleData();
    hideNote();

    if (!passphrase && !tabPassphrases[id] && !knownPassphrases.length) {
      if ($("app").classList.contains("show")) showGate("");
      return;
    }

    const fromGate = gateIsOpen();
    if (fromGate) {
      $("unlock-btn").disabled = true;
      $("err").textContent = "Checking…";
    } else {
      showNote("pending", "Checking…");
    }

    try {
      const result = fromGate
        ? await unlockDefaultTab(($("pw").value || passphrase || "").trim())
        : await readSubjectWithKnown(id);
      if (gen !== loadGen) return;
      if (!fromGate && subjectId !== id) return;
      if (result.kind === "empty") {
        sessions[subjectId] = blankSession();
        showNote("empty", "No entries yet");
        writeHash(subjectId);
        bumpIdle();
        return;
      }
      if (result.kind === "error") {
        sessions[id] = blankSession();
        if (fromGate && gateIsOpen()) {
          $("err").textContent = result.message === LIZZIE_MISSING_MSG ? result.message : gateFailMessage();
          return;
        }
        if (result.message === LIZZIE_MISSING_MSG) showNote("error", result.message);
        else showNote("unlock", gateFailMessage());
        bumpIdle();
        return;
      }
      publishedBlob = result.publishedBlob;
      sessions[subjectId] = blankSession();
      sessions[subjectId].publishedBlob = result.publishedBlob;
      applyUnlockedGraph(result.graph, result.usingLocalDraft);
      if (result.offerDraft && subjectId === id && gen === loadGen) {
        offerLocalDraft(result.offerDraft.local, result.offerDraft.published);
      }
    } catch (e) {
      if (gen !== loadGen) return;
      if (!fromGate && subjectId !== id) return;
      sessions[id] = blankSession();
      if (fromGate && gateIsOpen()) $("err").textContent = gateFailMessage();
      else showNote("unlock", gateFailMessage());
    } finally {
      if (gen === loadGen) {
        $("unlock-btn").disabled = false;
        const tabBtn = $("tab-unlock-btn");
        if (tabBtn) tabBtn.disabled = false;
      }
    }
  }

  /* ---------- graph view ---------- */
  function hiddenFromGraph(e) {
    return !!(e && GRAPH_HIDDEN_TYPES.has(e.type));
  }
  function areaFor(e) {
    const g = String((e.properties && e.properties.group) || "").trim().toLowerCase();
    if (g && AREA_ALIASES[g]) return AREA_ALIASES[g];
    const a = AREAS.find((x) => x.types.includes(e.type));
    return a ? a.key : "other";
  }
  function eventSortKey(e) {
    const d = String((e.properties && (e.properties.date || e.properties.birthday)) || "").trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : (/^\d{2}-\d{2}$/.test(d) ? "0000-" + d : "9999");
  }
  function shortDate(s) {
    const str = String(s || "").trim();
    let m = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const mon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    if (m) return `${+m[3]} ${mon[+m[2] - 1]} ${m[1]}`;
    m = str.match(/^(\d{2})-(\d{2})$/);
    if (m) return `${+m[2]} ${mon[+m[1] - 1]}`;
    m = str.match(/^(\d{4})-(\d{2})$/);
    if (m) return `${mon[+m[2] - 1]} ${m[1]}`;
    return str;
  }
  function heroNameKey(e) {
    return String(displayName(e) || "").replace(/\s+/g, " ").trim().toLowerCase();
  }
  /* Person named Lizzie: exact trimmed name, then a name that starts with it. */
  function findLizzieId() {
    const people = (graph.entities || []).filter((e) => e.type === "Person");
    const ranked = (pred) => people.filter(pred).sort((a, b) => {
      const c = heroNameKey(a).localeCompare(heroNameKey(b));
      return c || String(a.id).localeCompare(String(b.id));
    });
    const exact = ranked((e) => heroNameKey(e) === "lizzie");
    if (exact.length) return exact[0].id;
    const starts = ranked((e) => heroNameKey(e).startsWith("lizzie"));
    return starts.length ? starts[0].id : null;
  }
  /* Default hero stays inside the active tab's own graph. Lizzie-name matching is Lizzie-only. */
  function defaultHeroId() {
    if (subjectId === "lizzie") return findLizzieId() || focusId(graph.entities || []);
    return focusId(graph.entities || []);
  }
  function heroEntityOk(id) {
    const e = id && entityById(id);
    return !!(e && (e.type === "Person" || e.type === "Place"));
  }
  function focusId(visibleEntities) {
    if (heroId && visibleEntities.some((e) => e.id === heroId)) return heroId;
    const pref = graph.focus || ((graph.entities || []).find((e) => /^(yes|y|true|1)$/i.test(String((e.properties || {}).focus || "").trim())) || {}).id;
    if (pref && visibleEntities.some((e) => e.id === pref)) return pref;
    const deg = new Map();
    (graph.links || []).forEach((l) => { deg.set(l.from, (deg.get(l.from) || 0) + 1); deg.set(l.to, (deg.get(l.to) || 0) + 1); });
    let best = null, bestScore = -1;
    visibleEntities.forEach((e) => {
      const sc = (deg.get(e.id) || 0) + (e.type === "Person" ? 1000 : 0);
      if (sc > bestScore) { best = e.id; bestScore = sc; }
    });
    return best;
  }
  /* Hero plus direct neighbours. Links between those neighbours stay visible. */
  function heroHood(id) {
    const ids = new Set();
    if (!id || !entityById(id)) return ids;
    ids.add(id);
    (graph.links || []).forEach((l) => {
      if (!l || !l.from || !l.to || l.from === l.to) return;
      if (l.from === id) ids.add(l.to);
      else if (l.to === id) ids.add(l.from);
    });
    return ids;
  }
  function graphElements(grouped) {
    const hood = heroId && entityById(heroId) ? heroHood(heroId) : null;
    let visible = new Set(
      (graph.entities || [])
        .filter((e) => {
          if (hiddenFromGraph(e)) return false;
          if (hood && !hood.has(e.id)) return false;
          if (heroId && e.id === heroId) return true;
          return typeFilter.has(e.type) && matchesSearch(e);
        })
        .map((e) => e.id)
    );
    if (grouped) return groupedElements(visible);
    const nodes = (graph.entities || [])
      .filter((e) => visible.has(e.id))
      .map((e) => {
        const full = displayName(e);
        return {
          data: {
            id: e.id,
            short: shortLabel(full),
            full,
            type: e.type,
            color: typeInfo(e.type).color,
          },
          classes: "ent",
          grabbable: false,
        };
      });
    const edges = uniquePairLinks((graph.links || []).filter((l) => visible.has(l.from) && visible.has(l.to)))
      .map((l) => ({
        data: {
          id: l.id,
          source: l.from,
          target: l.to,
          label: l.label || "",
          status: linkStatus(l),
          confidence: l.confidence || "",
          source_url: l.source_url || "",
        },
      }));
    return { nodes, edges };
  }
  function groupedElements(visibleIn) {
    const visEnts = (graph.entities || []).filter((e) => visibleIn.has(e.id) && !hiddenFromGraph(e));
    const focus = focusId(visEnts);
    const nodes = [];
    const counts = {};
    const shown = new Set();
    visEnts.forEach((e) => { if (e.id !== focus) { const a = areaFor(e); counts[a] = (counts[a] || 0) + 1; } });
    const folded = (k) => collapsedAreas.has(k) || (!touchedAreas.has(k) && AUTO_FOLD[k] != null && (counts[k] || 0) > AUTO_FOLD[k]);
    visEnts.forEach((e) => {
      const full = displayName(e);
      const isFocus = e.id === focus;
      const area = isFocus ? null : areaFor(e);
      if (area && folded(area)) return;
      shown.add(e.id);
      const def = AREAS.find((a) => a.key === area);
      const date = entityDate(e);
      const tl = def && def.timeline;
      const nm = String(full || "").replace(/\s+/g, " ").trim();
      const tlName = nm.length > 26 ? nm.slice(0, 25) + "\u2026" : nm;
      nodes.push({
        data: {
          id: e.id,
          short: tl ? `${date ? shortDate(date) : "Undated"}  \u00b7  ${tlName}` : shortLabel(full),
          full: tl && date ? `${shortDate(date)}  \u00b7  ${full}` : full,
          type: e.type,
          color: typeInfo(e.type).color,
          area: area || "",
          sortKey: tl ? eventSortKey(e) + "|" + nm.toLowerCase() : nm.toLowerCase(),
          parent: area ? "area-" + area : undefined,
        },
        classes: "ent g-ent" + (tl ? " g-tl" : "") + (isFocus ? " g-focus" : ""),
        grabbable: false,
      });
    });
    AREAS.forEach((a) => {
      if (!counts[a.key]) return;
      const collapsed = folded(a.key);
      nodes.push({ data: { id: "area-" + a.key, area: a.key, color: a.color }, classes: "grp", grabbable: false });
      nodes.push({
        data: {
          id: "head-" + a.key, area: a.key, color: a.color, parent: "area-" + a.key,
          head: `${collapsed ? "\u25b8" : "\u25be"}  ${a.label.toUpperCase()}  ${counts[a.key]}`,
        },
        classes: "grp-head",
        grabbable: false,
      });
    });
    const edges = uniquePairLinks((graph.links || []).filter((l) => shown.has(l.from) && shown.has(l.to)))
      .map((l) => ({
        data: {
          id: l.id, source: l.from, target: l.to, label: l.label || "",
          status: linkStatus(l), confidence: l.confidence || "", source_url: l.source_url || "",
        },
      }));
    return { nodes, edges };
  }
  function matchesSearch(e) {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    const blob = [e.id, e.type, displayName(e), e.notes, e.sources, JSON.stringify(searchableProperties(e.properties))].join(" ").toLowerCase();
    if (blob.includes(q)) return true;
    return (graph.links || []).some((l) => {
      if (l.from !== e.id && l.to !== e.id) return false;
      const other = entityById(l.from === e.id ? l.to : l.from);
      return (l.label || "").toLowerCase().includes(q) || (other && displayName(other).toLowerCase().includes(q));
    });
  }

  function ensureCy() {
    if (cy) return;
    cy = cytoscape({
      container: $("cy"),
      elements: [],
      minZoom: 0.2,
      maxZoom: 3,
      wheelSensitivity: 0.3,
      autoungrabify: true,
      autolock: false,
      boxSelectionEnabled: false,
      userPanningEnabled: true,
      userZoomingEnabled: true,
      panningEnabled: true,
      zoomingEnabled: true,
      style: [
        {
          selector: "node",
          style: {
            "background-color": "data(color)",
            label: "data(short)",
            color: "#d5ecea",
            "font-size": 10,
            "font-weight": 500,
            "font-family": "system-ui,-apple-system,Segoe UI,sans-serif",
            "text-valign": "bottom",
            "text-halign": "center",
            "text-margin-y": 8,
            "text-wrap": "ellipsis",
            "text-max-width": 86,
            "text-background-color": "#042f33",
            "text-background-opacity": 0.86,
            "text-background-padding": 2,
            "text-background-shape": "roundrectangle",
            "text-events": "yes",
            width: 12,
            height: 12,
            "border-width": 1,
            "border-color": "rgba(244,251,250,.4)",
            "text-outline-color": "#042f33",
            "text-outline-width": 2,
            "overlay-opacity": 0,
            "z-index": 10,
          },
        },
        {
          selector: "node[type = 'Person']",
          style: { width: 14, height: 14 },
        },
        {
          selector: "node[type = 'Event'], node[type = 'Conversation'], node[type = 'Topic'], node[type = 'Fact']",
          style: { "text-opacity": 0, width: 10, height: 10 },
        },
        {
          selector: "node[type = 'Dislike']",
          style: { shape: "ellipse" },
        },
        {
          selector: "node[type = 'KeyEvent']",
          style: { "text-opacity": 0, width: 12, height: 12, shape: "diamond" },
        },
        /* ----- Grouped layout: labelled areas ----- */
        {
          selector: "node.grp",
          style: {
            shape: "round-rectangle",
            "corner-radius": 10,
            "background-color": "data(color)",
            "background-opacity": 0.045,
            "border-width": 1,
            "border-color": "data(color)",
            "border-opacity": 0.32,
            padding: 12,
            label: "",
            events: "no",
            "z-index": 1,
            "z-compound-depth": "bottom",
          },
        },
        {
          selector: "node.grp-head",
          style: {
            width: 1,
            height: 1,
            "background-opacity": 0,
            "border-width": 0,
            label: "data(head)",
            color: "data(color)",
            "font-size": 10,
            "font-weight": 700,
            "text-halign": "right",
            "text-valign": "center",
            "text-margin-x": 0,
            "text-margin-y": 0,
            "text-wrap": "none",
            "text-background-opacity": 0,
            "text-outline-width": 0,
            "text-opacity": 0.92,
            "text-events": "yes",
            "z-index": 5,
          },
        },
        {
          selector: "node.g-ent",
          style: { "text-opacity": 1 },
        },
        {
          selector: "node.g-tl",
          style: {
            "text-halign": "right",
            "text-valign": "center",
            "text-margin-x": 7,
            "text-margin-y": 0,
            "text-max-width": 210,
            "text-wrap": "ellipsis",
          },
        },
        {
          selector: "node.g-focus",
          style: { width: 16, height: 16, "font-size": 11, "font-weight": 700, "text-max-width": 160, "border-width": 1.5, "border-color": "rgba(244,251,250,.7)" },
        },
        {
          selector: "node.hover, node.selected",
          style: {
            label: "data(full)",
            "text-wrap": "none",
            "text-max-width": 220,
            "text-opacity": 1,
            "font-weight": 600,
            "z-index": 30,
          },
        },
        {
          selector: "node.selected",
          style: {
            width: 16,
            height: 16,
            "border-width": 2,
            "border-color": "#f5c451",
          },
        },
        {
          selector: "edge",
          style: {
            width: 0.7,
            "line-color": "rgba(169,211,208,.22)",
            "target-arrow-shape": "none",
            "curve-style": "straight",
            label: "data(label)",
            "font-size": 8,
            "font-weight": 500,
            color: "#a9d3d0",
            "text-rotation": "autorotate",
            "text-opacity": 0,
            "text-outline-color": "#042f33",
            "text-outline-width": 2,
            "overlay-opacity": 0,
          },
        },
        {
          selector: "edge.emphasized, edge.show-label",
          style: {
            width: 1.2,
            "line-color": "rgba(169,211,208,.58)",
          },
        },
        {
          selector: "edge.show-label",
          style: {
            "text-opacity": 0.92,
            "font-size": 9,
          },
        },
        {
          selector: "edge[status = 'research']",
          style: {
            "line-style": "dashed",
            "line-dash-pattern": [6, 4],
            width: 0.9,
            "line-color": "rgba(245,196,81,.5)",
            label: "?",
            "text-opacity": 1,
            "font-size": 10,
            "font-weight": 700,
            color: "#f5c451",
            "text-background-color": "#042f33",
            "text-background-opacity": 0.92,
            "text-background-padding": 2,
            "text-background-shape": "roundrectangle",
            "text-rotation": "none",
          },
        },
        {
          selector: "edge[status = 'research'].emphasized, edge[status = 'research'].show-label",
          style: {
            width: 1.2,
            "line-color": "rgba(245,196,81,.8)",
          },
        },
        {
          selector: "edge[status = 'research'].show-label",
          style: {
            label: "data(label)",
            "font-size": 9,
            "font-weight": 500,
            "text-opacity": 0.95,
            "text-rotation": "autorotate",
          },
        },
        {
          selector: "edge.g-soft",
          style: { opacity: 0.35 },
        },
        {
          selector: "edge.g-hub",
          style: { opacity: 0.08 },
        },
        {
          selector: "edge.g-soft.emphasized, edge.g-soft.show-label",
          style: { opacity: 1 },
        },
        {
          selector: "node.g-tl.hover, node.g-tl.selected",
          style: { "text-max-width": 320 },
        },
        {
          selector: "node.dim",
          style: {
            opacity: 0.78,
            color: "#7f9e9c",
            "text-opacity": 0.82,
            "text-background-opacity": 0.5,
            "border-color": "rgba(127,158,156,.45)",
          },
        },
        {
          selector: "edge.dim",
          style: { opacity: 0.12, "text-opacity": 0 },
        },
      ],
      layout: { name: "preset" },
    });
    cy.on("tap", "node", (ev) => {
      const n = ev.target;
      if (n.hasClass("grp-head")) { toggleArea(n.data("area")); return; }
      if (n.hasClass("grp")) { selectEntity(null); return; }
      selectEntity(n.id());
    });
    cy.on("tap", (ev) => {
      if (ev.target === cy) selectEntity(null);
    });
    cy.on("mouseover", "node.grp-head", () => { $("cy").style.cursor = "pointer"; });
    cy.on("mouseout", "node.grp-head", () => { $("cy").style.cursor = "default"; });
    cy.on("mouseover", "node.ent", (ev) => {
      $("cy").style.cursor = "pointer";
      ev.target.addClass("hover");
      ev.target.connectedEdges().addClass("emphasized");
    });
    cy.on("mouseout", "node.ent", (ev) => {
      $("cy").style.cursor = "default";
      ev.target.removeClass("hover");
      if (!ev.target.hasClass("selected")) ev.target.connectedEdges().removeClass("emphasized");
    });
    cy.on("mouseover", "edge", (ev) => ev.target.addClass("show-label"));
    cy.on("mouseout", "edge", (ev) => ev.target.removeClass("show-label"));
    cy.on("pan zoom resize", () => { onGraphViewportChange(); });
    cy.on("grab drag free", "node", (ev) => {
      ev.preventDefault();
      if (ev.target && ev.target.ungrabify) ev.target.ungrabify();
    });
  }
  function freezeGraphNodes() {
    if (!cy) return;
    cy.nodes().forEach((n) => {
      n.ungrabify();
      n.unlock();
    });
  }
  function layoutOpts(name) {
    const box = cy ? Math.min(cy.width(), cy.height()) : 800;
    const compact = box < 520;
    const pad = compact ? 36 : 68;
    if (name === "cose") {
      return {
        name: "cose",
        animate: false,
        fit: true,
        padding: pad,
        randomize: true,
        nodeDimensionsIncludeLabels: false,
        nodeRepulsion: function () { return compact ? 8000 : 18000; },
        nodeOverlap: 28,
        idealEdgeLength: function () { return compact ? 140 : 240; },
        edgeElasticity: function () { return 32; },
        gravity: 0.12,
        numIter: 2500,
        componentSpacing: 100,
        initialTemp: 1000,
        coolingFactor: 0.99,
        minTemp: 1,
      };
    }
    if (name === "circle") return { name: "circle", padding: pad, animate: false, fit: true, spacingFactor: compact ? 1.3 : 1.7, nodeDimensionsIncludeLabels: true };
    if (name === "breadthfirst") return { name: "breadthfirst", directed: true, padding: pad, spacingFactor: compact ? 1.4 : 1.9, animate: false, fit: true, nodeDimensionsIncludeLabels: true };
    // Default: concentric by degree — selected / highly connected people sit towards the centre, with room for labels.
    return {
      name: "concentric",
      animate: false,
      fit: true,
      padding: pad,
      equidistant: true,
      minNodeSpacing: compact ? 52 : 118,
      spacingFactor: compact ? 1.35 : 1.85,
      startAngle: Math.PI / 2,
      clockwise: true,
      concentric: function (node) { return node.degree(); },
      levelWidth: function (nodes) { return Math.max(1, Math.ceil(nodes.maxDegree() / 3)); },
    };
  }
  function applyGraphHighlights() {
    if (!cy) return;
    cy.batch(() => {
      cy.elements().removeClass("selected dim show-label hover emphasized");
      if (selectedId && cy.$id(selectedId).length) {
        const n = cy.$id(selectedId);
        n.addClass("selected");
        const neighbourhood = n.closedNeighborhood();
        n.connectedEdges().addClass("emphasized");
        cy.elements().difference(neighbourhood).not(".grp, .grp-head").addClass("dim");
        cy.edges().forEach((edge) => {
          const src = edge.data("source"), tgt = edge.data("target");
          const matches = (graph.links || []).filter((l) => pairKey(l.from, l.to) === pairKey(src, tgt));
          const preferred = matches.find((l) => l.from === selectedId) || matches[0];
          if (preferred) {
            edge.data("label", preferred.label || "");
            edge.data("status", linkStatus(preferred));
            edge.data("confidence", preferred.confidence || "");
            edge.data("source_url", preferred.source_url || "");
          }
        });
      }
    });
  }
  function layoutMap() {
    if (!cy || cy.nodes().empty()) return;
    const compact = Math.min(cy.width(), cy.height()) < 520;
    const centerSel = (selectedId && cy.$id(selectedId).length)
      ? cy.$id(selectedId)
      : cy.nodes().max((n) => (n.data("type") === "Person" ? n.degree() + 80 : n.degree())).ele;
    const rings = [
      { types: ["Person"], minSep: compact ? 76 : 118, step: compact ? 78 : 150 },
      { types: ["Pet", "Place", "Organisation", "Like", "Dislike"], minSep: compact ? 62 : 96, step: compact ? 48 : 88 },
      { types: ["KeyEvent", "Event", "Conversation", "Topic", "Fact"], minSep: compact ? 26 : 40, step: compact ? 42 : 72 },
    ];
    cy.batch(() => {
      centerSel.position({ x: 0, y: 0 });
      let r = 0;
      rings.forEach((ring, idx) => {
        const arr = cy.nodes()
          .filter((n) => n.id() !== centerSel.id() && ring.types.includes(n.data("type")))
          .toArray()
          .sort((a, b) => String(a.data("full") || a.id()).localeCompare(String(b.data("full") || b.id())));
        if (!arr.length) return;
        const need = (ring.minSep * arr.length) / (2 * Math.PI);
        r = idx === 0 ? Math.max(ring.step, need) : Math.max(r + ring.step, need);
        const start = -Math.PI / 2 + idx * 0.18;
        arr.forEach((node, i) => {
          const a = start + (2 * Math.PI * i) / arr.length;
          node.position({ x: Math.cos(a) * r, y: Math.sin(a) * r });
        });
      });
    });
    const bb = cy.elements().boundingBox({ includeLabels: true });
    const zx = (cy.width() - (compact ? 28 : 40)) / Math.max(bb.w, 1);
    const zy = (cy.height() - (compact ? 28 : 40)) / Math.max(bb.h, 1);
    const z = Math.max(compact ? 0.78 : 0.92, Math.min(1, zx, zy));
    cy.zoom(z);
    cy.center();
  }
  function redrawGraph() {
    ensureCy();
    muteGraphPhotoViewport();
    try {
      cy.elements().remove();
      cy.add(graphElements(true));
      layoutGrouped();
      freezeGraphNodes();
      applyGraphHighlights();
      rememberGraphPhotoHome();
      revealGraphPhoto();
      showNodeCard(selectedId);
    } finally {
      unmuteGraphPhotoViewport();
    }
  }
  function toggleArea(key) {
    const head = cy && cy.$id("head-" + key);
    const isFolded = head && head.length ? /^\u25b8/.test(head.data("head")) : collapsedAreas.has(key);
    touchedAreas.add(key);
    if (isFolded) collapsedAreas.delete(key);
    else collapsedAreas.add(key);
    const keepView = cy ? { zoom: cy.zoom(), pan: { ...cy.pan() } } : null;
    muteGraphPhotoViewport();
    try {
      redrawGraph();
      if (keepView) { cy.zoom(keepView.zoom); cy.pan(keepView.pan); }
      rememberGraphPhotoHold();
      syncGraphPhotoVisibility();
    } finally {
      unmuteGraphPhotoViewport();
    }
  }
  function narrowViewport() {
    return window.innerWidth <= 820;
  }
  /* Grouped layout: hero in the centre, each category in its own labelled area. */
  function layoutGrouped() {
    if (!cy || cy.nodes().empty()) return;
    const narrow = narrowViewport();
    const CELL_W = narrow ? 86 : 104, CELL_H = narrow ? 40 : 46, HEAD_H = narrow ? 20 : 24;
    const TL_ROW = narrow ? 20 : 24, TL_COL_W = narrow ? 176 : 228;
    const PAD = 12; // must match the .grp padding style
    const GAP_X = narrow ? 36 : 56 + 2 * PAD, GAP_Y = narrow ? 20 : 18 + 2 * PAD;
    const boxes = {};
    cy.batch(() => {
      // Build each area's content at a local origin (0,0 = top-left of the content box).
      cy.nodes(".grp").forEach((g) => {
        const key = g.data("area");
        const def = AREAS.find((a) => a.key === key) || {};
        const kids = g.children(".ent").toArray().sort((a, b) => String(a.data("sortKey")).localeCompare(String(b.data("sortKey"))));
        const head = cy.$id("head-" + key);
        let w, h;
        if (!kids.length) {
          w = 150; h = 4;
        } else if (def.timeline) {
          const maxRows = narrow
            ? Math.max(5, Math.min(8, Math.ceil(kids.length / 2)))
            : Math.max(9, Math.min(16, Math.ceil(kids.length / 2)));
          const cols = Math.max(1, Math.ceil(kids.length / maxRows));
          const rows = Math.ceil(kids.length / cols);
          kids.forEach((n, i) => {
            const c = Math.floor(i / rows), r = i % rows;
            n.position({ x: 8 + c * TL_COL_W, y: HEAD_H + 8 + r * TL_ROW });
          });
          w = cols * TL_COL_W; h = HEAD_H + 8 + (rows - 1) * TL_ROW + 10;
        } else {
          const maxCols = narrow ? 2 : (kids.length > 12 ? 4 : 3);
          const cols = Math.min(maxCols, Math.max(1, kids.length <= 3 ? kids.length : Math.ceil(Math.sqrt(kids.length * 1.6))));
          const rows = Math.ceil(kids.length / cols);
          kids.forEach((n, i) => {
            const c = i % cols, r = Math.floor(i / cols);
            n.position({ x: CELL_W / 2 + c * CELL_W, y: HEAD_H + 8 + r * CELL_H });
          });
          w = Math.max(cols * CELL_W, 150); h = HEAD_H + 8 + (rows - 1) * CELL_H + 26;
        }
        head.position({ x: 0, y: 4 });
        boxes[key] = { w, h, nodes: kids.concat([head]) };
      });
      const place = (key, x0, y0) => {
        const b = boxes[key];
        b.nodes.forEach((n) => n.position({ x: n.position("x") + x0, y: n.position("y") + y0 }));
        b.x0 = x0; b.y0 = y0;
      };
      const focus = cy.nodes(".g-focus");
      const has = (k) => !!boxes[k];
      const left = ["likes", "dislikes", "pets"].filter(has);
      const right = ["keyevents", "events"].filter(has);
      const top = ["people"].filter(has);
      const bottom = ["places", "orgs", "other"].filter(has);
      const centreW = Math.max(160, ...top.concat(bottom).map((k) => boxes[k].w));
      if (focus.length) focus.position({ x: 0, y: 0 });
      let y = -36 - PAD;
      top.slice().reverse().forEach((k) => { y -= boxes[k].h; place(k, -boxes[k].w / 2, y); y -= GAP_Y; });
      y = 40 + PAD;
      bottom.forEach((k) => { place(k, -boxes[k].w / 2, y); y += boxes[k].h + GAP_Y; });
      const stack = (keys, side) => {
        if (!keys.length) return;
        const total = keys.reduce((s, k) => s + boxes[k].h, 0) + GAP_Y * (keys.length - 1);
        const colW = Math.max(...keys.map((k) => boxes[k].w));
        let yy = -total / 2;
        keys.forEach((k) => {
          const x0 = side < 0 ? -centreW / 2 - GAP_X - colW + (colW - boxes[k].w) : centreW / 2 + GAP_X;
          place(k, x0, yy);
          yy += boxes[k].h + GAP_Y;
        });
      };
      stack(left, -1);
      stack(right, 1);
    });
    fitGrouped();
  }
  function fitGrouped() {
    if (!cy || cy.nodes().empty()) return;
    const narrow = narrowViewport();
    const bb = cy.elements().boundingBox({ includeLabels: true });
    const m = narrow ? 8 : 28;
    const zx = (cy.width() - 2 * m) / Math.max(bb.w, 1);
    const zy = (cy.height() - 2 * m) / Math.max(bb.h, 1);
    if (narrow) {
      const z = Math.max(cy.minZoom(), Math.min(1.2, zx, zy));
      cy.zoom(z);
      const cx = bb.x1 + bb.w / 2;
      const cy0 = bb.y1 + bb.h / 2;
      cy.pan({ x: cy.width() / 2 - cx * z, y: cy.height() / 2 - cy0 * z });
      return;
    }
    const z = Math.max(0.6, Math.min(1.1, zx, zy));
    cy.zoom(z);
    // Centre the whole map where it fits; otherwise centre on the focus person in that direction.
    const f = cy.nodes(".g-focus");
    const fp = f.length ? f.position() : { x: bb.x1 + bb.w / 2, y: bb.y1 + bb.h / 2 };
    const cx = bb.w * z <= cy.width() - 2 * m ? bb.x1 + bb.w / 2 : fp.x;
    const cyy = bb.h * z <= cy.height() - 2 * m ? bb.y1 + bb.h / 2 : fp.y;
    cy.pan({ x: cy.width() / 2 - cx * z, y: cy.height() / 2 - cyy * z });
  }
  function separateNameLabels() {
    if (!cy) return;
    const keep = new Set(["Person", "Pet", "Place", "Like", "Dislike", "Organisation"]);
    const nodes = cy.nodes().filter((n) => keep.has(n.data("type")));
    const labW = 90, labH = 14, gap = 8;
    for (let iter = 0; iter < 80; iter++) {
      let moved = false;
      const items = nodes.map((n) => {
        const p = n.position();
        return { n, x: p.x, y: p.y + 16 };
      });
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i], b = items[j];
          const ox = (labW + gap) - Math.abs(a.x - b.x);
          const oy = (labH + gap) - Math.abs(a.y - b.y);
          if (ox <= 0 || oy <= 0) continue;
          if (ox < oy) {
            const s = (a.x === b.x ? 1 : Math.sign(a.x - b.x)) * ox / 2;
            a.n.position("x", a.n.position("x") + s);
            b.n.position("x", b.n.position("x") - s);
            a.x += s; b.x -= s;
          } else {
            const s = (a.y === b.y ? 1 : Math.sign(a.y - b.y)) * oy / 2;
            a.n.position("y", a.n.position("y") + s);
            b.n.position("y", b.n.position("y") - s);
            a.y += s; b.y -= s;
          }
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  function renderFilters() {
    const el = $("filters");
    if (!el) return;
    el.innerHTML = `<span class="research-legend"><em>?</em> dashed = research (unconfirmed)</span>`;
  }

  /* ---------- detail / profile ---------- */
  function linksFor(id) {
    return (graph.links || []).filter((l) => l.from === id || l.to === id);
  }
  function neighbours(id, typeWanted) {
    const out = [];
    uniquePairLinks(linksFor(id), id).forEach((l) => {
      const otherId = l.from === id ? l.to : l.from;
      const e = entityById(otherId);
      if (!e) return;
      if (typeWanted && e.type !== typeWanted) return;
      out.push({ entity: e, link: l, direction: l.from === id ? "out" : "in" });
    });
    out.sort((a, b) => {
      const ar = linkStatus(a.link) === "research" ? 0 : 1;
      const br = linkStatus(b.link) === "research" ? 0 : 1;
      if (ar !== br) return ar - br;
      return displayName(a.entity).localeCompare(displayName(b.entity));
    });
    return out;
  }
  function entityDate(e) {
    return (e.properties && (e.properties.date || e.properties.birthday)) || "";
  }
  function timelineFor(personId) {
    const items = [];
    neighbours(personId).forEach(({ entity, link }) => {
      if (["KeyEvent", "Event", "Conversation", "Fact"].includes(entity.type) || link.label === "timeline") {
        const date = entityDate(entity) || link.date || "";
        items.push({
          date,
          title: displayName(entity),
          details: [entity.type === "KeyEvent" ? "Key event" : "", entity.properties && entity.properties.location, entity.notes || (entity.properties && (entity.properties.description || entity.properties.summary))].filter(Boolean).join(" \u00b7 "),
          id: entity.id,
          type: entity.type,
        });
      }
    });
    (graph.entities || []).forEach((e) => {
      if (e.id === personId && e.properties && e.properties.how_we_met) {
        items.push({ date: "", title: "How we met", details: e.properties.how_we_met, id: e.id, type: "Person" });
      }
    });
    items.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    return items;
  }
  function uniqueEntities(arr) {
    const seen = new Set();
    return arr.filter((e) => {
      const id = e.id || (e.entity && e.entity.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }
  function factsFor(personId) {
    const fromLinks = neighbours(personId, "Fact").map(({ entity }) => entity);
    const fromProps = [];
    const e = entityById(personId);
    if (e && e.properties) {
      ["birthday", "likes", "dislikes", "important_names", "nickname", "relationship"].forEach((k) => {
        if (e.properties[k]) fromProps.push({ id: e.id + ":" + k, type: "Fact", value: e.properties[k], display: e.properties[k], properties: { category: k } });
      });
    }
    return { linked: uniqueEntities(fromLinks), props: fromProps };
  }

  function renderPanel(id) {
    const el = $("panel");
    if (!id) {
      el.innerHTML = "<p class=\"empty\">Click a person, pet, place, like or event to see how they connect. Tap an area heading to fold it away.</p>";
      return;
    }
    const e = entityById(id);
    if (!e) return;
    const ti = typeInfo(e.type);
    const props = e.properties || {};
    const kv = Object.keys(props).filter((k) => props[k] !== "" && props[k] != null && !isPhotoProp(k, props[k]))
      .map((k) => {
        if (k === "key_facts" && Array.isArray(props[k])) {
          return `<div class="kv"><div class="k">key facts</div><div class="v"><ul class="key-facts">${props[k].map((item) => `<li>${esc(item)}</li>`).join("")}</ul></div></div>`;
        }
        return `<div class="kv"><div class="k">${esc(k.replace(/_/g, " "))}</div><div class="v">${esc(props[k])}</div></div>`;
      })
      .join("");
    const conns = neighbours(id).map(({ entity, link }) => {
      const label = link.label || "related to";
      const when = linkDateForDisplay(link, e, entity);
      const research = linkStatus(link) === "research";
      const conf = String(link.confidence || "").toLowerCase();
      const confLabel = conf === "low" || conf === "med" || conf === "high" ? conf : "";
      const src = String(link.source_url || "").trim();
      const srcHtml = src ? ` · <a href="${esc(src)}" target="_blank" rel="noopener noreferrer">source</a>` : "";
      const line = `${research ? "Research" : esc(label)} · ${esc(typeInfo(entity.type).label)}${when ? " · " + esc(fmtDate(when)) : ""}`;
      const extra = research ? `
        <div class="research-meta">${confLabel ? "Confidence: " + esc(confLabel) : "Confidence not set"}${srcHtml}<div>${esc(label)}</div></div>
        <div class="research-actions">
          <button type="button" class="textbtn gold" data-confirm-link="${esc(link.id)}">Confirm</button>
          <button type="button" class="textbtn warn" data-reject-link="${esc(link.id)}">Reject</button>
        </div>` : "";
      return `<li class="${research ? "research-item" : ""}"><button type="button" data-open="${esc(entity.id)}"><strong>${esc(displayName(entity))}</strong><small style="display:block;color:var(--dim)">${line}</small></button>${extra}</li>`;
    }).join("");
    const isEvent = e.type === "Event" || e.type === "KeyEvent";
    const there = isEvent ? neighbours(id, "Person").concat(neighbours(id, "Pet")) : [];
    const thereHtml = isEvent ? `<div class="sec-label">Who was there</div><div>${there.map(({ entity, link }) =>
      `<button type="button" class="person-chip${linkStatus(link) === "research" ? " research" : ""}" data-open="${esc(entity.id)}">${esc(displayName(entity))}</button>`).join("") || "<span class='empty'>Nobody linked yet. Add a link such as “was at”.</span>"}</div>` : "";
    const body = `
      <div class="type-pill" style="color:${ti.color}">${esc(ti.label)}</div>
      <div class="name">${esc(displayName(e))}</div>
      <div class="meta">${esc(e.id)}${e.sources ? " · " + esc(e.sources) : ""}${e.updated ? " · updated " + esc(e.updated) : ""}</div>
      ${e.notes ? `<p style="font-size:.9rem;margin-bottom:.6rem">${esc(e.notes)}</p>` : ""}
      ${kv}
      ${thereHtml}
      <div class="actions">
        <button type="button" class="textbtn gold" data-edit="${esc(e.id)}">Edit</button>
        <button type="button" class="textbtn gold" data-add-link="${esc(e.id)}">Add link</button>
        ${e.type === "Person" ? `<button type="button" class="textbtn" data-open-profile="${esc(e.id)}">Open profile</button>` : ""}
        <button type="button" class="textbtn warn" data-delete="${esc(e.id)}">Delete</button>
      </div>
      <div class="sec-label">Connections</div>
      <ul class="conn-list">${conns || "<li class='empty'>No links yet.</li>"}</ul>
    `;
    el.innerHTML = body;
    bindPanel(el);
  }
  function bindPanel(el) {
    el.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => selectEntity(b.dataset.open)));
    el.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => openEditor("entity", b.dataset.edit)));
    el.querySelectorAll("[data-add-link]").forEach((b) => b.addEventListener("click", () => openEditor("link", null, b.dataset.addLink)));
    el.querySelectorAll("[data-open-profile]").forEach((b) => b.addEventListener("click", () => {
      selectedId = b.dataset.openProfile;
      setView("person");
    }));
    el.querySelectorAll("[data-delete]").forEach((b) => b.addEventListener("click", () => deleteEntity(b.dataset.delete)));
    el.querySelectorAll("[data-confirm-link]").forEach((b) => b.addEventListener("click", (ev) => { ev.stopPropagation(); confirmLink(b.dataset.confirmLink); }));
    el.querySelectorAll("[data-reject-link]").forEach((b) => b.addEventListener("click", (ev) => { ev.stopPropagation(); rejectLink(b.dataset.rejectLink); }));
  }
  function confirmLink(id) {
    const l = (graph.links || []).find((x) => x.id === id);
    if (!l) return;
    l.status = "confirmed";
    markDirty();
    renderAll();
    if (selectedId) selectEntity(selectedId);
    toast("Marked as confirmed. Click Save to encrypt a new copy.");
  }
  function rejectLink(id) {
    const l = (graph.links || []).find((x) => x.id === id);
    if (!l) return;
    if (!confirm("Reject this research link and remove it?")) return;
    graph.links = graph.links.filter((x) => x.id !== id);
    markDirty();
    renderAll();
    if (selectedId) selectEntity(selectedId);
    toast("Research link removed. Click Save to encrypt a new copy.");
  }

  /* One photo per person, already stored on that person inside this tab's graph.
     The page only displays it. It never adds, replaces or removes a photo. */
  const PHOTO_MAX_CHARS = 180000;

  function isPhotoProp(key, value) {
    if (key === "photo") return true;
    return typeof value === "string" && value.slice(0, 11) === "data:image/";
  }
  function searchableProperties(props) {
    const copy = {};
    Object.keys(props || {}).forEach((k) => {
      if (!isPhotoProp(k, props[k])) copy[k] = props[k];
    });
    return copy;
  }
  function personPhotoSrc(entity) {
    if (!entity || entity.type !== "Person") return "";
    const raw = entity.properties && entity.properties.photo;
    if (typeof raw !== "string") return "";
    const src = raw.trim();
    if (src.length < 32 || src.length > PHOTO_MAX_CHARS) return "";
    if (!/^data:image\/jpeg;base64,[a-z0-9+/]+={0,2}$/i.test(src)) return "";
    return src;
  }
  function photoBlockHtml(entity) {
    const src = personPhotoSrc(entity);
    if (!src) return "";
    const id = esc(entity.id);
    const name = esc(displayName(entity));
    return `<div class="photo-slot" data-photo-for="${id}"><img class="photo-img" alt="Photo of ${name}" src="${esc(src)}"></div>`;
  }
  function withPhotoLayout(entity, inner) {
    const photo = entity && entity.type === "Person" ? photoBlockHtml(entity) : "";
    if (!photo) return inner;
    // Photo sits on its own, above the profile, so it never squeezes the Key facts area.
    return `<div class="person-entry has-photo"><div class="person-photo-row">${photo}</div><div class="person-entry-body">${inner}</div></div>`;
  }
  /* Graph only. The details panel does not repeat the photo. Other graph nodes are left as they are. */
  function snapshotGraphViewport() {
    if (!cy || (typeof cy.destroyed === "function" && cy.destroyed())) return null;
    const pan = cy.pan();
    return { zoom: cy.zoom(), pan: { x: pan.x, y: pan.y } };
  }
  function graphViewportNear(saved) {
    if (!saved || !cy || (typeof cy.destroyed === "function" && cy.destroyed())) return false;
    const pan = cy.pan();
    const zoom = cy.zoom();
    const zoomDelta = Math.abs(zoom - saved.zoom) / Math.max(saved.zoom, 0.001);
    return zoomDelta <= 0.025 && Math.abs(pan.x - saved.pan.x) <= 10 && Math.abs(pan.y - saved.pan.y) <= 10;
  }
  function muteGraphPhotoViewport() {
    graphPhotoMute += 1;
  }
  function unmuteGraphPhotoViewport() {
    graphPhotoMute = Math.max(0, graphPhotoMute - 1);
  }
  function rememberGraphPhotoHome() {
    graphPhotoHome = snapshotGraphViewport();
    graphPhotoHold = graphPhotoHome;
  }
  function rememberGraphPhotoHold() {
    graphPhotoHold = snapshotGraphViewport();
  }
  function setGraphPhotoAway(away) {
    const slot = $("graph-photo");
    graphPhotoAway = !!away;
    if (!slot) return;
    slot.classList.toggle("is-tucked", graphPhotoAway);
    if (slot.querySelector("img")) slot.setAttribute("aria-hidden", graphPhotoAway ? "true" : "false");
  }
  function revealGraphPhoto() {
    setGraphPhotoAway(false);
    rememberGraphPhotoHold();
    syncGraphPhoto();
  }
  function syncGraphPhotoVisibility() {
    if (graphViewportNear(graphPhotoHome) || graphViewportNear(graphPhotoHold)) {
      setGraphPhotoAway(false);
      placeGraphPhoto();
      return;
    }
    setGraphPhotoAway(true);
  }
  function onGraphViewportChange() {
    placeNodeCard();
    if (graphPhotoMute) {
      placeGraphPhoto();
      return;
    }
    syncGraphPhotoVisibility();
  }
  function clearGraphPhoto() {
    const slot = $("graph-photo");
    if (!slot) return;
    slot.hidden = true;
    slot.classList.remove("is-tucked");
    slot.removeAttribute("data-photo-for");
    slot.removeAttribute("aria-hidden");
    slot.style.left = "";
    slot.style.top = "";
    slot.style.width = "";
    slot.replaceChildren();
    graphPhotoAway = false;
  }
  function syncGraphPhoto() {
    const slot = $("graph-photo");
    if (!slot) return;
    const entity = (currentView === "graph" && graph && selectedId) ? entityById(selectedId) : null;
    const src = personPhotoSrc(entity);
    if (!src) {
      clearGraphPhoto();
      return;
    }
    if (slot.getAttribute("data-photo-for") !== entity.id || !slot.querySelector("img")) {
      slot.innerHTML = photoBlockHtml(entity);
      slot.setAttribute("data-photo-for", entity.id);
    }
    slot.hidden = false;
    slot.classList.toggle("is-tucked", graphPhotoAway);
    slot.setAttribute("aria-hidden", graphPhotoAway ? "true" : "false");
    if (!graphPhotoAway) placeGraphPhoto();
  }
  function placeGraphPhoto() {
    const slot = $("graph-photo");
    if (!slot || !slot.querySelector("img")) return;
    if (graphPhotoAway) return;
    if (!cy || (typeof cy.destroyed === "function" && cy.destroyed())) return;
    const stage = slot.parentElement;
    if (!stage) return;
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;
    if (!sw || !sh) return;
    const narrow = narrowViewport();
    const cap = narrow ? 104 : 220;
    // Prefer a portrait in the upper band, but never taller than the empty space above the nodes
    // and never most of a short graph (phones, once the details panel is open).
    let size = Math.min(cap, Math.round(sw * (narrow ? 0.3 : 0.26)), Math.floor(sh * 0.4));
    size = Math.max(36, size);
    let anchorX = sw / 2;
    let contentTop = sh;
    try {
      if (cy.nodes().length) {
        const bb = cy.elements().renderedBoundingBox({ includeLabels: true });
        if (isFinite(bb.y1)) contentTop = bb.y1;
        const hub = cy.nodes(".g-focus");
        if (hub.length && isFinite(hub.renderedPosition().x)) anchorX = hub.renderedPosition().x;
      }
    } catch (e) {
      return;
    }
    const margin = narrow ? 6 : 16;
    const room = Math.floor(contentTop - margin - 8);
    // A short graph (the phone layout once Details is open) has no empty band.
    // Leave the spider clear; the person page still shows the photo.
    if (room < 48 && sh < 200) {
      slot.hidden = true;
      return;
    }
    if (room >= 48) size = Math.min(size, room);
    else size = Math.min(size, Math.max(36, Math.floor(sh * 0.34)));
    slot.hidden = false;
    slot.style.width = size + "px";
    const photoH = slot.offsetHeight || size;
    let top = margin;
    const band = contentTop - margin;
    if (band > photoH + 8) {
      const spare = band - photoH;
      top = margin + Math.min(Math.round(spare * 0.18), narrow ? 12 : 72);
    }
    let left = anchorX - size / 2;
    left = Math.max(margin, Math.min(left, sw - size - margin));
    slot.style.left = Math.round(left) + "px";
    slot.style.top = Math.round(top) + "px";
  }

  function renderPersonProfile(id) {
    const wrap = $("person-profile");
    const sel = $("person-select");
    const people = (graph.entities || []).filter((e) => e.type === "Person").sort((a, b) => displayName(a).localeCompare(displayName(b)));
    sel.innerHTML = people.map((p) => `<option value="${esc(p.id)}"${p.id === id ? " selected" : ""}>${esc(displayName(p))}</option>`).join("");
    const e = entityById(id) || people[0];
    if (!e) {
      wrap.innerHTML = "<p class='empty'>No people in this map yet. Click Add to create one.</p>";
      return;
    }
    selectedId = e.id;
    const facts = factsFor(e.id);
    const tl = timelineFor(e.id);
    const peopleLinks = neighbours(e.id, "Person");
    const pets = neighbours(e.id, "Pet");
    const places = neighbours(e.id, "Place");
    const likes = neighbours(e.id, "Like");
    const dislikes = neighbours(e.id, "Dislike");
    const orgs = neighbours(e.id, "Organisation");

    const factHtml = facts.props.map((f) => `<div class="kv"><div class="k">${esc(f.properties.category.replace(/_/g, " "))}</div><div class="v">${esc(f.display)}</div></div>`).join("") +
      facts.linked.map((f) => `<div class="kv"><div class="k">${esc((f.properties && f.properties.category) || "fact")}</div><div class="v">${esc(displayName(f))}</div></div>`).join("");

    const chips = (arr) => arr.map(({ entity, link }) =>
      `<button type="button" class="person-chip${linkStatus(link) === "research" ? " research" : ""}" data-open="${esc(entity.id)}">${esc(displayName(entity))}<small style="display:block;color:var(--dim)">${linkStatus(link) === "research" ? "Research · " : ""}${esc(link.label || "")}</small></button>`
    ).join("") || "<span class='empty'>None listed.</span>";

    const profile = `
      <div class="grid-2">
        <div class="blk key-facts-blk">
          <h3>Key facts</h3>
          <div class="name">${esc(displayName(e))}</div>
          ${(() => {
            const kf = (e.properties || {}).key_facts;
            if (Array.isArray(kf) && kf.length) {
              const bullets = `<ul class="key-facts">${kf.map((k) => `<li>${esc(k)}</li>`).join("")}</ul>`;
              const older = (e.notes ? `<div class="meta">${esc(e.notes)}</div>` : "") + factHtml;
              return bullets + (older ? `<details class="key-notes"><summary>Full notes</summary>${older}</details>` : "");
            }
            return `<div class="meta">${esc(typeInfo(e.type).label)}${e.notes ? " · " + esc(e.notes) : ""}</div>${factHtml || "<p class='empty'>No facts yet.</p>"}`;
          })()}
          <div class="actions">
            <button type="button" class="textbtn gold" data-edit="${esc(e.id)}">Edit person</button>
            <button type="button" class="textbtn gold" data-add-link="${esc(e.id)}">Add link</button>
          </div>
        </div>
        <div class="blk mint">
          <h3>Timeline</h3>
          <div class="tl-list">
            ${tl.map((item) => `
              <div class="tl-item">
                <div class="when">${esc(item.date ? fmtDate(item.date) : "Undated")}</div>
                <div class="what">${esc(item.title)}</div>
                ${item.details ? `<div class="det">${esc(item.details)}</div>` : ""}
              </div>`).join("") || "<p class='empty'>No dated items yet.</p>"}
          </div>
        </div>
        <div class="blk sky">
          <h3>Common connections</h3>
          <div class="sec-label">People</div>${chips(peopleLinks)}
          <div class="sec-label">Pets</div>${chips(pets)}
          <div class="sec-label">Places</div>${chips(places)}
          <div class="sec-label">Likes</div>${chips(likes)}
          <div class="sec-label">Dislikes</div>${chips(dislikes)}
          <div class="sec-label">Organisations</div>${chips(orgs)}
        </div>
      </div>`;
    wrap.innerHTML = withPhotoLayout(e, profile);
    wrap.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => {
      const target = entityById(b.dataset.open);
      if (target && target.type === "Person") {
        renderPersonProfile(target.id);
      } else {
        setView("graph");
        selectEntity(b.dataset.open);
      }
    }));
    wrap.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => openEditor("entity", b.dataset.edit)));
    wrap.querySelectorAll("[data-add-link]").forEach((b) => b.addEventListener("click", () => openEditor("link", null, b.dataset.addLink)));
  }

  function upcomingItems() {
    const items = [];
    (graph.entities || []).forEach((e) => {
      const props = e.properties || {};
      const candidates = [];
      if ((e.type === "Person" || e.type === "Pet") && props.birthday) {
        candidates.push({ date: props.birthday, recurring: props.recurring || "annual", kind: "Birthday", title: displayName(e) });
      }
      if ((e.type === "Event" || e.type === "KeyEvent") && (props.date || props.birthday)) {
        const kind = /birthday/i.test(String(props.kind || displayName(e))) ? "Birthday" : "Event";
        candidates.push({ date: props.date || props.birthday, recurring: props.recurring, kind, title: displayName(e) });
      }
      candidates.forEach((c) => {
        const d = nextOccurrence(c.date, c.recurring || (e.type === "Person" ? "annual" : ""));
        if (inNextDays(d, 30)) {
          items.push({ when: d, kind: c.kind, title: c.title, id: e.id, type: e.type, note: e.notes || "" });
        }
      });
    });
    items.sort((a, b) => a.when - b.when);
    // de-dupe same id+day (person birthday + birthday event)
    const seen = new Set();
    return items.filter((it) => {
      const key = it.id + ":" + it.when.toISOString().slice(0, 10) + ":" + it.kind;
      const loose = it.title + ":" + it.when.toISOString().slice(0, 10);
      if (seen.has(key) || seen.has(loose)) return false;
      seen.add(key); seen.add(loose);
      return true;
    });
  }
  function renderUpcoming() {
    const items = upcomingItems();
    const el = $("upcoming-list");
    if (!items.length) {
      el.innerHTML = "<p class='empty'>Nothing dated in the next 30 days.</p>";
      return;
    }
    el.innerHTML = items.map((it) => `
      <div class="up-item">
        <div class="when">${esc(fmtDate(it.when))}</div>
        <div>
          <div class="who"><button type="button" class="person-chip" data-open="${esc(it.id)}" style="margin:0">${esc(it.title)}</button></div>
          <small>${esc(it.kind)}${it.note ? " · " + esc(it.note) : ""}</small>
        </div>
      </div>`).join("");
    el.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => {
      const t = entityById(b.dataset.open);
      if (t && t.type === "Person") { setView("person"); renderPersonProfile(t.id); }
      else { setView("graph"); selectEntity(b.dataset.open); }
    }));
  }

  function nodeCardWriting(entity) {
    const props = entity.properties || {};
    const bits = [];
    if (entity.notes) bits.push(String(entity.notes).trim());
    ["description", "summary", "details", "how_we_met"].forEach((k) => {
      const v = props[k];
      if (v && String(v).trim() && !bits.includes(String(v).trim())) bits.push(String(v).trim());
    });
    return bits.filter(Boolean).join("\n\n");
  }
  function hideNodeCard() {
    const card = $("node-card");
    if (!card) return;
    card.hidden = true;
    card.replaceChildren();
    card.removeAttribute("data-for");
  }
  function showNodeCard(id) {
    const card = $("node-card");
    if (!card) return;
    const entity = (currentView === "graph" && graph && id) ? entityById(id) : null;
    if (!entity || !cy || !cy.$id(id).length) {
      hideNodeCard();
      return;
    }
    const ti = typeInfo(entity.type);
    const props = entity.properties || {};
    const writing = nodeCardWriting(entity);
    const kv = Object.keys(props).filter((k) => props[k] !== "" && props[k] != null && !isPhotoProp(k, props[k]) && !["description", "summary", "details", "how_we_met"].includes(k))
      .slice(0, 6)
      .map((k) => `<div class="kv"><div class="k">${esc(k.replace(/_/g, " "))}</div><div class="v">${esc(Array.isArray(props[k]) ? props[k].join(", ") : props[k])}</div></div>`)
      .join("");
    card.innerHTML = `
      <div class="type-pill" style="color:${ti.color}">${esc(ti.label)}</div>
      <div class="name">${esc(displayName(entity))}</div>
      <div class="meta">${esc(entity.id)}</div>
      ${writing ? `<div class="writing">${esc(writing)}</div>` : ""}
      ${kv}
    `;
    card.hidden = false;
    card.setAttribute("data-for", entity.id);
    placeNodeCard();
  }
  function placeNodeCard() {
    const card = $("node-card");
    if (!card || card.hidden || !selectedId || !cy || (typeof cy.destroyed === "function" && cy.destroyed())) return;
    const n = cy.$id(selectedId);
    if (!n.length) return;
    const stage = card.parentElement;
    if (!stage) return;
    const rp = n.renderedPosition();
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;
    const cw = card.offsetWidth || 240;
    const ch = card.offsetHeight || 120;
    const gap = 16;
    const timeline = n.hasClass("g-tl");
    let left = timeline ? rp.x - cw - gap : rp.x + gap;
    let top = rp.y + 18;
    if (left < 8) left = rp.x + gap;
    if (left + cw > sw - 8) left = Math.max(8, rp.x - cw - gap);
    if (left < 8) left = 8;
    if (top + ch > sh - 8) top = rp.y - ch - 12;
    if (top < 8) top = 8;
    if (top + ch > sh - 8) top = Math.max(8, sh - ch - 8);
    card.style.left = Math.round(left) + "px";
    card.style.top = Math.round(top) + "px";
  }
  function selectEntity(id) {
    selectedId = id;
    applyGraphHighlights();
    renderPanel(id);
    showNodeCard(id);
    revealGraphPhoto();
    updatePanelChrome();
    resizeGraphKeepView();
    requestAnimationFrame(resizeGraphKeepView);
    bumpIdle();
  }

  function setView(name) {
    if (!graph) return;
    currentView = name;
    document.querySelectorAll(".nav [data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === name));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.dataset.view === name));
    $("workspace").classList.toggle("no-panel", name !== "graph");
    applyPanelCollapsed();
    if (name !== "graph") hideNodeCard();
    if (name === "person") renderPersonProfile(selectedId && entityById(selectedId) && entityById(selectedId).type === "Person" ? selectedId : ($("person-select").value || null));
    if (name === "upcoming") renderUpcoming();
    updatePanelChrome();
    if (name === "graph") {
      redrawGraph();
      setTimeout(() => { if (cy) { cy.resize(); if (currentLayout === "grouped") fitGrouped(); } }, 50);
    }
  }

  function renderHeroSelect() {
    const sel = $("hero-select");
    if (!sel || !graph) return;
    const byName = (a, b) => heroNameKey(a).localeCompare(heroNameKey(b))
      || String(a.id).localeCompare(String(b.id));
    const people = (graph.entities || []).filter((e) => e.type === "Person").sort(byName);
    const places = (graph.entities || []).filter((e) => e.type === "Place").sort(byName);
    const group = (label, list) => {
      const opts = list.map((e) => `<option value="${esc(e.id)}">${esc(displayName(e))}</option>`).join("");
      return `<optgroup label="${label}">${opts || `<option value="" disabled>None</option>`}</optgroup>`;
    };
    heroSelectSilent = true;
    try {
      sel.innerHTML = group("People", people) + group("Places", places);
      if (heroId && [...sel.options].some((o) => o.value === heroId)) sel.value = heroId;
    } finally {
      heroSelectSilent = false;
    }
  }

  function renderAll() {
    if (!graph) return;
    if (!heroEntityOk(heroId)) {
      heroId = null;
      heroId = defaultHeroId();
    }
    renderHeroSelect();
    renderFilters();
    redrawGraph();
    renderUpcoming();
    renderPanel(selectedId);
    if (currentView === "person") renderPersonProfile(selectedId);
    updatePanelChrome();
  }

  /* ---------- editing ---------- */
  function markDirty() {
    dirty = true;
    if (graph) graph.updated = new Date().toISOString();
    if (sessions[subjectId]) sessions[subjectId].dirty = true;
  }
  function optionsForEntities(selected) {
    return (graph.entities || [])
      .slice()
      .sort((a, b) => displayName(a).localeCompare(displayName(b)))
      .map((e) => `<option value="${esc(e.id)}"${e.id === selected ? " selected" : ""}>${esc(displayName(e))} (${esc(e.type)})</option>`)
      .join("");
  }
  function openEditor(kind, id, fromId) {
    const modal = $("modal");
    const title = $("modal-title");
    const form = $("modal-form");
    modal.hidden = false;
    modal.classList.add("on");
    if (kind === "chooser") {
      title.textContent = "Add";
      form.innerHTML = `
        <p class="empty" style="margin-bottom:1rem">What would you like to add?</p>
        <div class="actions">
          ${TYPE_ORDER.map((t) => `<button type="button" class="textbtn gold" data-new-type="${esc(t)}">${esc(typeInfo(t).label)}</button>`).join("")}
          <button type="button" class="textbtn gold" data-new-link="1">Link</button>
          <button type="button" class="textbtn" id="modal-cancel">Cancel</button>
        </div>`;
      form.querySelectorAll("[data-new-type]").forEach((b) => b.addEventListener("click", () => openEditor("entity", null, b.dataset.newType)));
      form.querySelector("[data-new-link]").addEventListener("click", () => openEditor("link"));
      form.querySelector("#modal-cancel").addEventListener("click", closeModal);
      return;
    }
    if (kind === "link") {
      const existing = id ? (graph.links || []).find((l) => l.id === id) : null;
      title.textContent = existing ? "Edit link" : "Add link";
      form.innerHTML = `
        <div class="field"><label for="f-from">From</label><select id="f-from">${optionsForEntities((existing && existing.from) || fromId || "")}</select></div>
        <div class="field"><label for="f-label">Relationship label (free text)</label>
          <input id="f-label" list="label-list" value="${esc(existing ? existing.label : "")}" placeholder="mum of, friend of, lives at, owns, loves…">
          <datalist id="label-list">${LINK_SUGGESTIONS.map((s) => `<option value="${esc(s)}">`).join("")}</datalist>
        </div>
        <div class="field"><label for="f-to">To</label><select id="f-to">${optionsForEntities(existing ? existing.to : "")}</select></div>
        <div class="field"><label for="f-date">Date (optional, YYYY-MM-DD)</label><input id="f-date" value="${esc(existing ? existing.date : "")}" placeholder="2026-11-13"></div>
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status">
            <option value="confirmed"${(!existing || linkStatus(existing) === "confirmed") ? " selected" : ""}>confirmed</option>
            <option value="research"${existing && linkStatus(existing) === "research" ? " selected" : ""}>research</option>
          </select>
        </div>
        <div class="field"><label for="f-confidence">Confidence (for research links)</label>
          <select id="f-confidence">
            <option value=""></option>
            ${["low","med","high"].map((c) => `<option value="${c}"${(existing && existing.confidence) === c ? " selected" : ""}>${c}</option>`).join("")}
          </select>
        </div>
        <div class="field"><label for="f-source-url">Source URL (optional)</label><input id="f-source-url" value="${esc(existing ? (existing.source_url || "") : "")}" placeholder="https://"></div>
        <div class="field"><label for="f-notes">Notes</label><textarea id="f-notes">${esc(existing ? existing.notes : "")}</textarea></div>
        <div class="actions">
          <button type="submit" class="textbtn gold">Save link</button>
          ${existing ? `<button type="button" class="textbtn warn" id="modal-del">Delete</button>` : ""}
          <button type="button" class="textbtn" id="modal-cancel">Cancel</button>
        </div>`;
      form.onsubmit = (ev) => {
        ev.preventDefault();
        const from = $("f-from").value, to = $("f-to").value, label = $("f-label").value.trim();
        if (!from || !to || from === to) { toast("Choose two different entities."); return; }
        if (!label) { toast("Add a relationship label."); return; }
        const status = $("f-status").value === "research" ? "research" : "confirmed";
        const confidence = $("f-confidence").value;
        const source_url = $("f-source-url").value.trim();
        if (existing) {
          existing.from = from; existing.to = to; existing.label = label;
          existing.date = $("f-date").value.trim(); existing.notes = $("f-notes").value.trim();
          existing.status = status; existing.confidence = confidence; existing.source_url = source_url;
        } else {
          const ids = new Set((graph.links || []).map((l) => l.id));
          let n = 1;
          while (ids.has("L-" + String(n).padStart(4, "0"))) n += 1;
          graph.links.push({
            id: "L-" + String(n).padStart(4, "0"),
            from, to, label,
            date: $("f-date").value.trim(),
            notes: $("f-notes").value.trim(),
            status, confidence, source_url,
          });
        }
        markDirty();
        closeModal();
        renderAll();
        toast("Link saved. Click Save to encrypt a new copy.");
      };
      if (existing) $("modal-del").addEventListener("click", () => {
        if (!confirm("Delete this link?")) return;
        graph.links = graph.links.filter((l) => l.id !== existing.id);
        markDirty(); closeModal(); renderAll(); toast("Link deleted.");
      });
      $("modal-cancel").addEventListener("click", closeModal);
      return;
    }
    // entity
    const typ = id ? entityById(id).type : (fromId && TYPES[fromId] ? fromId : "Person");
    const existing = id ? entityById(id) : null;
    const props = (existing && existing.properties) || {};
    title.textContent = existing ? "Edit " + typeInfo(typ).label : "Add " + typeInfo(typ).label;
    const fields = [
      ["name", "Name / value", existing ? displayName(existing) : "", "text"],
      ["birthday", "Birthday (YYYY-MM-DD or MM-DD)", props.birthday || "", "text"],
      ["relationship", "Relationship", props.relationship || "", "text"],
      ["nickname", "Nickname", props.nickname || "", "text"],
      ["likes", "Likes", props.likes || "", "text"],
      ["dislikes", "Dislikes", props.dislikes || "", "text"],
      ["important_names", "Important names", props.important_names || "", "text"],
      ["how_we_met", "How we met", props.how_we_met || "", "text"],
      ["address", "Address", props.address || "", "text"],
      ["city", "City", props.city || "", "text"],
      ["kind", "Kind (dog, home, workplace…)", props.kind || "", "text"],
      ["date", "Date (YYYY-MM-DD)", props.date || "", "text"],
      ["location", "Location (events)", props.location || "", "text"],
      ["description", "Description (events)", props.description || "", "textarea"],
      ["group", "Area override (blank = by type)", props.group || "", "text"],
      ["recurring", "Recurring (annual / blank)", props.recurring || "", "text"],
      ["status", "Status (to raise / raised)", props.status || "", "text"],
      ["category", "Category", props.category || "", "text"],
      ["website", "Website", props.website || "", "text"],
      ["summary", "Summary", props.summary || "", "textarea"],
      ["notes", "Notes", existing ? existing.notes : "", "textarea"],
      ["sources", "Sources", existing ? existing.sources : "", "text"],
    ];
    form.innerHTML = `
      <div class="field"><label for="f-type">Type</label>
        <select id="f-type">${TYPE_ORDER.map((t) => `<option value="${t}"${t === typ ? " selected" : ""}>${esc(typeInfo(t).label)}</option>`).join("")}</select>
      </div>
      ${fields.map(([k, lab, val, typel]) => `
        <div class="field"><label for="f-${k}">${esc(lab)}</label>
          ${typel === "textarea" ? `<textarea id="f-${k}">${esc(val)}</textarea>` : `<input id="f-${k}" value="${esc(val)}">`}
        </div>`).join("")}
      <div class="actions">
        <button type="submit" class="textbtn gold">Save</button>
        <button type="button" class="textbtn" id="modal-cancel">Cancel</button>
      </div>`;
    form.onsubmit = (ev) => {
      ev.preventDefault();
      const name = $("f-name").value.trim();
      if (!name) { toast("A name is required."); return; }
      const t = $("f-type").value;
      const newProps = {};
      ["birthday","relationship","nickname","likes","dislikes","important_names","how_we_met","address","city","kind","date","location","description","group","recurring","status","category","website","summary"].forEach((k) => {
        const v = $("f-" + k).value.trim();
        if (v) newProps[k] = v;
      });
      if (existing) {
        const editable = new Set(["birthday","relationship","nickname","likes","dislikes","important_names","how_we_met","address","city","kind","date","location","description","group","recurring","status","category","website","summary"]);
        Object.keys(existing.properties || {}).forEach((k) => { if (!editable.has(k)) newProps[k] = existing.properties[k]; });
        if (t !== "Person") delete newProps.photo;
        existing.type = t;
        existing.value = name;
        existing.display = name;
        existing.properties = newProps;
        existing.notes = $("f-notes").value.trim();
        existing.sources = $("f-sources").value.trim();
        existing.updated = new Date().toISOString().slice(0, 10);
        selectedId = existing.id;
      } else {
        const ent = {
          id: nextId(t), type: t, value: name, display: name,
          properties: newProps, notes: $("f-notes").value.trim(),
          sources: $("f-sources").value.trim(), updated: new Date().toISOString().slice(0, 10),
        };
        graph.entities.push(ent);
        selectedId = ent.id;
      }
      markDirty();
      closeModal();
      renderAll();
      selectEntity(selectedId);
      toast("Saved in this session. Click Save to encrypt a new copy.");
    };
    $("modal-cancel").addEventListener("click", closeModal);
  }
  function closeModal() {
    $("modal").classList.remove("on");
    $("modal").hidden = true;
    $("modal-form").onsubmit = null;
    $("modal-form").innerHTML = "";
  }
  function deleteEntity(id) {
    const e = entityById(id);
    if (!e) return;
    if (!confirm("Delete " + displayName(e) + " and its links?")) return;
    graph.entities = graph.entities.filter((x) => x.id !== id);
    graph.links = graph.links.filter((l) => l.from !== id && l.to !== id);
    if (selectedId === id) selectedId = null;
    markDirty();
    renderAll();
    renderPanel(null);
    toast("Deleted. Click Save to encrypt a new copy.");
  }

  function downloadEncryptedText(text, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = filename || activeSubject().downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function encryptFor(subject, graphObj, pw) {
    const blob = await PeopleCrypto.encrypt(graphObj, pw);
    const text = JSON.stringify(blob);
    localStorage.setItem(subject.draftKey, text);
    return { blob, text };
  }

  async function encryptCurrent() {
    return encryptFor(activeSubject(), graph, passphrase);
  }

  async function saveAll() {
    if (!passphrase || !graph || saveInFlight) return;
    const id = subjectId;
    const subject = SUBJECTS[id];
    const graphSnap = graph;
    const pw = passphrase;
    saveInFlight = true;
    let blob, text;
    try {
      ({ blob, text } = await encryptFor(subject, graphSnap, pw));
    } catch (e) {
      saveInFlight = false;
      if (subjectId === id) toast(e.message || "Could not encrypt.");
      return;
    }
    if (sessions[id]) {
      sessions[id].dirty = false;
      sessions[id].graph = graphSnap;
    }
    if (subjectId === id) dirty = false;
    if (!githubToken) {
      saveInFlight = false;
      if (subjectId === id) {
        usingLocalDraft = true;
        if (sessions[id]) sessions[id].usingLocalDraft = true;
        $("local-banner").hidden = false;
        openSaveSettings("connect");
        toast("Encrypted draft kept in this browser. Connect saving to put it online, or download a copy.");
      }
      return;
    }
    try {
      pinRemotePath(id);
      await ResearchSave.putRemoteFile(githubToken, text);
      if (sessions[id]) {
        sessions[id].publishedBlob = blob;
        sessions[id].usingLocalDraft = false;
        sessions[id].dirty = false;
      }
      if (subjectId === id) {
        publishedBlob = blob;
        usingLocalDraft = false;
        dirty = false;
        $("local-banner").hidden = true;
        toast("Saved online. Live in about a minute.", 4500);
      }
    } catch (e) {
      if (subjectId === id) {
        usingLocalDraft = true;
        if (sessions[id]) sessions[id].usingLocalDraft = true;
        $("local-banner").hidden = false;
        openSaveSettings("failed", e.message || "Could not save online.");
        toast(e.message || "Could not save online.");
      }
    } finally {
      saveInFlight = false;
    }
  }

  function updateSavingButton() {
    const btn = $("btn-saving");
    if (!btn) return;
    if (githubToken) {
      btn.textContent = "Saving on";
      btn.classList.add("on-save");
    } else {
      btn.textContent = "Saving";
      btn.classList.remove("on-save");
    }
  }

  function openSaveSettings(mode, errorMsg) {
    const modal = $("save-settings");
    const status = $("save-settings-status");
    const field = $("save-token-field");
    const forget = $("save-token-forget");
    const storeBtn = $("save-token-store");
    const input = $("save-token-input");
    input.value = "";
    modal.hidden = false;
    modal.classList.add("on");
    if (githubToken) {
      field.hidden = true;
      storeBtn.hidden = true;
      forget.hidden = false;
      status.hidden = false;
      status.className = "note ok";
      status.textContent = "Saving is connected on this device. The token is stored here only, encrypted with your passphrase.";
    } else {
      field.hidden = false;
      storeBtn.hidden = false;
      forget.hidden = true;
      if (mode === "failed") {
        status.hidden = false;
        status.className = "note warn";
        status.textContent = errorMsg || "Could not save online. You can connect a token and try again, or download an encrypted copy.";
      } else if (mode === "connect") {
        status.hidden = false;
        status.className = "note";
        status.textContent = "An encrypted draft is kept in this browser. Connect a token to save it online, or download a copy.";
      } else {
        status.hidden = true;
        status.textContent = "";
        status.className = "note";
      }
    }
    updateSavingButton();
  }

  function closeSaveSettings() {
    $("save-settings").classList.remove("on");
    $("save-settings").hidden = true;
    $("save-token-input").value = "";
  }

  async function storeTokenFromForm() {
    if (!passphrase) { toast("Unlock the board first."); return; }
    const raw = $("save-token-input").value;
    try {
      const wrapped = await ResearchSave.wrapToken(raw, passphrase, PeopleCrypto.encrypt);
      localStorage.setItem(ResearchSave.CONFIG.tokenLsKey, JSON.stringify(wrapped));
      githubToken = raw.trim();
      $("save-token-input").value = "";
      openSaveSettings("connected");
      toast("Token saved on this device only, encrypted with your passphrase.");
    } catch (e) {
      toast(e.message || "Could not store the token.");
    }
  }

  function forgetToken() {
    localStorage.removeItem(ResearchSave.CONFIG.tokenLsKey);
    githubToken = null;
    openSaveSettings("connect");
    toast("Token forgotten on this device.");
  }

  let pendingLocalDraft = null;
  function offerLocalDraft(localGraph, onlineGraph) {
    pendingLocalDraft = { localGraph, onlineGraph };
    const modal = $("draft-offer");
    modal.hidden = false;
    modal.classList.add("on");
  }
  function closeDraftOffer() {
    $("draft-offer").classList.remove("on");
    $("draft-offer").hidden = true;
    pendingLocalDraft = null;
  }
  function useOfferedDraft(useLocal) {
    const pending = pendingLocalDraft;
    closeDraftOffer();
    if (!pending) return;
    applyUnlockedGraph(useLocal ? pending.localGraph : pending.onlineGraph, !!useLocal);
    toast(useLocal ? "Using the local draft from this browser." : "Using the online copy.");
  }

  async function downloadEncryptedCopy() {
    if (!passphrase || !graph) { toast("Unlock the board first."); return; }
    try {
      const { text } = await encryptCurrent();
      downloadEncryptedText(text);
      toast("Encrypted copy downloaded. Nothing was stored as plaintext.");
    } catch (e) {
      toast(e.message || "Could not encrypt.");
    }
  }

  /* ---------- mobile chrome (menu / filters) ---------- */
  function chromeExpanded(key) {
    return localStorage.getItem(key) !== "0";
  }
  function refitGraph() {
    if (!cy) return;
    cy.resize();
    requestAnimationFrame(() => {
      if (!cy) return;
      muteGraphPhotoViewport();
      try {
        cy.resize();
        if (currentView === "graph" && currentLayout === "grouped") layoutGrouped();
        rememberGraphPhotoHome();
        revealGraphPhoto();
      } finally {
        unmuteGraphPhotoViewport();
      }
    });
  }
  function panelCollapsed() {
    const stored = localStorage.getItem(LS_PANEL);
    if (stored === "0") return true;
    if (stored === "1") return false;
    return narrowViewport();
  }
  function applyPanelCollapsed() {
    const ws = $("workspace");
    const collapsed = panelCollapsed();
    const graphOn = currentView === "graph";
    if (ws) ws.classList.toggle("panel-collapsed", collapsed || !graphOn);
    const collapseBtn = $("btn-collapse-panel");
    const expandBtn = $("btn-expand-panel");
    if (collapseBtn) {
      collapseBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
      collapseBtn.textContent = "Hide";
    }
    if (expandBtn) expandBtn.hidden = !graphOn || !collapsed;
  }
  function resizeGraphKeepView() {
    if (!cy) return;
    const view = snapshotGraphViewport();
    cy.resize();
    if (view) {
      cy.zoom(view.zoom);
      cy.pan(view.pan);
    }
    placeNodeCard();
    placeGraphPhoto();
  }
  function setPanelCollapsed(collapsed) {
    localStorage.setItem(LS_PANEL, collapsed ? "0" : "1");
    applyPanelCollapsed();
    requestAnimationFrame(() => {
      resizeGraphKeepView();
      requestAnimationFrame(resizeGraphKeepView);
    });
  }
  function updatePanelChrome() {
    applyPanelCollapsed();
  }
  function applyChrome() {
    const menuOpen = chromeExpanded(LS_MENU);
    const app = $("app");
    if (app) {
      app.classList.toggle("menu-collapsed", !menuOpen);
    }
    const menuBtn = $("btn-toggle-menu");
    if (menuBtn) {
      menuBtn.setAttribute("aria-expanded", menuOpen ? "true" : "false");
      menuBtn.textContent = menuOpen ? "Menu ▴" : "Menu ▾";
    }
    updatePanelChrome();
    refitGraph();
  }
  function toggleChrome(key) {
    localStorage.setItem(key, chromeExpanded(key) ? "0" : "1");
    applyChrome();
  }

  /* ---------- wiring ---------- */
  $("unlock-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const pw = $("pw").value;
    if (!pw || !pw.trim() || $("unlock-btn").disabled) return;
    passphrase = pw.trim();
    sessions[subjectId] = blankSession();
    loadSubject(subjectId);
  });
  $("tab-unlock-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const pw = ($("tab-pw").value || "").trim();
    const btn = $("tab-unlock-btn");
    if (!pw || (btn && btn.disabled)) return;
    if (btn) btn.disabled = true;
    $("tab-err").textContent = "Checking…";
    rememberPassphrase(subjectId, pw);
    sessions[subjectId] = blankSession();
    loadSubject(subjectId);
  });
  $("subject-switch").addEventListener("click", (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest("[data-subject]") : null;
    if (!btn) return;
    const id = btn.dataset.subject;
    if (!id || id === subjectId) return;
    loadSubject(id);
  });
  window.addEventListener("hashchange", () => {
    if (gateIsOpen()) {
      const id = subjectFromHash();
      if (id !== subjectId) subjectId = id;
      clearHash();
      return;
    }
    const id = subjectFromHash();
    if (id !== subjectId) loadSubject(id);
  });
  document.querySelectorAll(".nav [data-view]").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  $("btn-lock").addEventListener("click", () => lock(""));
  $("btn-add").addEventListener("click", () => { if (graph) openEditor("chooser"); });
  $("btn-save").addEventListener("click", saveAll);
  document.addEventListener("click", (ev) => {
    const t = ev.target && ev.target.closest ? ev.target.closest("#btn-toggle-menu") : null;
    if (!t) return;
    ev.preventDefault();
    toggleChrome(LS_MENU);
  });
  $("btn-collapse-panel").addEventListener("click", () => setPanelCollapsed(true));
  $("btn-expand-panel").addEventListener("click", () => setPanelCollapsed(false));
  window.addEventListener("resize", () => { if ($("app").classList.contains("show")) refitGraph(); }, { passive: true });
  $("btn-saving").addEventListener("click", () => openSaveSettings("settings"));
  $("save-settings-form").addEventListener("submit", (ev) => { ev.preventDefault(); storeTokenFromForm(); });
  $("save-token-forget").addEventListener("click", forgetToken);
  $("save-download").addEventListener("click", downloadEncryptedCopy);
  $("save-settings-close").addEventListener("click", closeSaveSettings);
  $("save-settings").addEventListener("click", (ev) => { if (ev.target === $("save-settings")) closeSaveSettings(); });
  $("draft-use-local").addEventListener("click", () => useOfferedDraft(true));
  $("draft-use-online").addEventListener("click", () => useOfferedDraft(false));
  $("draft-offer").addEventListener("click", (ev) => { if (ev.target === $("draft-offer")) useOfferedDraft(false); });
  $("search").addEventListener("input", (ev) => {
    searchTerm = ev.target.value.trim();
    if (sessions[subjectId]) sessions[subjectId].searchTerm = searchTerm;
    if (!graph) return;
    redrawGraph();
  });
  $("hero-select").addEventListener("change", () => {
    if (heroSelectSilent || !graph) return;
    const id = $("hero-select").value;
    if (!id || id === heroId || !heroEntityOk(id)) return;
    heroId = id;
    if (sessions[subjectId]) sessions[subjectId].heroId = heroId;
    if (currentView === "graph") redrawGraph();
    bumpIdle();
  });
  $("person-select").addEventListener("change", (ev) => {
    if (!graph) return;
    renderPersonProfile(ev.target.value);
  });
  $("revert-published").addEventListener("click", async () => {
    if (!passphrase || !publishedBlob || !graph) return;
    const id = subjectId;
    try {
      const next = await tryDecrypt(publishedBlob, passphrase);
      if (subjectId !== id) return;
      graph = next;
      if (!graph.entities || !Array.isArray(graph.entities)) graph.entities = [];
      if (!graph.links || !Array.isArray(graph.links)) graph.links = [];
      graph.entities.forEach(normalizeEntity);
      localStorage.removeItem(SUBJECTS[id].draftKey);
      usingLocalDraft = false;
      dirty = false;
      heroId = null;
      heroId = defaultHeroId();
      selectedId = null;
      $("local-banner").hidden = true;
      rememberSession();
      renderAll();
      toast("Reverted to the published encrypted copy.");
    } catch (e) {
      toast("Could not revert.");
    }
  });
  $("modal").addEventListener("click", (ev) => { if (ev.target === $("modal")) closeModal(); });
  ["pointerdown", "keydown", "touchstart", "wheel"].forEach((ev) => document.addEventListener(ev, bumpIdle, { passive: true }));
  window.addEventListener("beforeunload", (ev) => {
    if (dirty) { ev.preventDefault(); ev.returnValue = ""; }
  });

  window.__pmSelect = (id) => selectEntity(id);
  window.__pmCy = () => cy;
  window.__pmToggleArea = (k) => toggleArea(k);
  window.__pmApplyGraph = (next) => applyUnlockedGraph(next, false);
  window.__pmSetChrome = (menuOpen) => {
    localStorage.setItem(LS_MENU, menuOpen ? "1" : "0");
    applyChrome();
  };
  window.__pmSetPanel = (open) => setPanelCollapsed(!open);
  window.__pmOpenSaving = (mode) => openSaveSettings(mode || "settings");
  window.__pmOpenDraftOffer = () => offerLocalDraft(graph, graph);

  subjectId = subjectFromHash();
  clearHash();
  loadSubject(subjectId);
})();
