/* Thin pins, cluster fit, connector callouts. Pin clicks never move the map. */
(function (root) {
  "use strict";

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
  const reduced = () => {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (e) { return false; }
  };

  function create(opts) {
    const map = opts.map;
    const host = opts.host || document.body;
    const onAction = opts.onAction || function () {};
    let items = [];
    let markers = [];
    let selectedId = null;
    let expanded = {};
    let spider = null;
    let raf = 0;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = "connectors";
    svg.setAttribute("aria-hidden", "true");
    host.appendChild(svg);

    const box = document.createElement("aside");
    box.className = "callout";
    box.id = "info-card";
    box.hidden = true;
    box.setAttribute("aria-labelledby", "card-title");
    box.innerHTML = '<button type="button" class="callout-close" id="btn-close-card" aria-label="Close location card">×</button><div id="card-body"></div>';
    host.appendChild(box);

    function itemById(id) {
      return items.find((x) => x.id === id) || null;
    }

    function clearMarkers() {
      markers.forEach((m) => { try { m.remove(); } catch (e) {} });
      markers = [];
    }

    function clusterItems(list, zoom) {
      if (zoom >= 12.4) {
        return list.map((item) => ({ type: "pin", item: item, lat: item.lat, lng: item.lng }));
      }
      const cell = zoom < 3 ? 16 : zoom < 5 ? 8 : zoom < 7.5 ? 3.2 : zoom < 9.5 ? 1.1 : zoom < 11.2 ? 0.28 : 0.08;
      const buckets = {};
      list.forEach((item) => {
        const key = Math.round(item.lat / cell) + ":" + Math.round(item.lng / cell);
        if (!buckets[key]) buckets[key] = [];
        buckets[key].push(item);
      });
      return Object.keys(buckets).map((key) => {
        const group = buckets[key];
        if (group.length === 1) {
          return { type: "pin", item: group[0], lat: group[0].lat, lng: group[0].lng };
        }
        const lat = group.reduce((s, x) => s + x.lat, 0) / group.length;
        const lng = group.reduce((s, x) => s + x.lng, 0) / group.length;
        return { type: "cluster", key: key, group: group, lat: lat, lng: lng };
      });
    }

    function pixelDist(a, b) {
      const pa = map.project([a.lng, a.lat]);
      const pb = map.project([b.lng, b.lat]);
      const dx = pa.x - pb.x;
      const dy = pa.y - pb.y;
      return Math.sqrt(dx * dx + dy * dy);
    }

    function needsSpider(group) {
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          if (pixelDist(group[i], group[j]) < 28) return true;
        }
      }
      return false;
    }

    function spiderPositions(group) {
      const n = group.length;
      const radius = Math.max(34, 16 + n * 5);
      const origin = map.project([
        group.reduce((s, x) => s + x.lng, 0) / n,
        group.reduce((s, x) => s + x.lat, 0) / n,
      ]);
      return group.map((item, i) => {
        const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
        const pt = { x: origin.x + Math.cos(angle) * radius, y: origin.y + Math.sin(angle) * radius };
        const ll = map.unproject(pt);
        return { item: item, lat: ll.lat, lng: ll.lng, realLat: item.lat, realLng: item.lng };
      });
    }

    function fitCluster(group) {
      if (!group || !group.length) return;
      if (group.length === 1) return;
      const bounds = new maplibregl.LngLatBounds();
      group.forEach((item) => bounds.extend([item.lng, item.lat]));
      const sw = bounds.getSouthWest();
      const ne = bounds.getNorthEast();
      const tiny = Math.abs(sw.lat - ne.lat) < 0.00008 && Math.abs(sw.lng - ne.lng) < 0.00008;
      spider = { ids: group.map((g) => g.id) };
      if (tiny) {
        map.easeTo({
          center: bounds.getCenter(),
          zoom: Math.max(map.getZoom(), 15.2),
          duration: reduced() ? 0 : 650,
          essential: true,
        });
        return;
      }
      map.fitBounds(bounds, {
        padding: fitPadding(),
        maxZoom: 16.2,
        duration: reduced() ? 0 : 700,
        essential: true,
      });
    }

    function addMarker(el, lng, lat, anchor, itemId) {
      if (itemId) el.dataset.itemId = itemId;
      const marker = new maplibregl.Marker({ element: el, anchor: anchor || "center" })
        .setLngLat([lng, lat])
        .addTo(map);
      markers.push(marker);
      return marker;
    }

    function renderMarkers() {
      if (!map) return;
      clearMarkers();
      const zoom = map.getZoom();
      const clustered = clusterItems(items, zoom);
      const spiderIds = spider && spider.ids ? spider.ids : null;
      const singles = [];
      clustered.forEach((entry) => {
        if (entry.type === "cluster") {
          const spiderMatch = spiderIds && entry.group.every((g) => spiderIds.indexOf(g.id) !== -1) && entry.group.length === spiderIds.length;
          if (spiderMatch || (spiderIds && entry.group.every((g) => spiderIds.indexOf(g.id) !== -1))) {
            entry.group.forEach((item) => singles.push(item));
            return;
          }
          const el = document.createElement("button");
          el.type = "button";
          el.className = "cluster";
          el.textContent = String(entry.group.length);
          el.setAttribute("aria-label", entry.group.length + " places");
          el.addEventListener("click", (ev) => {
            ev.stopPropagation();
            close();
            fitCluster(entry.group);
          });
          addMarker(el, entry.lng, entry.lat, "center");
          return;
        }
        singles.push(entry.item);
      });
      explodeOverlaps(singles).forEach((dot) => drawPin(dot.item, dot.lng, dot.lat));
      if (spiderIds) {
        const still = items.filter((item) => spiderIds.indexOf(item.id) !== -1);
        const shown = markers.length;
        if (still.length && clustered.every((entry) => entry.type === "pin" || (entry.group && entry.group.every((g) => spiderIds.indexOf(g.id) === -1)))) {
          /* already drawn as pins */
        }
        void shown;
      }
      layoutCallout();
    }

    function explodeOverlaps(list) {
      const used = {};
      const out = [];
      const cell = 30;
      const buckets = {};
      const projected = list.map((item) => {
        const pt = map.project([item.lng, item.lat]);
        return { item: item, x: pt.x, y: pt.y };
      });
      projected.forEach((dot, i) => {
        const key = Math.round(dot.x / cell) + ":" + Math.round(dot.y / cell);
        if (!buckets[key]) buckets[key] = [];
        buckets[key].push(i);
      });
      function nearby(i) {
        const dot = projected[i];
        const cx = Math.round(dot.x / cell);
        const cy = Math.round(dot.y / cell);
        const hits = [];
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const group = buckets[(cx + dx) + ":" + (cy + dy)] || [];
            group.forEach((j) => hits.push(j));
          }
        }
        return hits;
      }
      projected.forEach((dot, i) => {
        if (used[dot.item.id]) return;
        const group = [dot.item];
        used[dot.item.id] = true;
        nearby(i).forEach((j) => {
          if (j === i) return;
          const other = projected[j].item;
          if (used[other.id]) return;
          if (pixelDist(dot.item, other) < 30) {
            group.push(other);
            used[other.id] = true;
          }
        });
        if (group.length > 1 && needsSpider(group)) {
          spiderPositions(group).forEach((spiderDot) => out.push(spiderDot));
        } else {
          group.forEach((one) => out.push({ item: one, lat: one.lat, lng: one.lng }));
        }
      });
      return out;
    }

    function drawPin(item, lng, lat) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "pin" + (item.custom ? " custom" : "") + (item.kind === "intelligence" ? " intel" : "");
      el.style.setProperty("--c", item.color || "#5ce1c5");
      el.title = item.title;
      el.setAttribute("aria-label", item.title);
      el.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        open(item.id);
      });
      addMarker(el, lng, lat, "center", item.id);
    }

    function linkedHtml(nodes, path) {
      if (!nodes || !nodes.length) return "";
      return nodes.map((node, idx) => {
        const key = path + "/" + (node.id || idx);
        const openNow = !!expanded[key];
        let body = "";
        if (openNow) {
          const nested = linkedHtml(node.linked, key);
          const rows = [
            ["Category", node.category],
            ["Address", node.address],
            ["Plate", node.plate],
            ["Make", node.make],
            ["Model", node.model],
            ["Colour", node.colour],
            ["Date", node.date],
            ["Source", node.source],
          ].filter((r) => r[1]).map((r) =>
            '<div class="kv"><div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + "</div></div>"
          ).join("");
          body = "<strong>" + esc(node.title || node.label || "") + "</strong>" +
            (node.details ? '<p class="notes">' + esc(node.details) + "</p>" : "") +
            rows + nested;
        }
        return (
          '<button type="button" class="linked-btn" data-expand="' + esc(key) + '" aria-expanded="' + (openNow ? "true" : "false") + '">' +
            esc(node.label || node.title || "Linked") +
          "</button>" +
          '<div class="linked-body" data-body="' + esc(key) + '"' + (openNow ? "" : " hidden") + ">" + body + "</div>"
        );
      }).join("");
    }

    function fillCard(item) {
      const body = box.querySelector("#card-body");
      const rows = [
        ["Address", item.address],
        ["Town", item.town],
        ["Postcode", item.postcode],
        ["Plate", item.plate],
        ["Make", item.make],
        ["Model", item.model],
        ["Colour", item.colour],
        ["Role", item.role],
        ["Tab", item.subjectLabel],
        ["Date", item.date],
        ["Source", item.source || item.sources],
      ].filter((r) => r[1]).map((r) =>
        '<div class="kv"><div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + "</div></div>"
      ).join("");
      const people = (item.people || []).map((p) =>
        '<span class="type-pill" style="color:' + esc(item.color || "") + '">' + esc(p.name) +
        (p.role ? " · " + esc(p.role) : "") +
        (item.subjectId ? ' · <a class="research-link" href="../research/#' + esc(item.subjectId) + '">Open in Research</a>' : "") +
        "</span>"
      ).join(" ");
      body.innerHTML =
        '<div class="kicker-row"><span class="type-pill">' + esc(item.category || "") + "</span>" +
        (item.subjectLabel ? '<span class="type-pill" style="color:' + esc(item.color || "") + '">' + esc(item.subjectLabel) + "</span>" : "") +
        "</div>" +
        '<h2 class="title" id="card-title">' + esc(item.title) + "</h2>" +
        (item.details || item.notes ? '<p class="notes">' + esc(item.details || item.notes) + "</p>" : "") +
        rows +
        (people ? '<div class="sec">Linked people</div><div class="kicker-row">' + people + "</div>" : "") +
        ((item.linked && item.linked.length) ? '<div class="sec">Linked</div>' + linkedHtml(item.linked, item.id) : "") +
        (item.factsHtml || "") +
        '<div class="actions">' +
          (item.canMove ? '<button type="button" class="iconish" data-move="' + esc(item.id) + '">Move pin</button>' : "") +
          (item.custom ? '<button type="button" class="iconish" data-delete="' + esc(item.id) + '">Delete custom pin</button>' : "") +
        "</div>";
    }

    function fitPadding() {
      const pad = { top: 96, bottom: 72, left: 48, right: 48 };
      const list = document.getElementById("intel-list");
      if (list && !list.hidden) {
        const rect = list.getBoundingClientRect();
        if (rect.top > window.innerHeight * 0.45) pad.bottom = Math.max(pad.bottom, Math.round(window.innerHeight - rect.top + 16));
        else pad.left = Math.max(pad.left, Math.round(rect.right + 12));
      }
      const chrome = document.querySelector(".chrome");
      if (chrome) pad.top = Math.max(pad.top, Math.round(chrome.getBoundingClientRect().bottom + 12));
      return pad;
    }

    function occludedBottom() {
      let bottom = window.innerHeight;
      ["intel-list", "unpinned"].forEach((id) => {
        const el = document.getElementById(id);
        if (!el || el.hidden) return;
        const rect = el.getBoundingClientRect();
        if (rect.height && rect.top > window.innerHeight * 0.4) bottom = Math.min(bottom, rect.top);
      });
      return bottom;
    }

    function pinPoint(item) {
      const marker = markers.find((m) => m.getElement() && m.getElement().dataset.itemId === item.id);
      if (marker) {
        const ll = marker.getLngLat();
        return map.project([ll.lng, ll.lat]);
      }
      return map.project([item.lng, item.lat]);
    }

    function layoutCallout() {
      svg.innerHTML = "";
      if (!selectedId || box.hidden) return;
      const item = itemById(selectedId);
      if (!item) return;
      const pin = pinPoint(item);
      const mapRect = map.getContainer().getBoundingClientRect();
      const hostRect = host.getBoundingClientRect();
      const pad = 10;
      box.style.visibility = "hidden";
      box.hidden = false;
      const bw = box.offsetWidth;
      const bh = box.offsetHeight;
      const viewW = hostRect.width;
      const viewH = Math.min(hostRect.height, occludedBottom() - hostRect.top);
      const pinX = pin.x + (mapRect.left - hostRect.left);
      const pinY = pin.y + (mapRect.top - hostRect.top);
      const gap = 40;
      const candidates = [
        { x: pinX + gap, y: pinY - bh / 2 },
        { x: pinX - bw - gap, y: pinY - bh / 2 },
        { x: pinX - bw / 2, y: pinY - bh - gap },
        { x: pinX - bw / 2, y: pinY + gap },
      ];
      function coversPin(c) {
        return pinX >= c.x - 8 && pinX <= c.x + bw + 8 && pinY >= c.y - 8 && pinY <= c.y + bh + 8;
      }
      function fits(c) {
        return c.x >= pad && c.y >= pad && c.x + bw <= viewW - pad && c.y + bh <= viewH - pad && !coversPin(c);
      }
      let chosen = candidates.find(fits) || candidates[0];
      if (!fits(chosen)) {
        chosen = {
          x: Math.max(pad, Math.min(pinX + gap, viewW - bw - pad)),
          y: Math.max(pad, Math.min(pinY - bh - gap, viewH - bh - pad)),
        };
        if (coversPin(chosen)) {
          chosen.y = Math.max(pad, Math.min(pinY + gap, viewH - bh - pad));
        }
        if (coversPin(chosen)) {
          chosen.x = Math.max(pad, Math.min(pinX - bw - gap, viewW - bw - pad));
          chosen.y = Math.max(pad, Math.min(pinY - bh / 2, viewH - bh - pad));
        }
      }
      box.style.left = chosen.x + "px";
      box.style.top = chosen.y + "px";
      box.style.right = "auto";
      box.style.bottom = "auto";
      box.style.visibility = "visible";
      svg.setAttribute("width", String(Math.round(hostRect.width)));
      svg.setAttribute("height", String(Math.round(hostRect.height)));

      const boxCx = chosen.x + bw / 2;
      const boxCy = chosen.y + bh / 2;
      let tx = boxCx;
      let ty = boxCy;
      if (pinX < chosen.x) tx = chosen.x;
      else if (pinX > chosen.x + bw) tx = chosen.x + bw;
      else tx = Math.max(chosen.x, Math.min(pinX, chosen.x + bw));
      if (pinY < chosen.y) ty = chosen.y;
      else if (pinY > chosen.y + bh) ty = chosen.y + bh;
      else ty = Math.max(chosen.y, Math.min(pinY, chosen.y + bh));
      if (pinX >= chosen.x && pinX <= chosen.x + bw && pinY >= chosen.y && pinY <= chosen.y + bh) {
        tx = boxCx;
        ty = chosen.y;
      }
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", String(pinX));
      line.setAttribute("y1", String(pinY));
      line.setAttribute("x2", String(tx));
      line.setAttribute("y2", String(ty));
      svg.appendChild(line);
    }

    function scheduleLayout() {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { raf = 0; layoutCallout(); });
    }

    function open(id) {
      const item = itemById(id);
      if (!item) return;
      selectedId = id;
      fillCard(item);
      box.hidden = false;
      layoutCallout();
      if (opts.onOpen) opts.onOpen(item);
    }

    function close() {
      selectedId = null;
      box.hidden = true;
      svg.innerHTML = "";
      if (opts.onClose) opts.onClose();
    }

    box.querySelector("#btn-close-card").addEventListener("click", close);
    box.addEventListener("click", (ev) => {
      const expand = ev.target.closest("[data-expand]");
      if (expand) {
        const key = expand.getAttribute("data-expand");
        expanded[key] = !expanded[key];
        const item = itemById(selectedId);
        if (item) fillCard(item);
        layoutCallout();
        return;
      }
      const move = ev.target.closest("[data-move]");
      const del = ev.target.closest("[data-delete]");
      if (move) onAction("move", move.getAttribute("data-move"));
      if (del) onAction("delete", del.getAttribute("data-delete"));
    });

    map.on("move", scheduleLayout);
    map.on("zoom", scheduleLayout);
    map.on("moveend", scheduleLayout);
    map.on("zoomend", renderMarkers);
    map.on("resize", renderMarkers);

    return {
      setItems: function (next) {
        items = (next || []).filter((item) => item && item.lat != null && item.lng != null);
        if (selectedId && !itemById(selectedId)) close();
        else if (selectedId) {
          const item = itemById(selectedId);
          if (item) fillCard(item);
        }
        renderMarkers();
      },
      open: open,
      close: close,
      selected: function () { return selectedId; },
      refresh: renderMarkers,
      destroy: function () {
        clearMarkers();
        close();
        svg.remove();
        box.remove();
      },
    };
  }

  root.RudiMapOverlay = { create: create };
})(window);
