/* Build a tidy Intelligence entity-link model from decrypted Research graphs.
   Runs only in the browser after unlock. Never writes plaintext to disk. */
(function (root) {
  "use strict";

  const PLACE_TYPES = {
    place: true, location: true, address: true, home: true, work: true, venue: true, city: true,
    placeaddress: true,
  };
  const STATEMENT_TYPES = {
    fact: true, note: true, conversation: true, topic: true, factnote: true, topictoraise: true,
  };
  const PIN_STORE = "rudi_research_map_pins_v1";
  const PLATE_RE = /\b([A-Z]{2}\d{2}\s?[A-Z]{3}|[A-Z]\d{1,3}\s?[A-Z]{3}|[A-Z]{3}\s?\d{1,3}[A-Z])\b/gi;
  const POSTCODE_RE = /\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/gi;
  const COLOUR_RE = /\b(black|white|silver|grey|gray|blue|red|green|yellow|gold|orange|brown|beige|purple|pink|bronze|maroon|navy|cream)\b/i;
  const MAKE_RE = /\b(ford|vauxhall|volkswagen|vw|bmw|audi|mercedes|toyota|honda|nissan|kia|hyundai|peugeot|renault|mini|land rover|jaguar|tesla|skoda|seat|fiat|volvo|mazda|suzuki|mitsubishi|lexus|citroen|dacia|mg|porsche|jeep)\b/i;
  const VEHICLE_WORD_RE = /\b(car|vehicle|van|bike|bicycle|motorbike|motorcycle|scooter|truck|hatchback|saloon|suv|estate|coupe)\b/i;

  function typeKey(t) {
    return String(t || "").trim().toLowerCase().replace(/[\s/_-]+/g, "");
  }
  function textOf(v) {
    if (v == null) return "";
    if (typeof v === "string" || typeof v === "number") return String(v).trim();
    if (Array.isArray(v)) return v.map(textOf).filter(Boolean).join("; ");
    return "";
  }
  function displayName(e) {
    if (!e) return "";
    return textOf(e.display) || textOf(e.value) || textOf(e.id);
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
  function isPhoto(key, value) {
    if (/photo/i.test(String(key || ""))) return true;
    return typeof value === "string" && /^data:image\//i.test(value.trim());
  }
  function slug(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "x";
  }
  function normPlate(value) {
    return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  }
  function prettyPlate(value) {
    const raw = normPlate(value);
    if (/^[A-Z]{2}\d{2}[A-Z]{3}$/.test(raw)) return raw.slice(0, 4) + " " + raw.slice(4);
    return raw;
  }
  function hashText(value) {
    const s = String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }
  function loadSavedPins() {
    try {
      const store = JSON.parse(localStorage.getItem(PIN_STORE) || "null") || {};
      return store.pins || {};
    } catch (e) {
      return {};
    }
  }
  function blobOf(entity) {
    const props = (entity && entity.properties) || {};
    const bits = [displayName(entity), entity && entity.notes, entity && entity.sources];
    Object.keys(props).forEach((key) => {
      if (isPhoto(key, props[key])) return;
      bits.push(textOf(props[key]));
    });
    return bits.filter(Boolean).join(" \n ");
  }
  function addressText(entity) {
    const props = (entity && entity.properties) || {};
    const street = textOf(props.address) || textOf(props.home);
    const loc = textOf(props.location);
    const town = textOf(props.city) || textOf(props.town);
    const postcode = textOf(props.postcode);
    return [street || loc, town, postcode].filter(Boolean).join(", ");
  }
  function findPlates(text) {
    const out = [];
    const seen = {};
    PLATE_RE.lastIndex = 0;
    String(text || "").replace(PLATE_RE, (m) => {
      const n = normPlate(m);
      if (n.length < 5 || n.length > 8 || seen[n]) return m;
      if (!/[A-Z]/.test(n) || !/\d/.test(n)) return m;
      seen[n] = true;
      out.push(n);
      return m;
    });
    return out;
  }
  function findPostcodes(text) {
    const out = [];
    const seen = {};
    POSTCODE_RE.lastIndex = 0;
    String(text || "").replace(POSTCODE_RE, (m) => {
      const n = m.toUpperCase().replace(/\s+/g, " ").trim();
      if (seen[n]) return m;
      seen[n] = true;
      out.push(n);
      return m;
    });
    return out;
  }
  function vehicleBits(text, props) {
    const src = String(text || "");
    const colour = textOf(props && (props.colour || props.color)) || ((src.match(COLOUR_RE) || [])[1] || "");
    const make = textOf(props && props.make) || ((src.match(MAKE_RE) || [])[1] || "");
    const model = textOf(props && (props.model || props.make_model));
    return {
      plate: textOf(props && (props.plate || props.registration || props.number_plate)),
      make: make,
      model: model,
      colour: colour,
    };
  }
  function looksLikeVehicle(entity, text) {
    const props = (entity && entity.properties) || {};
    if (textOf(props.plate || props.registration || props.number_plate)) return true;
    if (VEHICLE_WORD_RE.test([entity && entity.type, props.kind, props.category, displayName(entity), text].join(" "))) return true;
    return findPlates(text).length > 0;
  }

  function createStore(subject) {
    const entities = {};
    const links = [];
    const linkSeen = {};

    function addEntity( partial) {
      const id = partial.id;
      if (!id) return null;
      if (!entities[id]) {
        entities[id] = {
          id: id,
          type: partial.type || "mention",
          title: partial.title || id,
          fields: Object.assign({}, partial.fields || {}),
          details: partial.details || "",
          date: partial.date || "",
          source: partial.source || subject.label,
          lat: partial.lat == null ? null : partial.lat,
          lng: partial.lng == null ? null : partial.lng,
          address: partial.address || "",
          subjectId: subject.id,
          subjectLabel: subject.label,
        };
      } else {
        const cur = entities[id];
        if (partial.title && (!cur.title || cur.title === cur.id)) cur.title = partial.title;
        if (partial.details && !cur.details) cur.details = partial.details;
        if (partial.date && !cur.date) cur.date = partial.date;
        if (partial.source && !cur.source) cur.source = partial.source;
        if (partial.address && !cur.address) cur.address = partial.address;
        if (partial.lat != null && cur.lat == null) cur.lat = partial.lat;
        if (partial.lng != null && cur.lng == null) cur.lng = partial.lng;
        Object.keys(partial.fields || {}).forEach((k) => {
          if (partial.fields[k] && !cur.fields[k]) cur.fields[k] = partial.fields[k];
        });
      }
      return entities[id];
    }

    function addLink(from, to, rel, source) {
      if (!from || !to || from === to) return;
      const key = from + ">" + to + ">" + (rel || "related");
      if (linkSeen[key]) return;
      linkSeen[key] = true;
      links.push({ from: from, to: to, rel: rel || "related", source: source || subject.label });
      const reverse = to + ">" + from + ">" + (rel || "related");
      if (!linkSeen[reverse]) {
        linkSeen[reverse] = true;
        links.push({ from: to, to: from, rel: rel || "related", source: source || subject.label });
      }
    }

    return { entities: entities, links: links, addEntity: addEntity, addLink: addLink };
  }

  function modelFromGraph(subject, graph) {
    const store = createStore(subject);
    const savedPins = loadSavedPins();
    const researchById = {};
    ((graph && graph.entities) || []).forEach((e) => { if (e && e.id) researchById[e.id] = e; });

    function sid(kind, key) {
      return subject.id + ":" + kind + ":" + key;
    }

    function ensureAddress(text, coords, source, researchId) {
      const label = String(text || "").trim();
      if (!label && !(coords && validCoord(coords.lat, coords.lng))) return null;
      const norm = label.toLowerCase().replace(/\s+/g, " ");
      if (norm) {
        const existing = Object.keys(store.entities).find((id) => {
          const ent = store.entities[id];
          return ent && ent.type === "address" && String(ent.title || "").toLowerCase().replace(/\s+/g, " ") === norm;
        });
        if (existing) {
          if (coords && store.entities[existing].lat == null) {
            store.entities[existing].lat = coords.lat;
            store.entities[existing].lng = coords.lng;
          }
          return existing;
        }
      }
      const key = researchId ? ("r-" + researchId) : hashText(label || (coords.lat + "," + coords.lng));
      const id = sid("address", key);
      store.addEntity({
        id: id,
        type: "address",
        title: label || "Pinned address",
        address: label,
        lat: coords ? coords.lat : null,
        lng: coords ? coords.lng : null,
        fields: { address: label },
        source: source || subject.label,
      });
      return id;
    }

    function ensurePlace(entity, coords, source) {
      const id = sid("place", entity.id);
      const addr = addressText(entity) || displayName(entity);
      store.addEntity({
        id: id,
        type: "place",
        title: displayName(entity) || addr || "Place",
        address: addr,
        lat: coords ? coords.lat : null,
        lng: coords ? coords.lng : null,
        details: textOf(entity.notes),
        date: textOf((entity.properties || {}).date) || textOf(entity.updated),
        source: source,
        fields: {
          kind: textOf((entity.properties || {}).kind),
          category: textOf((entity.properties || {}).category),
        },
      });
      return id;
    }

    function ensureVehicleFrom(text, props, source, hintId) {
      const bits = vehicleBits(text, props || {});
      const plates = findPlates(text);
      if (bits.plate) plates.unshift(normPlate(bits.plate));
      const plate = plates[0] || "";
      if (!plate && !bits.make && !bits.model && !VEHICLE_WORD_RE.test(text || "") && !bits.colour) return null;
      const vehicleKey = plate || hintId || hashText([bits.make, bits.model, bits.colour, text].join("|"));
      const vehicleId = sid("vehicle", vehicleKey);
      const titleBits = [bits.colour, bits.make, bits.model].filter(Boolean);
      store.addEntity({
        id: vehicleId,
        type: "vehicle",
        title: titleBits.join(" ") || (plate ? prettyPlate(plate) : "Vehicle"),
        details: [bits.make && ("make: " + bits.make), bits.model && ("model: " + bits.model), bits.colour && ("colour: " + bits.colour)].filter(Boolean).join(" · "),
        source: source,
        fields: {
          plate: plate ? prettyPlate(plate) : "",
          make: bits.make,
          model: bits.model,
          colour: bits.colour,
        },
      });
      if (plate) {
        const plateId = sid("plate", plate);
        store.addEntity({
          id: plateId,
          type: "plate",
          title: prettyPlate(plate),
          source: source,
          fields: { plate: prettyPlate(plate) },
        });
        store.addLink(plateId, vehicleId, "identifies", source);
        if (bits.colour) {
          const colourId = sid("colour", slug(bits.colour));
          store.addEntity({
            id: colourId,
            type: "colour",
            title: bits.colour,
            source: source,
            fields: { colour: bits.colour },
          });
          store.addLink(vehicleId, colourId, "colour", source);
          store.addLink(plateId, colourId, "colour", source);
        }
      } else if (bits.colour) {
        const colourId = sid("colour", slug(bits.colour));
        store.addEntity({
          id: colourId,
          type: "colour",
          title: bits.colour,
          source: source,
          fields: { colour: bits.colour },
        });
        store.addLink(vehicleId, colourId, "colour", source);
      }
      return { vehicleId: vehicleId, plateId: plate ? sid("plate", plate) : "" };
    }

    function researchEntityId(entity) {
      const key = typeKey(entity.type);
      if (key === "person") return sid("person", entity.id);
      if (PLACE_TYPES[key] || key === "place") return sid("place", entity.id);
      if (STATEMENT_TYPES[key]) return sid("statement", entity.id);
      if (looksLikeVehicle(entity, blobOf(entity))) return sid("vehicle", entity.id);
      return sid("mention", entity.id);
    }

    ((graph && graph.entities) || []).forEach((entity) => {
      if (!entity || !entity.id) return;
      const props = entity.properties || {};
      const source = textOf(entity.sources) || subject.label;
      const text = blobOf(entity);
      let coords = coordsFrom(props) || coordsFrom(entity);
      const saved = savedPins[subject.id + ":" + entity.id];
      if ((!coords || !validCoord(coords.lat, coords.lng)) && saved) {
        const lat = num(saved.lat);
        const lng = num(saved.lng);
        if (validCoord(lat, lng)) coords = { lat: lat, lng: lng };
      }
      const key = typeKey(entity.type);
      const date = textOf(props.date) || textOf(props.birthday) || textOf(entity.updated);

      if (key === "person") {
        const personId = sid("person", entity.id);
        store.addEntity({
          id: personId,
          type: "person",
          title: displayName(entity) || "Person",
          details: textOf(entity.notes),
          date: date,
          source: source,
          fields: {
            relationship: textOf(props.relationship),
            nickname: textOf(props.nickname),
          },
        });
        const addr = addressText(entity);
        if (addr || coords) {
          const addressId = ensureAddress(addr, coords, source, entity.id + "-home");
          if (addressId) store.addLink(personId, addressId, "lives_at", source);
        }
        if (source && source !== subject.label) {
          const mentionId = sid("mention", "name-" + entity.id);
          store.addEntity({
            id: mentionId,
            type: "mention",
            title: "Name source",
            details: source,
            source: source,
            fields: { name: displayName(entity) },
          });
          store.addLink(personId, mentionId, "name_source", source);
        }
      } else if (PLACE_TYPES[key] || key === "place") {
        const placeId = ensurePlace(entity, coords, source);
        const addr = addressText(entity);
        if (addr || coords) {
          const addressId = ensureAddress(addr || displayName(entity), coords, source, entity.id);
          if (addressId) store.addLink(placeId, addressId, "at_address", source);
        }
      } else if (STATEMENT_TYPES[key]) {
        store.addEntity({
          id: sid("statement", entity.id),
          type: "statement",
          title: displayName(entity) || "Statement",
          details: textOf(entity.notes) || displayName(entity),
          date: date,
          source: source,
          fields: { kind: entity.type || "Fact" },
        });
      } else {
        store.addEntity({
          id: researchEntityId(entity),
          type: key === "pet" ? "pet" : (key === "organisation" || key === "organization" ? "organisation" : (key === "event" || key === "keyevent" ? "event" : "mention")),
          title: displayName(entity) || entity.type || "Mention",
          details: textOf(entity.notes),
          date: date,
          source: source,
          address: addressText(entity),
          lat: coords ? coords.lat : null,
          lng: coords ? coords.lng : null,
        });
      }

      const ownerId = researchEntityId(entity);
      const vehicle = looksLikeVehicle(entity, text) ? ensureVehicleFrom(text, props, source, entity.id) : null;
      if (vehicle) {
        store.addLink(ownerId, vehicle.vehicleId, "vehicle", source);
        if (vehicle.plateId) store.addLink(ownerId, vehicle.plateId, "plate", source);
        const addr = addressText(entity);
        if (addr || coords) {
          const addressId = ensureAddress(addr, coords, source, entity.id + "-vehicle");
          if (addressId) store.addLink(vehicle.vehicleId, addressId, "seen_at", source);
        }
      }

      findPostcodes(text).forEach((pc) => {
        const addressId = ensureAddress(pc, null, source, "");
        if (addressId) store.addLink(ownerId, addressId, "mentions_address", source);
      });
    });

    ((graph && graph.links) || []).forEach((link) => {
      if (!link || !researchById[link.from] || !researchById[link.to]) return;
      const fromEnt = researchById[link.from];
      const toEnt = researchById[link.to];
      const fromId = researchEntityId(fromEnt);
      const toId = researchEntityId(toEnt);
      const rel = textOf(link.label) || "related";
      const source = textOf(fromEnt.sources) || textOf(toEnt.sources) || subject.label;
      store.addLink(fromId, toId, rel, source);

      const fromKey = typeKey(fromEnt.type);
      const toKey = typeKey(toEnt.type);
      if (fromKey === "person" && (PLACE_TYPES[toKey] || toKey === "place")) {
        const addressId = sid("address", toEnt.id);
        if (store.entities[addressId]) store.addLink(fromId, addressId, rel === "related" ? "lives_at" : rel, source);
      }
      if (toKey === "person" && (PLACE_TYPES[fromKey] || fromKey === "place")) {
        const addressId = sid("address", fromEnt.id);
        if (store.entities[addressId]) store.addLink(toId, addressId, rel === "related" ? "lives_at" : rel, source);
      }
      if (STATEMENT_TYPES[fromKey] && toKey === "person") {
        store.addLink(toId, fromId, "mentioned_in", source);
      }
      if (STATEMENT_TYPES[toKey] && fromKey === "person") {
        store.addLink(fromId, toId, "mentioned_in", source);
      }
    });

    Object.keys(store.entities).forEach((id) => {
      const ent = store.entities[id];
      if (ent.type !== "statement" && ent.type !== "mention") return;
      const text = [ent.title, ent.details].join(" ");
      const vehicle = looksLikeVehicle(null, text) ? ensureVehicleFrom(text, {}, ent.source, id) : null;
      if (vehicle) {
        store.addLink(id, vehicle.vehicleId, "mentions_vehicle", ent.source);
        if (vehicle.plateId) store.addLink(id, vehicle.plateId, "mentions_plate", ent.source);
      }
    });

    return {
      subjectId: subject.id,
      entities: store.entities,
      links: store.links,
    };
  }

  function mergeModels(models) {
    const entities = {};
    const links = [];
    (models || []).forEach((model) => {
      Object.keys((model && model.entities) || {}).forEach((id) => {
        entities[id] = model.entities[id];
      });
      ((model && model.links) || []).forEach((link) => links.push(link));
    });
    return { entities: entities, links: links };
  }

  function linkedIds(model, id) {
    const out = [];
    const seen = {};
    ((model && model.links) || []).forEach((link) => {
      if (!link || link.from !== id || seen[link.to]) return;
      seen[link.to] = true;
      out.push(link.to);
    });
    return out;
  }

  function toRows(model) {
    return Object.keys((model && model.entities) || {}).map((id) => {
      const e = model.entities[id];
      const fields = e.fields || {};
      const detailBits = [e.details];
      ["plate", "make", "model", "colour", "relationship", "nickname", "kind"].forEach((k) => {
        if (fields[k]) detailBits.push(k + ": " + fields[k]);
      });
      return {
        id: e.id,
        title: e.title,
        category: e.type,
        address: e.address || fields.address || "",
        lat: e.lat == null ? "" : String(e.lat),
        lng: e.lng == null ? "" : String(e.lng),
        linked_to: linkedIds(model, e.id).join(";"),
        details: detailBits.filter(Boolean).join(" · "),
        date: e.date || "",
        source: e.source || "",
        plate: fields.plate || "",
        make: fields.make || "",
        model: fields.model || "",
        colour: fields.colour || "",
      };
    });
  }

  function modelFromUnlocked(graphsBySubject, subjects) {
    const models = [];
    (subjects || []).forEach((subject) => {
      const graph = graphsBySubject && graphsBySubject[subject.id];
      if (!graph) return;
      models.push(modelFromGraph(subject, graph));
    });
    return mergeModels(models);
  }

  function rowsFromUnlocked(graphsBySubject, subjects) {
    return toRows(modelFromUnlocked(graphsBySubject, subjects));
  }

  root.IntelligenceFromResearch = {
    modelFromGraph: modelFromGraph,
    modelFromUnlocked: modelFromUnlocked,
    rowsFromUnlocked: rowsFromUnlocked,
    toRows: toRows,
    validCoord: validCoord,
  };
})(typeof window !== "undefined" ? window : globalThis);
