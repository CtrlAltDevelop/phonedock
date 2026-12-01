/* PhoneDock widget catalog — shared by the phone panel and the desktop editor.
   Each entry declares a type, a human label, a category, a default grid size
   and a config schema (fields). The editor builds a settings form from
   `fields`; the panel reads `config` when rendering. Plain ES5 for old
   Android WebViews, exposed as a global (no modules, no build step). */
(function (root) {
  "use strict";

  // field: { key, label, type: text|number|select|bool|color|list, default, options?, placeholder? }
  // size: w/h = default span; min/max W/H = allowed span range (enforced by the editor).
  var WIDGETS = [
    // ---- System ------------------------------------------------------
    { type: "clock", label: "Clock", cat: "System", w: 4, h: 1, minW: 2, minH: 1, maxW: 12, maxH: 3, fields: [
      { key: "format", label: "Hour format", type: "select", default: "24", options: ["24", "12"] },
      { key: "seconds", label: "Show seconds", type: "bool", default: false },
      { key: "showDate", label: "Show date", type: "bool", default: true },
    ] },
    { type: "date", label: "Date", cat: "System", w: 2, h: 1, minW: 1, minH: 1, maxW: 6, maxH: 3, fields: [] },
    { type: "system", label: "System (overview)", cat: "System", w: 4, h: 2, minW: 2, minH: 2, maxW: 12, maxH: 6, fields: [] },
    { type: "cpu", label: "CPU", cat: "System", w: 2, h: 2, minW: 2, minH: 1, maxW: 6, maxH: 4, fields: [
      { key: "cores", label: "Show per-core", type: "bool", default: true },
    ] },
    { type: "ram", label: "Memory", cat: "System", w: 2, h: 1, minW: 1, minH: 1, maxW: 6, maxH: 3, fields: [] },
    { type: "disk", label: "Disk", cat: "System", w: 2, h: 1, minW: 1, minH: 1, maxW: 6, maxH: 3, fields: [] },
    { type: "network", label: "Network", cat: "System", w: 2, h: 1, minW: 2, minH: 1, maxW: 6, maxH: 3, fields: [] },
    { type: "gpu", label: "GPU", cat: "System", w: 2, h: 1, minW: 2, minH: 1, maxW: 6, maxH: 3, fields: [] },
    { type: "battery", label: "Battery", cat: "System", w: 2, h: 1, minW: 1, minH: 1, maxW: 6, maxH: 3, fields: [] },
    { type: "uptime", label: "Uptime", cat: "System", w: 2, h: 1, minW: 1, minH: 1, maxW: 6, maxH: 2, fields: [] },
    { type: "processes", label: "Top processes", cat: "System", w: 3, h: 2, minW: 2, minH: 2, maxW: 8, maxH: 6, fields: [] },
    { type: "hostinfo", label: "Host info", cat: "System", w: 2, h: 1, minW: 2, minH: 1, maxW: 6, maxH: 3, fields: [] },

    // ---- Everyday ----------------------------------------------------
    { type: "weather", label: "Weather", cat: "Everyday", w: 2, h: 1, minW: 1, minH: 1, maxW: 6, maxH: 3, fields: [] },
    { type: "weather_detail", label: "Weather (detailed)", cat: "Everyday", w: 3, h: 2, minW: 2, minH: 2, maxW: 8, maxH: 5, fields: [] },
    { type: "worldclock", label: "World clock", cat: "Everyday", w: 2, h: 1, minW: 1, minH: 1, maxW: 6, maxH: 3, fields: [
      { key: "label", label: "Label", type: "text", default: "UTC", placeholder: "Tokyo" },
      { key: "offset", label: "UTC offset (hours)", type: "number", default: 0 },
    ] },
    { type: "calendar", label: "Calendar", cat: "Everyday", w: 3, h: 3, minW: 3, minH: 3, maxW: 8, maxH: 8, fields: [] },
    { type: "timer", label: "Timer", cat: "Everyday", w: 2, h: 2, minW: 2, minH: 2, maxW: 6, maxH: 5, fields: [
      { key: "minutes", label: "Minutes", type: "number", default: 5 },
    ] },
    { type: "pomodoro", label: "Pomodoro", cat: "Everyday", w: 2, h: 2, minW: 2, minH: 2, maxW: 6, maxH: 5, fields: [
      { key: "work", label: "Work minutes", type: "number", default: 25 },
      { key: "brk", label: "Break minutes", type: "number", default: 5 },
    ] },
    { type: "stopwatch", label: "Stopwatch", cat: "Everyday", w: 2, h: 2, minW: 2, minH: 2, maxW: 6, maxH: 5, fields: [] },
    { type: "counter", label: "Tap counter", cat: "Everyday", w: 2, h: 1, minW: 2, minH: 1, maxW: 6, maxH: 4, fields: [
      { key: "label", label: "Label", type: "text", default: "Count" },
    ] },
    { type: "notes", label: "Note", cat: "Everyday", w: 3, h: 2, minW: 2, minH: 1, maxW: 12, maxH: 6, fields: [
      { key: "text", label: "Text", type: "text", default: "" },
    ] },
    { type: "checklist", label: "Checklist", cat: "Everyday", w: 3, h: 3, minW: 2, minH: 2, maxW: 8, maxH: 8, fields: [
      { key: "items", label: "Items (one per line)", type: "list", default: ["Task one", "Task two"] },
    ] },
    { type: "quote", label: "Quote / banner", cat: "Everyday", w: 4, h: 1, minW: 2, minH: 1, maxW: 12, maxH: 3, fields: [
      { key: "text", label: "Text", type: "text", default: "Stay focused." },
    ] },

    // ---- Media -------------------------------------------------------
    { type: "nowplaying", label: "Now Playing", cat: "Media", w: 3, h: 1, minW: 2, minH: 1, maxW: 8, maxH: 3, fields: [] },
    { type: "controls", label: "Media controls", cat: "Media", w: 3, h: 2, minW: 3, minH: 1, maxW: 6, maxH: 4, fields: [] },
    { type: "volume", label: "Volume", cat: "Media", w: 3, h: 1, minW: 3, minH: 1, maxW: 6, maxH: 3, fields: [] },

    // ---- Control Deck / Automation ----------------------------------
    { type: "shortcuts", label: "URL shortcuts", cat: "Control Deck", w: 3, h: 2, minW: 2, minH: 1, maxW: 8, maxH: 6, fields: [
      { key: "buttons", label: "Buttons (label|https://url per line)", type: "list",
        default: ["Search|https://www.google.com", "GitHub|https://github.com"] },
    ] },
    { type: "launcher", label: "App launcher", cat: "Control Deck", w: 3, h: 2, minW: 2, minH: 1, maxW: 8, maxH: 6, fields: [
      { key: "buttons", label: "Buttons (label|app per line)", type: "list",
        default: ["Browser|Safari"] },
    ] },
    { type: "webhook", label: "Webhook button", cat: "Control Deck", w: 2, h: 1, minW: 1, minH: 1, maxW: 6, maxH: 3, fields: [
      { key: "label", label: "Label", type: "text", default: "Trigger" },
      { key: "url", label: "Webhook URL", type: "text", default: "", placeholder: "http://…" },
      { key: "method", label: "Method", type: "select", default: "POST", options: ["GET", "POST"] },
    ] },

    // ---- AI & Dev ----------------------------------------------------
    { type: "ai_quota", label: "AI quota", cat: "AI & Dev", w: 2, h: 2, minW: 2, minH: 1, maxW: 6, maxH: 4, fields: [
      { key: "label", label: "Provider", type: "text", default: "Claude" },
      { key: "percent", label: "Used %", type: "number", default: 40 },
      { key: "reset", label: "Reset note", type: "text", default: "resets 5h" },
    ] },
    { type: "github", label: "GitHub status", cat: "AI & Dev", w: 3, h: 1, minW: 2, minH: 1, maxW: 8, maxH: 3, fields: [
      { key: "label", label: "Repo", type: "text", default: "owner/repo" },
      { key: "status", label: "CI status", type: "select", default: "passing", options: ["passing", "failing", "running"] },
    ] },
  ];

  var byType = {};
  WIDGETS.forEach(function (w) { byType[w.type] = w; });

  function defaults(type) {
    var def = byType[type];
    var cfg = {};
    if (def) (def.fields || []).forEach(function (f) {
      cfg[f.key] = Array.isArray(f.default) ? f.default.slice() : f.default;
    });
    return cfg;
  }

  root.PHONEDOCK_WIDGETS = {
    list: WIDGETS,
    byType: byType,
    categories: ["System", "Everyday", "Media", "Control Deck", "AI & Dev"],
    defaults: defaults,
  };
})(typeof window !== "undefined" ? window : this);
