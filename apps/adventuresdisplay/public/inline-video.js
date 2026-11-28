(function () {
  'use strict';
  // Legacy iPad fallback: seek decoded frames, never invoke HTMLVideoElement.play().
  // Audio is a separate gesture-started element, so no native video presentation is needed.
  function needed() {
    try { var choice = localStorage.getItem('adventuresdisplay.video-player.v1'); if (choice === 'compatibility') return true; if (choice === 'standard') return false; } catch (e) {}

    var ua = navigator.userAgent, os = /(?:CPU(?: iPhone)? OS|iPhone OS) (\d+)/.exec(ua);
    var ipad = /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return ipad && (os ? Number(os[1]) <= 15 : /Version\/15[.]/.test(ua));
  }
  function attach(video) {
    if (!needed()) return null;
    var running = false, ended = false, disposed = false, frame = 0, last = 0, position = 0, lastSeek = -1, audio = null;
    var nativePause = video.pause.bind(video);
    function emit(name) { video.dispatchEvent(new Event(name)); }
    function silence() { if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); audio = null; } }
    function pause() { if (!running) { silence(); return; } running = false; cancelAnimationFrame(frame); silence(); emit('pause'); }
    function step(now) {
      if (!running || disposed) return;
      var elapsed = Math.min(250, Math.max(0, now - last)); last = now;
      if (video.readyState >= 2) {
        // An external seek (for example an explicit skip) becomes the new clock.
        if (!video.seeking && lastSeek >= 0 && Math.abs(video.currentTime - lastSeek) > .25) position = video.currentTime;
        if (audio && !audio.paused && audio.readyState >= 2) position = audio.currentTime;
        else position += elapsed / 1000;
        if (Number.isFinite(video.duration) && position >= video.duration - .05) { ended = true; pause(); emit('ended'); return; }
        // Twelve frames per second limits seek/decode load on the 2 GB iPad Air 2.
        if (!video.seeking && Math.abs(position - video.currentTime) >= 1 / 12) { lastSeek = position; try { video.currentTime = position; } catch (e) {} }
      }
      frame = requestAnimationFrame(step);
    }
    function play() {
      if (disposed) return Promise.reject(new Error('Player disposed'));
      if (!running) { nativePause(); ended = false; position = video.currentTime || 0; lastSeek = position; last = performance.now(); running = true; frame = requestAnimationFrame(step); emit('play'); emit('playing'); }
      return Promise.resolve();
    }
    function sound(enabled) {
      silence();
      if (!enabled || !running || disposed) return Promise.resolve();
      var track = document.createElement('audio'); track.preload = 'auto'; track.src = video.currentSrc || video.src; track.volume = video.volume; audio = track;
      function sync() { if (audio !== track) return; try { track.currentTime = video.currentTime; } catch (e) {} }
      track.addEventListener('loadedmetadata', sync); sync();
      // Called directly inside the sound-button gesture, never automatically.
      var promise; try { promise = track.play(); } catch (e) { promise = Promise.reject(e); }
      return Promise.resolve(promise).catch(function (error) { if (audio === track) silence(); throw error; });
    }
    // Existing slideshow pause, end and health handling continue to use media semantics.
    try { Object.defineProperty(video, 'paused', { configurable: true, get: function () { return !running; } }); Object.defineProperty(video, 'ended', { configurable: true, get: function () { return ended; } }); }
    catch (e) { return null; }
    video.play = play; video.pause = pause;
    video.dataset.renderer = 'legacy-inline';
    return { sound: sound, dispose: function () { pause(); disposed = true; cancelAnimationFrame(frame); delete video.play; delete video.pause; delete video.paused; delete video.ended; } };
  }
  window.AdventuresInlineVideo = { needed: needed, attach: attach };
})();
