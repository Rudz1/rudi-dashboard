/* Intelligence row helpers. Shared by the Intelligence tab and the Map overlay.
   Default loading does not fetch a sample CSV or a public Google Sheet. */
(function (root) {
  "use strict";

  const COLS = ["id", "title", "category", "address", "lat", "lng", "linked_to", "details", "date", "source", "plate", "make", "model", "colour"];

  function splitCsvLine(line) {
    const out = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i += 1; }
          else quoted = false;
        } else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function parseCsv(text) {
    const raw = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lines = raw.split("\n").filter((line) => line.trim() !== "");
    if (!lines.length) return [];
    const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = splitCsvLine(lines[i]);
      const row = {};
      headers.forEach((h, idx) => { row[h] = (cells[idx] == null ? "" : String(cells[idx])).trim(); });
      if (!row.id && !row.title) continue;
      rows.push(row);
    }
    return rows;
  }

  function num(v) {
    if (v == null || v === "") return null;
    const n = parseFloat(String(v).trim());
    return Number.isFinite(n) ? n : null;
  }

  function validCoord(lat, lng) {
    return lat != null && lng != null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  }

  function splitLinks(value) {
    return String(value || "").split(/[;,]/).map((s) => s.trim()).filter(Boolean);
  }

  function colorFor(category) {
    const key = String(category || "").toLowerCase();
    if (key === "person") return "#ff8fa3";
    if (key === "vehicle" || key === "plate") return "#f5c451";
    if (key === "colour") return "#ffa94d";
    if (key === "object" || key === "mention") return "#b9a4ff";
    if (key === "note" || key === "statement") return "#a9d3d0";
    if (key === "place" || key === "address") return "#5ce1c5";
    if (key === "pet") return "#ffa94d";
    if (key === "organisation") return "#f08cf0";
    if (key === "event") return "#d4e157";
    return "#6cc7ff";
  }

  function toEntities(rows) {
    const byId = {};
    (rows || []).forEach((row) => {
      const id = String(row.id || "").trim();
      if (!id) return;
      const lat = num(row.lat);
      const lng = num(row.lng);
      byId[id] = {
        id: id,
        title: row.title || id,
        category: row.category || "",
        address: row.address || "",
        lat: lat,
        lng: lng,
        linkedIds: splitLinks(row.linked_to),
        details: row.details || "",
        date: row.date || "",
        source: row.source || "",
        plate: row.plate || "",
        make: row.make || "",
        model: row.model || "",
        colour: row.colour || row.color || "",
        color: colorFor(row.category),
      };
    });
    return byId;
  }

  const NEST_MAX_DEPTH = 3;
  const NEST_MAX_NODES = 48;

  function nestLinked(entity, byId, seen, depth, budget) {
    const trail = seen || {};
    const level = depth || 0;
    const left = budget || { n: NEST_MAX_NODES };
    if (!entity || trail[entity.id] || level >= NEST_MAX_DEPTH || left.n <= 0) return [];
    trail[entity.id] = true;
    const out = [];
    const ids = entity.linkedIds || [];
    for (let i = 0; i < ids.length; i++) {
      if (left.n <= 0) break;
      const id = ids[i];
      if (trail[id]) continue;
      const child = byId[id];
      left.n -= 1;
      if (!child) {
        out.push({ id: id, label: id, title: id, category: "", details: "Linked id is not in the unlocked data.", linked: [] });
        continue;
      }
      out.push({
        id: child.id,
        label: child.title,
        title: child.title,
        category: child.category,
        address: child.address,
        details: child.details,
        date: child.date,
        source: child.source,
        plate: child.plate,
        make: child.make,
        model: child.model,
        colour: child.colour,
        lat: child.lat,
        lng: child.lng,
        color: child.color,
        linked: nestLinked(child, byId, trail, level + 1, left),
      });
    }
    return out;
  }

  function toMapItems(byId) {
    return Object.keys(byId).map((id) => byId[id]).filter((e) => validCoord(e.lat, e.lng)).map((e) => ({
      id: "intel:" + e.id,
      sourceId: e.id,
      kind: "intelligence",
      title: e.title,
      category: e.category || "Intelligence",
      address: e.address,
      details: e.details,
      date: e.date,
      source: e.source,
      plate: e.plate,
      make: e.make,
      model: e.model,
      colour: e.colour,
      color: e.color,
      lat: e.lat,
      lng: e.lng,
      linked: nestLinked(e, byId),
    }));
  }

  function toListItems(byId) {
    return Object.keys(byId).map((id) => {
      const e = byId[id];
      return Object.assign({}, e, { linked: nestLinked(e, byId), pinned: validCoord(e.lat, e.lng) });
    });
  }

  async function loadRows() {
    return { rows: [], source: "locked", url: "" };
  }

  root.IntelligenceCsv = {
    COLS: COLS,
    parseCsv: parseCsv,
    toEntities: toEntities,
    toMapItems: toMapItems,
    toListItems: toListItems,
    loadRows: loadRows,
    validCoord: validCoord,
    nestLinked: nestLinked,
  };
})(typeof window !== "undefined" ? window : globalThis);
