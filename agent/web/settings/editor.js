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
      tile.textContent = w.type;
      tile.style.gridColumn = (w.x + 1) + " / span " + w.w;
      tile.style.gridRow = (w.y + 1) + " / span " + w.h;
      var handle = el("span", "eg-handle");
      tile.appendChild(handle);
      bindDrag(tile, handle, w);
      editGrid.appendChild(tile);
    });
    delWidgetBtn.disabled = !selectedWidget;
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
        var nw = clampVal(ow + Math.round((ev.clientX - sx) / cs.cw), 1, layout.cols - w.x);
        var nh = clampVal(oh + Math.round((ev.clientY - sy) / cs.ch), 1, layout.rows - w.y);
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

  $("#add-btn").onclick = function () {
    var type = $("#add-type").value;
    var w = { id: uuid(), type: type, x: 0, y: 0, w: Math.min(2, layout.cols), h: 1, config: {} };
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
        w.w = Math.min(w.w, layout.cols); w.h = Math.min(w.h, layout.rows);
        w.x = Math.min(w.x, layout.cols - w.w); w.y = Math.min(w.y, layout.rows - w.h);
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
