(function () {
  'use strict';
  // Independent of slideshow errors: a repeated fault must not hide recovery UI.
  var lastBeat = Date.now(), suspectedAt = 0, attempted = false, key = 'adventuresdisplay.recovery-at.v23';
  function el(id) { return document.getElementById(id); }
  function reload() { window.location.reload(); }
  function beat() { lastBeat = Date.now(); suspectedAt = 0; var panel = el('frame-recovery'); if (panel) panel.hidden = true; }
  window.AdventuresWatchdog = { beat: beat };
  var retry = el('frame-retry'); if (retry) retry.addEventListener('click', reload);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) lastBeat = Date.now(); });
  window.addEventListener('pageshow', function () { lastBeat = Date.now(); });
  setInterval(function () {
    if (document.hidden || Date.now() - lastBeat < 30000) { suspectedAt = 0; return; }
    // First stale observation might be a suspended tab or a delayed timer. Wait for another check.
    if (!suspectedAt) { suspectedAt = Date.now(); return; }
    if (Date.now() - suspectedAt < 5000) return;
    var panel = el('frame-recovery'); if (panel) panel.hidden = false;
    if (attempted || !navigator.onLine || Date.now() - lastBeat < 45000 || Date.now() - suspectedAt < 15000) return;
    attempted = true;
    try {
      var last = Number(localStorage.getItem(key)) || 0, now = Date.now();
      if (now - last < 600000) return;
      localStorage.setItem(key, String(now));
      if (localStorage.getItem(key) === String(now)) reload();
    } catch (e) { /* Keep the manual recovery button visible. */ }
  }, 5000);
})();
