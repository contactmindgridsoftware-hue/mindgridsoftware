/* Client-side Source Inspection & DevTools Deterrent Layer */
(function (window, document) {
  'use strict';

  var cfg = window.__STUDIO_CONFIG;
  if (!cfg || String(cfg.RESTRICT_INSPECT) !== '1') {
    return;
  }

  var shielded = false;
  var slowHits = 0;

  // Keep references internally for console probe, then mute console output
  var rawConsoleLog = typeof console !== 'undefined' && console.log ? console.log.bind(console) : function () {};
  var rawConsoleClear = typeof console !== 'undefined' && console.clear ? console.clear.bind(console) : function () {};

  function muteConsole() {
    if (typeof console === 'undefined') return;
    var noop = function () {};
    ['log', 'info', 'debug', 'warn', 'table', 'dir', 'dirxml', 'trace'].forEach(function (fn) {
      try {
        console[fn] = noop;
      } catch (_) {}
    });
  }

  function showInspectShield() {
    if (shielded) return;
    shielded = true;
    try {
      rawConsoleClear();
    } catch (_) {}

    var shell = document.querySelector('.app-shell');
    if (shell && shell.parentNode) {
      shell.parentNode.removeChild(shell);
    }
    document.querySelectorAll('.expand-modal, .toast').forEach(function (el) {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    });

    if (document.body) {
      document.body.innerHTML =
        '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center;">' +
        '<div style="max-width:440px;background:#1e293b;border:1px solid #334155;border-radius:12px;padding:28px 24px;box-shadow:0 16px 40px rgba(0,0,0,0.4);">' +
        '<div style="font-size:18px;font-weight:700;color:#ffffff;margin-bottom:8px;">Source Inspection Blocked</div>' +
        '<div style="font-size:13.5px;line-height:1.55;color:#94a3b8;">Developer tools and browser code inspection are disabled for this workspace. Close Developer Tools and reload the page to continue.</div>' +
        '</div></div>';
    }
  }

  // Block right-click Inspect context menu while keeping copy buttons & Ctrl+C working
  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    return false;
  }, true);

  // Block DevTools, View Source, and Save Page shortcuts (preserve Ctrl+K search, Ctrl+C/V/X/A)
  document.addEventListener('keydown', function (e) {
    var k = (e.key || '').toUpperCase();
    var ctrlOrMeta = Boolean(e.ctrlKey || e.metaKey);

    if (e.key === 'F12' || e.keyCode === 123) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }

    if (ctrlOrMeta && e.shiftKey && (k === 'I' || k === 'J' || k === 'C' || k === 'K' || k === 'E')) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }

    if (e.metaKey && e.altKey && (k === 'I' || k === 'J' || k === 'C' || k === 'U' || k === 'S')) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }

    if (ctrlOrMeta && !e.shiftKey && !e.altKey && (k === 'U' || k === 'S')) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }
  }, true);

  // Console object getter probe (fires only when DevTools Console inspects logged object)
  function checkConsoleProbe() {
    if (shielded) return;
    try {
      var opened = false;
      var probe = /./;
      probe.toString = function () {
        opened = true;
        return '';
      };
      rawConsoleLog('%c', probe);
      rawConsoleClear();
      if (opened) showInspectShield();
    } catch (_) {}
  }

  // Debugger pause timing probe (fires when DevTools Sources/debugger attaches)
  function checkDebuggerTiming() {
    if (shielded || document.hidden) return;
    try {
      var t0 = performance.now();
      (function () {}.constructor('debugger')());
      var dt = performance.now() - t0;
      if (dt > 120) {
        slowHits += 1;
        if (slowHits >= 2) showInspectShield();
      } else {
        slowHits = 0;
      }
    } catch (_) {}
  }

  muteConsole();
  window.setInterval(function () {
    checkConsoleProbe();
    checkDebuggerTiming();
  }, 1500);
})(window, document);
