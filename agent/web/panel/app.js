/* PhoneDock panel: connects to the agent over websocket, renders the
   per-device layout and live data, and reports this screen's pixel size so the
   desktop editor knows exactly what it is laying out. */
(function () {
  "use strict";

  var q = new URLSearchParams(location.search);
  var device = q.get("device");
  var token = q.get("token");
  var fromQuery = !!(device && token); // the Flutter app passes credentials in the URL
  var preview = q.get("preview") === "1";
  var statusEl = document.getElementById("status");
  var gridEl = document.getElementById("grid");
  var dotsEl = document.getElementById("dots");

  var ws = null;
  var layout = null;
  var lastStats = null;
  var activePage = 0;

  function metrics() {
    return {
      w: window.innerWidth,
      h: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      orientation: window.innerWidth >= window.innerHeight ? "landscape" : "portrait",
    };
  }

  // Glass status card; `busy` adds a spinner for transient states.
  function setStatus(text, busy) {
    statusEl.innerHTML = "";
    var card = document.createElement("div");
    card.className = "status-card";
    if (busy) {
      var sp = document.createElement("i");
      sp.className = "spin";
      card.appendChild(sp);
    }
    var msg = document.createElement("div");
    msg.className = "msg";
    msg.textContent = text;
    card.appendChild(msg);
    statusEl.appendChild(card);
    statusEl.hidden = false;
    gridEl.hidden = true;
    dotsEl.hidden = true;
  }

  // Browser pairing: a page opened straight in a browser has no credentials, so
  // it registers itself with the agent and keeps them in localStorage.
  var STORE_KEY = "phonedock.pair";

  function loadPair() {
    try {
      var p = JSON.parse(localStorage.getItem(STORE_KEY));
      return p && p.device && p.token ? p : null;
    } catch (e) { return null; }
  }
  function savePair(p) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(p)); } catch (e) {}
  }
  function clearPair() {
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
  }

  function isStandalone() {
    return window.navigator.standalone === true ||
      (!!window.matchMedia && window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches);
  }

  // iPhone Safari has no Fullscreen API; there only "Add to Home Screen" works.
  function fullscreenRequest() {
    var el = document.documentElement;
    return el.requestFullscreen || el.webkitRequestFullscreen || null;
  }
  function enterFullscreen() {
    var req = fullscreenRequest();
    if (!req) return;
    try {
      var r = req.call(document.documentElement);
      if (r && r.catch) r.catch(function () {});
    } catch (e) {}
  }

  function deviceName() {
    var ua = navigator.userAgent;
    if (/iPhone|iPod/.test(ua)) return "iPhone (web)";
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad (web)";
    if (/Android/.test(ua)) return "Android (web)";
    return "Browser";
  }

  function showStart(note) {
    statusEl.innerHTML = "";
    var card = document.createElement("div");
    card.className = "status-card";
    var msg = document.createElement("div");
    msg.className = "msg";
    msg.textContent = note || "Connect this screen to your computer";
    card.appendChild(msg);
    var btn = document.createElement("button");
    btn.className = "start-btn";
    btn.textContent = "Connect";
    btn.onclick = function () {
      enterFullscreen(); // needs this tap as its user gesture
      startPairing();
    };
    card.appendChild(btn);
    if (!isStandalone() && !fullscreenRequest()) {
      var hint = document.createElement("div");
      hint.className = "hint";
      hint.textContent = "For full screen on iPhone: tap Share, then Add to Home Screen, and open PhoneDock from the home screen.";
      card.appendChild(hint);
    }
    statusEl.appendChild(card);
    statusEl.hidden = false;
    gridEl.hidden = true;
    dotsEl.hidden = true;
  }

  function startPairing() {
    if (device && token) { connect(); return; }
    setStatus("Pairing…", true);
    fetch("/api/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: deviceName(), metrics: metrics() }),
    }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (p) {
      device = p.id; token = p.token;
      savePair({ device: device, token: token });
      connect();
    }).catch(function () {
      setStatus("Could not reach the computer.");
      setTimeout(function () { showStart("Could not reach the computer. Try again."); }, 2500);
    });
  }

  function connect() {
    if (!device || !token) { showStart(); return; }
    var proto = location.protocol === "https:" ? "wss" : "ws";
    var url = proto + "://" + location.host + "/ws?device=" +
      encodeURIComponent(device) + "&token=" + encodeURIComponent(token);
    ws = new WebSocket(url);

    ws.onopen = function () {
      setStatus("Waiting for approval…", true);
      send({ type: "metrics", metrics: metrics() });
    };
    ws.onmessage = function (ev) {
      var msg = JSON.parse(ev.data);
      if (msg.type === "layout") {
        if (!msg.approved) {
          setStatus("Waiting for approval on the computer…", true);
          return;
        }
        layout = msg.layout;
        render();
      } else if (msg.type === "stats") {
        lastStats = msg;
        updateData();
      } else if (msg.type === "error") {
        if (msg.reason === "unauthorized" && !fromQuery) {
          // The computer forgot this device: drop the credentials and pair again.
          clearPair();
          device = null; token = null;
          return;
        }
        setStatus("Connection rejected (" + msg.reason + ")");
      }
    };
    ws.onclose = function () {
      setStatus("Disconnected. Reconnecting…", true);
      setTimeout(connect, 2000);
    };
    ws.onerror = function () { try { ws.close(); } catch (e) {} };
  }

  function send(obj) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  }

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    applyScaling();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      send({ type: "metrics", metrics: metrics() });
    }, 300);
  });

  function pages() {
    return (layout && layout.pages) || [];
  }

  function render() {
    if (!layout) return;
    var ps = pages();
    if (!ps.length) { setStatus("No pages yet. Add one in settings."); return; }
    if (activePage >= ps.length) activePage = ps.length - 1;
    if (activePage < 0) activePage = 0;
    statusEl.hidden = true;
    gridEl.hidden = false;
    gridEl.style.gridTemplateColumns = "repeat(" + layout.cols + ", minmax(0, 1fr))";
    gridEl.style.gridTemplateRows = "repeat(" + layout.rows + ", minmax(0, 1fr))";
    gridEl.innerHTML = "";
    (ps[activePage].widgets || []).forEach(function (w) {
      var el = document.createElement("div");
      el.className = "widget " + w.type;
      el.style.gridColumn = (w.x + 1) + " / span " + w.w;
      el.style.gridRow = (w.y + 1) + " / span " + w.h;
      el.dataset.type = w.type;
      el.innerHTML = renderWidget(w);
      el._cfg = w.config || {};
      el._w = w.w; el._h = w.h;
      if (w.type === "calendar") renderCalendar(el);
      bindWidget(el, w);
      gridEl.appendChild(el);
    });
    renderDots(ps.length);
    applyScaling();
    updateData();
    tickClock();
  }

  // Scale each widget's font-size to its allocated box, then shrink until the
  // content fits (no clipping). Children size in `em`, so everything scales
  // together. Measures the tile itself, so padding/safe-areas need no maths.
  var MIN_FONT = 7;

  // True when a tile's content spills out of its padded box. The tile's own
  // scrollWidth ignores overflow that lands inside its padding, so check the
  // direct children against the content box and every descendant for its own
  // overflow (ellipsised text is intentional and skipped).
  function overflows(el) {
    var cs = window.getComputedStyle(el);
    var top = parseFloat(cs.paddingTop) || 0, bottom = parseFloat(cs.paddingBottom) || 0;
    var kids = el.children, i;
    for (i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (!k.offsetHeight) continue; // display:none
      if (k.offsetTop < top - 1 || k.offsetTop + k.offsetHeight > el.clientHeight - bottom + 1) return true;
    }
    var all = el.getElementsByTagName("*");
    for (i = 0; i < all.length; i++) {
      var d = all[i], dcs = window.getComputedStyle(d);
      if (dcs.textOverflow === "ellipsis") continue;
      // glyph ascent/descent can exceed line-height a little: text leaves get a
      // fraction of their own font size of vertical slack, containers get 1px
      var slack = d.children.length ? 1 : (parseFloat(dcs.fontSize) || 0) * 0.3;
      if (d.scrollWidth > d.clientWidth + 1 || d.scrollHeight > d.clientHeight + slack) return true;
    }
    return false;
  }

  function applyScaling() {
    if (!layout) return;
    var tiles = gridEl.querySelectorAll(".widget");
    for (var i = 0; i < tiles.length; i++) {
      var el = tiles[i];
      var bw = el.clientWidth, bh = el.clientHeight;
      if (!bw || !bh) continue;
      // short tiles switch to a side-by-side layout (see .compact in style.css)
      el.classList.toggle("compact", bh < 110);
      var fs = Math.max(MIN_FONT, Math.min(bh * 0.16, bw * 0.13, 26));
      el.style.fontSize = fs.toFixed(1) + "px";
      while (fs > MIN_FONT && overflows(el)) {
        fs -= 0.5;
        el.style.fontSize = fs.toFixed(1) + "px";
      }
    }
  }

  function renderDots(n) {
    dotsEl.innerHTML = "";
    dotsEl.hidden = n <= 1;
    gridEl.classList.toggle("has-dots", n > 1);
    for (var i = 0; i < n; i++) {
      var d = document.createElement("span");
      d.className = "dot" + (i === activePage ? " on" : "");
      (function (idx) { d.onclick = function () { goToPage(idx); }; })(i);
      dotsEl.appendChild(d);
    }
  }

  function goToPage(idx) {
    var n = pages().length;
    if (!n) return;
    activePage = ((idx % n) + n) % n;
    render();
  }

  function esc(s) { var d = document.createElement("div"); d.textContent = (s == null ? "" : s); return d.innerHTML; }

  function renderWidget(w) {
    var c = w.config || {};
    switch (w.type) {
      case "clock":
        return '<div class="time" data-clock-time>--:--</div>' +
          (c.showDate === false ? "" : '<div class="date" data-clock-date></div>');
      case "date":
        return '<div class="title">Today</div><div class="bignum" data-datenum>—</div>' +
          '<div class="date" data-datestr></div>';
      case "worldclock":
        return '<div class="title">' + esc(c.label || "UTC") + '</div>' +
          '<div class="time small" data-wc="' + (parseFloat(c.offset) || 0) + '">--:--</div>';
      case "system":
        return '<div class="title">System</div>' +
          metricRow("CPU", "cpu") + metricRow("RAM", "ram") + metricRow("Disk", "disk") +
          '<div class="metric"><span class="label">Net</span>' +
          '<span class="value" data-net>— / —</span></div>';
      case "cpu":
        return '<div class="title">CPU</div><div class="bignum" data-cpu>—</div>' +
          '<div class="bar"><span data-bar-cpu style="width:0%"></span></div>' +
          (c.cores === false ? "" : '<div class="cores" data-cores></div>');
      case "ram":
        return '<div class="title">Memory</div><div class="bignum" data-ram>—</div>' +
          '<div class="bar"><span data-bar-ram style="width:0%"></span></div>';
      case "disk":
        return '<div class="title">Disk</div><div class="bignum" data-disk>—</div>' +
          '<div class="bar"><span data-bar-disk style="width:0%"></span></div>';
      case "network":
        return '<div class="title">Network</div>' +
          '<div class="metric"><span class="label">↓ Down</span><span class="value" data-net-down>—</span></div>' +
          '<div class="metric"><span class="label">↑ Up</span><span class="value" data-net-up>—</span></div>';
      case "gpu":
        return '<div class="title">GPU</div><div class="bignum" data-gpu>n/a</div>' +
          '<div class="label">not reported by host</div>';
      case "battery":
        return '<div class="title">Battery</div><div class="bignum" data-batt>—</div>' +
          '<div class="bar"><span data-bar-batt style="width:0%"></span></div>' +
          '<div class="label" data-batt-note></div>';
      case "uptime":
        return '<div class="title">Uptime</div><div class="bignum" data-uptime>—</div>';
      case "hostinfo":
        return '<div class="title">Host</div><div class="track" data-host>—</div>' +
          '<div class="label" data-host-os></div>';
      case "processes":
        return '<div class="title">Top processes</div><div class="proclist" data-procs></div>';
      case "weather":
        return '<div class="title">Weather</div><div class="temp" data-temp>—</div>' +
          '<div class="label" data-wind></div>';
      case "weather_detail":
        return '<div class="title">Weather</div><div class="temp" data-temp>—</div>' +
          '<div class="metric"><span class="label">Feels</span><span class="value" data-feels>—</span></div>' +
          '<div class="metric"><span class="label">Humidity</span><span class="value" data-humidity>—</span></div>' +
          '<div class="metric"><span class="label">Min / Max</span><span class="value" data-minmax>—</span></div>' +
          '<div class="label" data-wind></div>';
      case "calendar":
        return '<div class="title" data-cal-title></div><div class="cal" data-cal></div>';
      case "timer":
        return '<div class="title">Timer</div><div class="bignum big" data-timer>00:00</div>' +
          '<div class="controls two"><button class="btn" data-t="toggle">▶</button>' +
          '<button class="btn" data-t="reset">↺</button></div>';
      case "pomodoro":
        return '<div class="title" data-pomo-phase>Focus</div><div class="bignum big" data-pomo>25:00</div>' +
          '<div class="controls two"><button class="btn" data-p="toggle">▶</button>' +
          '<button class="btn" data-p="reset">↺</button></div>';
      case "stopwatch":
        return '<div class="title">Stopwatch</div><div class="bignum big" data-sw>00:00.0</div>' +
          '<div class="controls two"><button class="btn" data-s="toggle">▶</button>' +
          '<button class="btn" data-s="reset">↺</button></div>';
      case "counter":
        return '<div class="title">' + esc(c.label || "Count") + '</div>' +
          '<div class="bignum big" data-count>0</div>' +
          '<div class="controls two"><button class="btn" data-cn="dec">−</button>' +
          '<button class="btn" data-cn="inc">+</button></div>';
      case "notes":
        return '<div class="title">Note</div><div class="note">' + esc(c.text || "") + '</div>';
      case "checklist":
        return '<div class="title">Checklist</div><div class="check" data-check></div>';
      case "quote":
        return '<div class="quote">' + esc(c.text || "") + '</div>';
      case "nowplaying":
        return '<div class="title">Now Playing</div><div class="track">—</div>' +
          '<div class="label">no media metadata</div>';
      case "controls":
        return controlsHtml(c);
      case "volume":
        return '<div class="controls three">' +
          '<button class="btn" data-vol="voldown">🔉</button>' +
          '<button class="btn" data-vol="mute">🔇</button>' +
          '<button class="btn" data-vol="volup">🔊</button></div>';
      case "shortcuts":
      case "launcher":
        return buttonsHtml(w);
      case "webhook":
        return '<div class="controls one"><button class="btn big-btn" data-hook="1">' +
          esc(c.label || "Trigger") + '</button></div>';
      case "ai_quota":
        return '<div class="title">' + esc(c.label || "AI") + '</div>' +
          '<div class="bignum" >' + esc((c.percent != null ? c.percent : 0) + "%") + '</div>' +
          '<div class="bar"><span style="width:' + (parseFloat(c.percent) || 0) + '%"></span></div>' +
          '<div class="label">' + esc(c.reset || "") + '</div>';
      case "github":
        return '<div class="title">' + esc(c.label || "GitHub") + '</div>' +
          '<div class="track">' + esc(c.label || "") + '</div>' +
          '<div class="badge badge-' + esc(c.status || "passing") + '">' + esc(c.status || "passing") + '</div>';
      default:
        return '<div class="title">' + esc(w.type) + '</div>';
    }
  }

  function metricRow(label, key) {
    return '<div class="metric"><span class="label">' + label + '</span>' +
      '<span class="value" data-' + key + '>—</span></div>' +
      '<div class="bar"><span data-bar-' + key + ' style="width:0%"></span></div>';
  }

  function defaultMediaButtons() {
    return [
      { label: "⏮", kind: "media", action: "prev" },
      { label: "⏯", kind: "media", action: "playpause" },
      { label: "⏭", kind: "media", action: "next" },
      { label: "🔉", kind: "media", action: "voldown" },
      { label: "🔇", kind: "media", action: "mute" },
      { label: "🔊", kind: "media", action: "volup" },
    ];
  }

  function controlsHtml(cfg) {
    var btns = cfg.buttons || defaultMediaButtons();
    var html = '<div class="controls">';
    btns.forEach(function (b, i) {
      html += '<button class="btn" data-action="' + i + '">' + esc(b.label || "•") + "</button>";
    });
    return html + "</div>";
  }

  // shortcuts/launcher: config.buttons is a list of "label|target" strings.
  function parseButtons(w) {
    var list = (w.config && w.config.buttons) || [];
    return list.map(function (line) {
      var i = String(line).indexOf("|");
      return i < 0 ? { label: line, target: line }
                   : { label: line.slice(0, i).trim(), target: line.slice(i + 1).trim() };
    });
  }
  function buttonsHtml(w) {
    var html = '<div class="controls">';
    parseButtons(w).forEach(function (b, i) {
      html += '<button class="btn" data-btn="' + i + '">' + esc(b.label || "•") + "</button>";
    });
    return html + "</div>";
  }

  function bindWidget(el, w) {
    var c = w.config || {};
    if (w.type === "controls") {
      var btns = c.buttons || defaultMediaButtons();
      el.querySelectorAll(".btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var spec = btns[parseInt(btn.dataset.action, 10)];
          if (spec) send({ type: "action", spec: spec });
        });
      });
    } else if (w.type === "volume") {
      el.querySelectorAll("[data-vol]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          send({ type: "action", spec: { kind: "media", action: btn.dataset.vol } });
        });
      });
    } else if (w.type === "shortcuts" || w.type === "launcher") {
      var parsed = parseButtons(w);
      el.querySelectorAll("[data-btn]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var b = parsed[parseInt(btn.dataset.btn, 10)];
          if (!b) return;
          if (w.type === "launcher") send({ type: "action", spec: { kind: "app", app: b.target } });
          else send({ type: "action", spec: { kind: "url", url: b.target } });
        });
      });
    } else if (w.type === "webhook") {
      var hook = el.querySelector("[data-hook]");
      if (hook) hook.addEventListener("click", function () {
        send({ type: "action", spec: { kind: "webhook", url: c.url, method: c.method || "POST" } });
      });
    } else if (w.type === "checklist") {
      renderChecklist(el, c);
    } else if (w.type === "timer") {
      bindTimer(el, (parseFloat(c.minutes) || 5) * 60);
    } else if (w.type === "pomodoro") {
      bindPomodoro(el, parseFloat(c.work) || 25, parseFloat(c.brk) || 5);
    } else if (w.type === "stopwatch") {
      bindStopwatch(el);
    } else if (w.type === "counter") {
      bindCounter(el);
    }
  }

  // -- self-contained widget behaviours ---------------------------------
  function fmtMMSS(s) {
    s = Math.max(0, Math.round(s));
    var m = Math.floor(s / 60);
    return String(m).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  }
  function bindTimer(el, total) {
    var left = total, running = false, t = null, out = el.querySelector("[data-timer]");
    out.textContent = fmtMMSS(left);
    function tick() { if (--left <= 0) { left = 0; stop(); } out.textContent = fmtMMSS(left); }
    function stop() { running = false; clearInterval(t); el.querySelector('[data-t="toggle"]').textContent = "▶"; }
    el.querySelector('[data-t="toggle"]').onclick = function () {
      if (running) { stop(); } else { running = true; t = setInterval(tick, 1000); this.textContent = "⏸"; }
    };
    el.querySelector('[data-t="reset"]').onclick = function () { stop(); left = total; out.textContent = fmtMMSS(left); };
  }
  function bindPomodoro(el, work, brk) {
    var phase = "Focus", left = work * 60, running = false, t = null;
    var out = el.querySelector("[data-pomo]"), ph = el.querySelector("[data-pomo-phase]");
    out.textContent = fmtMMSS(left);
    function swap() { phase = phase === "Focus" ? "Break" : "Focus"; left = (phase === "Focus" ? work : brk) * 60; ph.textContent = phase; }
    function tick() { if (--left <= 0) { swap(); } out.textContent = fmtMMSS(left); }
    el.querySelector('[data-p="toggle"]').onclick = function () {
      if (running) { running = false; clearInterval(t); this.textContent = "▶"; }
      else { running = true; t = setInterval(tick, 1000); this.textContent = "⏸"; }
    };
    el.querySelector('[data-p="reset"]').onclick = function () {
      running = false; clearInterval(t); phase = "Focus"; left = work * 60;
      ph.textContent = phase; out.textContent = fmtMMSS(left);
      el.querySelector('[data-p="toggle"]').textContent = "▶";
    };
  }
  function bindStopwatch(el) {
    var start = 0, acc = 0, running = false, t = null, out = el.querySelector("[data-sw]");
    function fmt(ms) { var s = ms / 1000; return fmtMMSS(Math.floor(s)) + "." + String(Math.floor((ms % 1000) / 100)); }
    function tick() { out.textContent = fmt(acc + (Date.now() - start)); }
    el.querySelector('[data-s="toggle"]').onclick = function () {
      if (running) { acc += Date.now() - start; running = false; clearInterval(t); this.textContent = "▶"; }
      else { start = Date.now(); running = true; t = setInterval(tick, 100); this.textContent = "⏸"; }
    };
    el.querySelector('[data-s="reset"]').onclick = function () {
      running = false; clearInterval(t); acc = 0; out.textContent = "00:00.0";
      el.querySelector('[data-s="toggle"]').textContent = "▶";
    };
  }
  function bindCounter(el) {
    var n = 0, out = el.querySelector("[data-count]");
    el.querySelector('[data-cn="inc"]').onclick = function () { out.textContent = ++n; };
    el.querySelector('[data-cn="dec"]').onclick = function () { out.textContent = --n; };
  }
  function renderCalendar(el) {
    var title = el.querySelector("[data-cal-title]"), box = el.querySelector("[data-cal]");
    var now = new Date(), y = now.getFullYear(), mo = now.getMonth(), today = now.getDate();
    title.textContent = now.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    var first = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate();
    var html = "";
    ["S", "M", "T", "W", "T", "F", "S"].forEach(function (d) { html += '<span class="cal-h">' + d + "</span>"; });
    for (var i = 0; i < first; i++) html += "<span></span>";
    for (var d = 1; d <= days; d++) html += '<span class="cal-d' + (d === today ? " today" : "") + '">' + d + "</span>";
    box.innerHTML = html;
  }
  function renderChecklist(el, c) {
    var box = el.querySelector("[data-check]");
    box.innerHTML = "";
    (c.items || []).forEach(function (item) {
      var row = document.createElement("label");
      row.className = "check-row";
      row.innerHTML = '<input type="checkbox"><span>' + esc(item) + "</span>";
      row.querySelector("input").addEventListener("change", function () {
        row.classList.toggle("done", this.checked);
      });
      box.appendChild(row);
    });
  }

  function fmtBytes(n) {
    if (n < 1024) return n.toFixed(0) + " B/s";
    if (n < 1048576) return (n / 1024).toFixed(0) + " KB/s";
    return (n / 1048576).toFixed(1) + " MB/s";
  }
  // Short form for the combined net row ("423K", "1.2M") so it stays on one line.
  function fmtBytesShort(n) {
    if (n < 1048576) return (n / 1024).toFixed(0) + "K";
    return (n / 1048576).toFixed(1) + "M";
  }
  function fmtUptime(s) {
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d) return d + "d " + h + "h";
    if (h) return h + "h " + m + "m";
    return m + "m";
  }

  function updateData() {
    if (!lastStats) return;
    var s = lastStats.system || {};
    function set(sel, val) {
      document.querySelectorAll(sel).forEach(function (e) { e.textContent = val; });
    }
    function bar(sel, pct) {
      document.querySelectorAll(sel).forEach(function (e) {
        e.style.width = pct + "%";
        e.classList.toggle("hot", pct >= 85);
      });
    }
    if (s.available) {
      set("[data-cpu]", Math.round(s.cpu) + "%"); bar("[data-bar-cpu]", s.cpu);
      set("[data-ram]", Math.round(s.ram.percent) + "%"); bar("[data-bar-ram]", s.ram.percent);
      set("[data-disk]", Math.round(s.disk.percent) + "%"); bar("[data-bar-disk]", s.disk.percent);
      set("[data-net]", "↓" + fmtBytesShort(s.net.down) + " ↑" + fmtBytesShort(s.net.up));
      set("[data-net-down]", fmtBytes(s.net.down));
      set("[data-net-up]", fmtBytes(s.net.up));
      set("[data-uptime]", fmtUptime(s.uptime || 0));
      set("[data-host]", (s.host && s.host.name) || "—");
      set("[data-host-os]", s.host ? (s.host.os + " " + s.host.release) : "");
      // per-core bars
      document.querySelectorAll("[data-cores]").forEach(function (box) {
        if (box.childElementCount !== (s.cores || []).length) {
          box.innerHTML = "";
          (s.cores || []).forEach(function () {
            var b = document.createElement("div"); b.className = "corebar";
            b.innerHTML = '<span></span>'; box.appendChild(b);
          });
        }
        (s.cores || []).forEach(function (v, i) {
          var sp = box.children[i] && box.children[i].firstChild;
          if (sp) sp.style.height = v + "%";
        });
      });
      if (s.battery) {
        set("[data-batt]", Math.round(s.battery.percent) + "%");
        bar("[data-bar-batt]", s.battery.percent);
        set("[data-batt-note]", s.battery.charging ? "charging" : "on battery");
      } else { set("[data-batt]", "n/a"); }
      document.querySelectorAll("[data-procs]").forEach(function (box) {
        box.innerHTML = "";
        (s.procs || []).forEach(function (p) {
          var row = document.createElement("div"); row.className = "procrow";
          row.innerHTML = '<span class="pn">' + esc(p.name) + '</span><span class="pc">' + p.cpu + '%</span>';
          box.appendChild(row);
        });
      });
    }
    var wx = lastStats.weather;
    if (wx && wx.temp != null) {
      set("[data-temp]", Math.round(wx.temp) + "°");
      set("[data-wind]", "wind " + Math.round(wx.wind) + " km/h");
      if (wx.feels != null) set("[data-feels]", Math.round(wx.feels) + "°");
      if (wx.humidity != null) set("[data-humidity]", Math.round(wx.humidity) + "%");
      if (wx.tmin != null && wx.tmax != null) set("[data-minmax]", Math.round(wx.tmin) + "° / " + Math.round(wx.tmax) + "°");
    }
    refitSoon();
  }

  // Live values change text length after the first fit (placeholders are "—"),
  // so re-fit now and then, throttled to avoid layout churn.
  var lastFit = 0;
  function refitSoon() {
    var now = Date.now();
    if (now - lastFit < 2500) return;
    lastFit = now;
    applyScaling();
  }

  function tickClock() {
    var now = new Date();
    document.querySelectorAll("[data-clock-time]").forEach(function (t) {
      var w = t.closest(".widget"), c = (w && findCfg(w)) || {};
      t.textContent = formatTime(now, c);
    });
    document.querySelectorAll("[data-clock-date]").forEach(function (d) {
      d.textContent = now.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
    });
    document.querySelectorAll("[data-datenum]").forEach(function (e) { e.textContent = now.getDate(); });
    document.querySelectorAll("[data-datestr]").forEach(function (e) {
      e.textContent = now.toLocaleDateString(undefined, { weekday: "long", month: "long" });
    });
    document.querySelectorAll("[data-wc]").forEach(function (e) {
      var off = parseFloat(e.getAttribute("data-wc")) || 0;
      var utc = now.getTime() + now.getTimezoneOffset() * 60000;
      var d = new Date(utc + off * 3600000);
      e.textContent = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    });
  }
  function findCfg(widgetEl) { return widgetEl._cfg || {}; }
  function formatTime(now, c) {
    var h = now.getHours(), m = String(now.getMinutes()).padStart(2, "0");
    var sec = c.seconds ? ":" + String(now.getSeconds()).padStart(2, "0") : "";
    if (c.format === "12") {
      var ap = h >= 12 ? " PM" : " AM"; var hh = h % 12 || 12;
      return hh + ":" + m + sec + ap;
    }
    return String(h).padStart(2, "0") + ":" + m + sec;
  }
  setInterval(tickClock, 1000);

  // Swipe between pages (touch + mouse drag).
  var swipeX = null;
  function swipeStart(x) { swipeX = x; }
  function swipeEnd(x) {
    if (swipeX == null) return;
    var dx = x - swipeX;
    swipeX = null;
    if (Math.abs(dx) > 50) goToPage(activePage + (dx < 0 ? 1 : -1));
  }
  gridEl.addEventListener("touchstart", function (e) { swipeStart(e.touches[0].clientX); }, { passive: true });
  gridEl.addEventListener("touchend", function (e) { swipeEnd(e.changedTouches[0].clientX); }, { passive: true });

  if (preview) {
    // Editor live-preview mode: no pairing. The parent window posts the
    // in-progress layout and active page; live data comes from the agent.
    window.addEventListener("message", function (ev) {
      var msg = ev.data || {};
      if (msg.type === "layout") {
        layout = msg.layout;
        if (typeof msg.activePage === "number") activePage = msg.activePage;
        render();
      } else if (msg.type === "page") {
        goToPage(msg.index);
      }
    });
    function pollStats() {
      fetch("/api/stats").then(function (r) { return r.json(); }).then(function (s) {
        lastStats = { system: s.system, weather: s.weather };
        updateData();
      }).catch(function () {});
    }
    pollStats();
    setInterval(pollStats, 2000);
    setStatus("Waiting for layout…", true);
    if (window.parent !== window) window.parent.postMessage({ type: "preview-ready" }, "*");
  } else {
    if (!fromQuery) {
      var saved = loadPair();
      if (saved) { device = saved.device; token = saved.token; }
    }
    // Opened from the home screen or by the app: connect at once. In a plain
    // browser tab wait for a tap, which is what allows requesting full screen.
    if (fromQuery || isStandalone()) startPairing(); else showStart();
  }
})();
