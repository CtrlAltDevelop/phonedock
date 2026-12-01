/* PhoneDock settings/editor. Sidebar tabs, device cards with approve/remove,
   a per-device layout editor with a preview scaled to the device's reported
   screen, and shared general settings. */
(function () {
  "use strict";

  function $(sel) { return document.querySelector(sel); }
  function api(path, opts) {
    return fetch(path, opts).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.status === 204 ? null : r.json();
    });
  }
  function esc(s) { var d = document.createElement("div"); d.textContent = s; return d.innerHTML; }
  function uuid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0, v = c === "x" ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  // -- tab navigation ----------------------------------------------------
  function showTab(name) {
    document.querySelectorAll("nav a").forEach(function (a) {
      a.classList.toggle("on", a.dataset.target === name);
    });
    document.querySelectorAll("main > section").forEach(function (s) {
      s.classList.toggle("on", s.id === name);
    });
  }
  document.addEventListener("click", function (e) {
    var link = e.target.closest("[data-target]");
    if (link) {
      e.preventDefault();
      showTab(link.dataset.target);
      history.replaceState(null, "", "#" + link.dataset.target);
    }
  });
  if (location.hash) showTab(location.hash.slice(1));

  // -- devices -----------------------------------------------------------
  var devicesList = $("#devices-list");
  var noDevices = $("#no-devices");
  var connPill = $("#conn-pill");
  var connText = $("#conn-text");

  function loadDevices() {
    api("/api/devices").then(function (list) {
      devicesList.innerHTML = "";
      noDevices.hidden = list.length > 0;
      var online = 0;
      list.forEach(function (d) {
        if (d.online) online++;
        devicesList.appendChild(deviceCard(d));
      });
      connText.textContent = list.length + " device" + (list.length === 1 ? "" : "s") +
        (online ? " · " + online + " online" : "");
      connPill.classList.toggle("on", online > 0);
    }).catch(function () {});
  }

  function deviceCard(d) {
    var card = document.createElement("div");
    card.className = "card device";
    var m = d.metrics || {};
    var size = m.w ? (m.w + "×" + m.h + "px · " + (m.orientation || "") + " · DPR " + (m.dpr || 1)) : "size not reported";

    var dot = el("span", "dot" + (d.online ? " online" : ""));
    var info = el("div");
    info.innerHTML = '<div class="name">' + esc(d.name) + "</div>" +
      '<div class="meta">' + size + "</div>";
    var badge = el("span", "badge" + (d.approved ? "" : " pending"), d.approved ? "approved" : "pending");
    var spacer = el("div", "spacer");

    card.appendChild(dot);
    card.appendChild(info);
    card.appendChild(badge);
    card.appendChild(spacer);

    card.appendChild(button("Edit layout", "btn sm", function () { selectDevice(d); }));
    if (!d.approved) {
      card.appendChild(button("Approve", "btn sm ok", function () {
        api("/api/devices/" + d.id + "/approve", { method: "POST" }).then(loadDevices);
      }));
    }
    card.appendChild(button("Remove", "btn sm danger", function () {
      if (confirm("Remove " + d.name + "?")) {
        api("/api/devices/" + d.id, { method: "DELETE" }).then(function () {
          if (current && current.id === d.id) { current = null; showEditorEmpty(); }
          loadDevices();
        });
      }
    }));
    return card;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(label, cls, fn) { var b = el("button", cls, label); b.onclick = fn; return b; }

  // -- layout editor -----------------------------------------------------
  var current = null, layout = null, activePage = 0, selectedWidget = null, dirty = false;
  var editor = $("#editor"), layoutEmpty = $("#layout-empty");
  var editorTitle = $("#editor-title"), editorMeta = $("#editor-meta");
  var editGrid = $("#edit-grid"), pageTabs = $("#page-tabs");
  var previewFrame = $("#preview-frame"), previewReady = false;
  var colsInput = $("#cols"), rowsInput = $("#rows"), saveBtn = $("#save-btn");
  var delWidgetBtn = $("#del-widget-btn");
  var CAT = window.PHONEDOCK_WIDGETS;
  var wcPanel = $("#widget-config"), wcTitle = $("#wc-title"), wcFields = $("#wc-fields");

  // Build the add-widget picker, grouped by category, from the catalog.
  (function buildPicker() {
    var sel = $("#add-type");
    CAT.categories.forEach(function (cat) {
      var og = document.createElement("optgroup");
      og.label = cat;
      CAT.list.filter(function (w) { return w.cat === cat; }).forEach(function (w) {
        var o = document.createElement("option");
        o.value = w.type; o.textContent = w.label;
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
  })();

  function showEditorEmpty() { editor.hidden = true; layoutEmpty.hidden = false; }
  function markDirty() { dirty = true; saveBtn.disabled = false; }
  function currentPage() { return layout.pages[activePage]; }

  window.addEventListener("message", function (ev) {
    if (ev.data && ev.data.type === "preview-ready") { previewReady = true; pushPreview(); }
  });

  function pushPreview() {
    if (!previewReady || !layout) return;
    previewFrame.contentWindow.postMessage(
      { type: "layout", layout: layout, activePage: activePage }, "*");
  }

  function selectDevice(d) {
    current = d;
    showTab("layout");
    history.replaceState(null, "", "#layout");
    api("/api/devices/" + d.id + "/layout").then(function (res) {
      layout = res.layout;
      activePage = 0;
      selectedWidget = null;
      dirty = false;
      saveBtn.disabled = true;
      layoutEmpty.hidden = true;
      editor.hidden = false;
      editorTitle.textContent = d.name;
      var m = res.metrics || {};
      editorMeta.textContent = m.w
        ? ("Screen " + m.w + "×" + m.h + "px · " + (m.orientation || "") + " · DPR " + (m.dpr || 1))
        : "Screen size not reported yet";
      colsInput.value = layout.cols;
      rowsInput.value = layout.rows;
      previewReady = false;
      previewFrame.src = "/panel/?preview=1";
      renderAll();
    });
  }

  function renderAll() {
    renderPageTabs();
    renderEditGrid();
    pushPreview();
  }

  // -- pages -------------------------------------------------------------
  function renderPageTabs() {
    pageTabs.innerHTML = "";
    layout.pages.forEach(function (p, i) {
      var tab = el("button", "page-tab" + (i === activePage ? " on" : ""), p.name);
      tab.onclick = function () {
        activePage = i; selectedWidget = null;
        renderAll();
      };
      tab.ondblclick = function () {
        var name = prompt("Page name", p.name);
        if (name != null) { p.name = name.slice(0, 40) || p.name; markDirty(); renderAll(); }
      };
      pageTabs.appendChild(tab);
    });
    pageTabs.appendChild(button("+ Page", "btn sm", function () {
      layout.pages.push({ id: uuid(), name: "Page " + (layout.pages.length + 1), widgets: [] });
      activePage = layout.pages.length - 1;
      selectedWidget = null;
      markDirty(); renderAll();
    }));
    if (layout.pages.length > 1) {
      pageTabs.appendChild(button("Remove page", "btn sm danger", function () {
        if (!confirm("Remove page \"" + currentPage().name + "\"?")) return;
        layout.pages.splice(activePage, 1);
        if (activePage >= layout.pages.length) activePage = layout.pages.length - 1;
        selectedWidget = null;
        markDirty(); renderAll();
      }));
    }
  }

  // -- interactive edit grid ---------------------------------------------
  function renderEditGrid() {
    editGrid.style.gridTemplateColumns = "repeat(" + layout.cols + ", 1fr)";
    editGrid.style.gridTemplateRows = "repeat(" + layout.rows + ", 1fr)";
    var m = (current && current.metrics) || {};
    var aspect = (m.w && m.h) ? (m.h / m.w) : (layout.rows / layout.cols);
    editGrid.style.aspectRatio = (1 / aspect).toFixed(3);
    editGrid.style.maxWidth = aspect >= 1 ? "360px" : "";
    editGrid.innerHTML = "";
    currentPage().widgets.forEach(function (w) {
      var tile = el("div", "eg-tile" + (w === selectedWidget ? " sel" : ""));
      tile.textContent = (CAT.byType[w.type] || {}).label || w.type;
      tile.style.gridColumn = (w.x + 1) + " / span " + w.w;
      tile.style.gridRow = (w.y + 1) + " / span " + w.h;
      var handle = el("span", "eg-handle");
      tile.appendChild(handle);
      bindDrag(tile, handle, w);
      editGrid.appendChild(tile);
    });
    delWidgetBtn.disabled = !selectedWidget;
    renderConfig();
  }

  // -- per-widget settings form -----------------------------------------
  function renderConfig() {
    if (!selectedWidget) { wcPanel.hidden = true; return; }
    var def = CAT.byType[selectedWidget.type];
    wcPanel.hidden = false;
    var lim = sizeLimits(selectedWidget);
    wcTitle.textContent = (def ? def.label : selectedWidget.type) + " settings" +
      " · size " + lim.minW + "–" + lim.maxW + " × " + lim.minH + "–" + lim.maxH;
    wcFields.innerHTML = "";
    if (!def || !def.fields.length) {
      wcFields.innerHTML = '<p class="hint">This widget has no options.</p>';
      return;
    }
    selectedWidget.config = selectedWidget.config || {};
    var cfg = selectedWidget.config;
    def.fields.forEach(function (f) {
      if (cfg[f.key] === undefined) cfg[f.key] = Array.isArray(f.default) ? f.default.slice() : f.default;
      var field = el("div", "field");
      field.appendChild(el("label", "", f.label));
      var input;
      if (f.type === "bool") {
        input = document.createElement("input"); input.type = "checkbox"; input.checked = !!cfg[f.key];
        input.onchange = function () { cfg[f.key] = input.checked; markDirty(); pushPreview(); };
      } else if (f.type === "select") {
        input = document.createElement("select");
        f.options.forEach(function (opt) {
          var o = document.createElement("option"); o.value = opt; o.textContent = opt;
          if (String(cfg[f.key]) === String(opt)) o.selected = true;
          input.appendChild(o);
        });
        input.onchange = function () { cfg[f.key] = input.value; markDirty(); pushPreview(); };
      } else if (f.type === "list") {
        input = document.createElement("textarea");
        input.rows = 4;
        input.value = (cfg[f.key] || []).join("\n");
        input.oninput = function () {
          cfg[f.key] = input.value.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
          markDirty(); pushPreview();
        };
      } else {
        input = document.createElement("input");
        input.type = f.type === "number" ? "number" : "text";
        if (f.placeholder) input.placeholder = f.placeholder;
        input.value = cfg[f.key] != null ? cfg[f.key] : "";
        input.oninput = function () {
          cfg[f.key] = f.type === "number" ? (parseFloat(input.value) || 0) : input.value;
          markDirty(); pushPreview();
        };
      }
      field.appendChild(input);
      wcFields.appendChild(field);
    });
  }

  function cellSize() {
    var rect = editGrid.getBoundingClientRect();
    return { cw: rect.width / layout.cols, ch: rect.height / layout.rows };
  }

  function bindDrag(tile, handle, w) {
    function select() { selectedWidget = w; renderEditGrid(); }
    tile.addEventListener("pointerdown", function (e) {
      if (e.target === handle) return;
      e.preventDefault();
      select();
      var cs = cellSize(), sx = e.clientX, sy = e.clientY, ox = w.x, oy = w.y;
      tile.setPointerCapture(e.pointerId);
      function move(ev) {
        var nx = clampVal(ox + Math.round((ev.clientX - sx) / cs.cw), 0, layout.cols - w.w);
        var ny = clampVal(oy + Math.round((ev.clientY - sy) / cs.ch), 0, layout.rows - w.h);
        if (nx !== w.x || ny !== w.y) {
          w.x = nx; w.y = ny;
          tile.style.gridColumn = (w.x + 1) + " / span " + w.w;
          tile.style.gridRow = (w.y + 1) + " / span " + w.h;
        }
      }
      function up(ev) {
        tile.removeEventListener("pointermove", move);
        tile.removeEventListener("pointerup", up);
        markDirty(); pushPreview();
      }
      tile.addEventListener("pointermove", move);
      tile.addEventListener("pointerup", up);
    });
    handle.addEventListener("pointerdown", function (e) {
      e.preventDefault(); e.stopPropagation();
      select();
      var cs = cellSize(), sx = e.clientX, sy = e.clientY, ow = w.w, oh = w.h;
      handle.setPointerCapture(e.pointerId);
      function move(ev) {
        var lim = sizeLimits(w);
        var nw = clampVal(ow + Math.round((ev.clientX - sx) / cs.cw), lim.minW, Math.min(lim.maxW, layout.cols - w.x));
        var nh = clampVal(oh + Math.round((ev.clientY - sy) / cs.ch), lim.minH, Math.min(lim.maxH, layout.rows - w.y));
        if (nw !== w.w || nh !== w.h) {
          w.w = nw; w.h = nh;
          tile.style.gridColumn = (w.x + 1) + " / span " + w.w;
          tile.style.gridRow = (w.y + 1) + " / span " + w.h;
        }
      }
      function up() {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        markDirty(); pushPreview();
      }
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
    });
  }

  function clampVal(v, lo, hi) { return Math.max(lo, Math.min(v, hi)); }

  // Allowed span range for a widget, from the catalog, capped to the grid.
  function sizeLimits(w) {
    var def = CAT.byType[w.type] || {};
    return {
      minW: Math.min(def.minW || 1, layout.cols),
      minH: Math.min(def.minH || 1, layout.rows),
      maxW: Math.min(def.maxW || layout.cols, layout.cols),
      maxH: Math.min(def.maxH || layout.rows, layout.rows),
    };
  }

  $("#add-btn").onclick = function () {
    var type = $("#add-type").value;
    var def = CAT.byType[type] || { w: 2, h: 1 };
    var lim = sizeLimits({ type: type });
    var w = {
      id: uuid(), type: type, x: 0, y: 0,
      w: clampVal(def.w || 2, lim.minW, lim.maxW),
      h: clampVal(def.h || 1, lim.minH, lim.maxH),
      config: CAT.defaults(type),
    };
    currentPage().widgets.push(w);
    selectedWidget = w;
    markDirty(); renderEditGrid(); pushPreview();
  };
  delWidgetBtn.onclick = function () {
    if (!selectedWidget) return;
    var list = currentPage().widgets, i = list.indexOf(selectedWidget);
    if (i >= 0) list.splice(i, 1);
    selectedWidget = null;
    markDirty(); renderEditGrid(); pushPreview();
  };
  colsInput.oninput = function () {
    layout.cols = Math.max(1, Math.min(parseInt(colsInput.value, 10) || 1, 12));
    clampWidgets();
    markDirty(); renderEditGrid(); pushPreview();
  };
  rowsInput.oninput = function () {
    layout.rows = Math.max(1, Math.min(parseInt(rowsInput.value, 10) || 1, 12));
    clampWidgets();
    markDirty(); renderEditGrid(); pushPreview();
  };
  function clampWidgets() {
    layout.pages.forEach(function (p) {
      p.widgets.forEach(function (w) {
        var lim = sizeLimits(w);
        w.w = clampVal(w.w, lim.minW, lim.maxW);
        w.h = clampVal(w.h, lim.minH, lim.maxH);
        w.x = Math.max(0, Math.min(w.x, layout.cols - w.w));
        w.y = Math.max(0, Math.min(w.y, layout.rows - w.h));
      });
    });
  }
  saveBtn.onclick = function () {
    api("/api/devices/" + current.id + "/layout", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ layout: layout }),
    }).then(function () {
      dirty = false; saveBtn.disabled = true;
      saveBtn.textContent = "Saved ✓";
      setTimeout(function () { saveBtn.textContent = "Save"; }, 1500);
    });
  };

  // -- general settings --------------------------------------------------
  var latEl = $("#w-lat"), lonEl = $("#w-lon");
  var settingsStatus = $("#settings-status");

  function loadSettings() {
    api("/api/settings").then(function (s) {
      var wx = (s && s.weather) || {};
      if (document.activeElement !== latEl) latEl.value = wx.lat != null ? wx.lat : "";
      if (document.activeElement !== lonEl) lonEl.value = wx.lon != null ? wx.lon : "";
    });
    $("#panel-url").textContent = location.origin + "/panel/";
    $("#settings-url").textContent = location.origin + "/settings/";
  }
  $("#settings-save").onclick = function () {
    var lat = parseFloat(latEl.value), lon = parseFloat(lonEl.value);
    if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      settingsStatus.className = "hint err";
      settingsStatus.textContent = "Enter a valid latitude (-90…90) and longitude (-180…180)";
      return;
    }
    api("/api/settings", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weather: { lat: lat, lon: lon } }),
    }).then(function () {
      settingsStatus.className = "hint ok";
      settingsStatus.textContent = "Saved ✓";
      setTimeout(function () { settingsStatus.textContent = ""; }, 1500);
    }).catch(function () {
      settingsStatus.className = "hint err";
      settingsStatus.textContent = "Save failed";
    });
  };

  $("#open-panel").onclick = function () { window.open("/panel/", "_blank"); };

  loadDevices();
  setInterval(loadDevices, 4000);
  loadSettings();
})();
