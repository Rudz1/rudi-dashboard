/* Intelligence CSV parser. Shared by the Intelligence tab and the Map overlay. */
(function (root) {
  "use strict";

  const COLS = ["id", "title", "category", "address", "lat", "lng", "linked_to", "details", "date", "source"];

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
    if (key === "vehicle") return "#f5c451";
    if (key === "object") return "#b9a4ff";
    if (key === "note") return "#a9d3d0";
    if (key === "place") return "#5ce1c5";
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
        color: colorFor(row.category),
      };
    });
    return byId;
  }

  function nestLinked(entity, byId, seen) {
    const trail = seen || {};
    if (!entity || trail[entity.id]) return [];
    trail[entity.id] = true;
    return (entity.linkedIds || []).map((id) => {
      const child = byId[id];
      if (!child) {
        return { id: id, label: id, title: id, category: "", details: "Linked id is not in the sheet.", linked: [] };
      }
      return {
        id: child.id,
        label: child.title,
        title: child.title,
        category: child.category,
        address: child.address,
        details: child.details,
        date: child.date,
        source: child.source,
        lat: child.lat,
        lng: child.lng,
        color: child.color,
        linked: nestLinked(child, byId, Object.assign({}, trail)),
      };
    });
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

  async function loadRows(opts) {
    const cfg = (root.INTELLIGENCE_CONFIG || {});
    const csvUrl = String((opts && opts.csvUrl) || cfg.csvUrl || "").trim();
    const samplePath = (opts && opts.sampleCsv) || cfg.sampleCsv || "sample.csv";
    const base = (opts && opts.base) || "";
    async function fetchText(url) {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not read " + url);
      return res.text();
    }
    if (csvUrl) {
      try {
        const text = await fetchText(csvUrl);
        return { rows: parseCsv(text), source: "sheet", url: csvUrl };
      } catch (e) {
        const text = await fetchText(base + samplePath);
        return { rows: parseCsv(text), source: "sample-fallback", url: samplePath, error: (e && e.message) || "Sheet fetch failed." };
      }
    }
    const text = await fetchText(base + samplePath);
    return { rows: parseCsv(text), source: "sample", url: samplePath };
  }

  root.IntelligenceCsv = {
    COLS: COLS,
    parseCsv: parseCsv,
    toEntities: toEntities,
    toMapItems: toMapItems,
    toListItems: toListItems,
    loadRows: loadRows,
    validCoord: validCoord,
  };
})(window);
