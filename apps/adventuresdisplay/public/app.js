(function () {
  'use strict';
  var C = window.AdventuresDisplayCore, $ = function (id) { return document.getElementById(id); };
  var preferences;
  try {
    var currentSettings = localStorage.getItem('adventuresdisplay.preferences.v3');
    if (currentSettings) preferences = C.settings(JSON.parse(currentSettings));
    else { var previousSettings = JSON.parse(localStorage.getItem('adventuresdisplay.preferences.v2')) || {}; preferences = C.settings(Object.assign({}, previousSettings, { layout: 'kitchen', clock: true, date: true, temperature: true, weeklyDinners: true, dinner: false, liveWeather: true })); localStorage.setItem('adventuresdisplay.preferences.v3', JSON.stringify(preferences)); }
    if (!localStorage.getItem('adventuresdisplay.weather-range.v1')) { preferences.highlow = true; localStorage.setItem('adventuresdisplay.preferences.v3', JSON.stringify(preferences)); localStorage.setItem('adventuresdisplay.weather-range.v1', '1'); }
  } catch (e) { preferences = C.settings(); }
  function preferredPhotoMode() { return preferences.ambient && (!preferences.rotatePure || preferences.layout === 'kitchen') ? 'ambient' : preferences.pure ? 'pure' : 'ambient'; }
  // Legacy tablets must not load a video at all: a native presentation can
  // take over the home-screen app before JavaScript gets a chance to recover.
  function legacyIPad() {
    var ua = navigator.userAgent || '', platform = navigator.platform || '', os = /(?:CPU(?: iPhone)? OS|iPhone OS) (\d+)/.exec(ua);
    var tablet = /iPad|iPhone|iPod/i.test(ua + ' ' + platform) || (/Mac/i.test(ua + ' ' + platform) && navigator.maxTouchPoints > 1);
    var safari = /Version\/(\d+)/.exec(ua);
    return tablet && (os ? Number(os[1]) <= 15 : !safari || Number(safari[1]) <= 15);
  }
  var nativeBlocked = false;
  try { nativeBlocked = localStorage.getItem('adventuresdisplay.native-video-block.v25') === '1'; } catch (e) {}
  function forcedPhotoMode() { return legacyIPad() || nativeBlocked; }
  function playerChoice() {
    if (forcedPhotoMode()) return 'photos';
    try { return localStorage.getItem('adventuresdisplay.video-player.v1') || 'auto'; } catch (e) { return 'auto'; }
  }
  function compatibilityRequested() { return playerChoice() === 'compatibility'; }
  function safeFrame() { return playerChoice() === 'photos'; }
  function videosAllowed() { return preferences.videos && !safeFrame(); }
  function applySafety() {
    document.documentElement.dataset.safeFrame = String(safeFrame());
    var choice = $('video-player-choice'), locked = forcedPhotoMode();
    if (choice) { choice.disabled = locked; choice.value = playerChoice(); }
    if ($('test-video')) $('test-video').disabled = safeFrame();
    if ($('demo-video') && demo) $('demo-video').hidden = safeFrame();
    var form = $('preferences-form');
    if (form) ['videos','videoSound'].forEach(function (key) { var f = form.elements.namedItem(key); if (f) { f.disabled = locked; if (locked) f.checked = false; } });
    if ($('video-policy-note')) $('video-policy-note').textContent = nativeBlocked ? 'Photos only: this device entered a native video player. Clips are blocked to prevent another interruption.' : legacyIPad() ? 'Photos only on this older iPad: videos are skipped to prevent the native player taking over.' : 'Video playback stays inside the frame on supported browsers.';
  }
  var failedStills = Object.create(null);
  var photos = [
    { id: 'lake', src: '/photos/lake.jpg', alt: 'Still mountain lake in evening light', addedAt: '2026-11-26' },
    { id: 'coast', src: '/photos/coast.jpg', alt: 'Sunlight across quiet ocean waves', addedAt: '2026-10-01' },
    { id: 'mountains', src: '/photos/mountains.jpg', alt: 'A mountain beneath an open sky', addedAt: '2026-09-01' },
    { id: 'coast-video', type: 'video', src: '/videos/coast-demo.mp4', alt: 'A gentle pan across the ocean · sample clip', addedAt: '2026-11-26' }
  ];
  var mode = 'pure', manual = false, cycleStart = Date.now(), lastInteraction = Date.now(), lastSlide = Date.now();
  var currentPhoto = 0, activeLayer = 0, photoBusy = false, photoToken = 0, paused = false;
  var photoShuffle = C.createPhotoShuffle(), displayedStillId = photos[0].id, photoLoadTimer = 0, fadeTimer = 0, snapshotBusy = false, loadedAt = Date.now();
  var photoHistory = [photos[0].id], historyPosition = 0;
  var layers = [$('photo-a'), $('photo-b')], day = C.zonedDay(new Date()), events = C.sampleEvents(day), meals = C.sampleMeals(day);
  var demo = true, snapshotTime = 0, weatherBusy = false, weatherUpdated = 0, noticeTimeout, offlineLeaseUntil = 0, offlineSnapshot = false;
  var weather = sampleWeather(), returnFocus;
  var video = $('album-video'), videoActive = false, soundUnlocked = false, videoTimeout, videoItemIndex = -1, videoProgressAt = 0, videoLastTime = 0, nativeVideo = false, blockedVideos = {}, videoEvents = [], videoDeadline = 0, pauseStartedAt = 0, inlinePlayer = null;
  function element(tag, className, text) { var n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; }
  function labelDay(date, options) { return new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: 'UTC' }, options)).format(new Date(date + 'T12:00:00Z')); }
  function sampleWeather() {
    return { temp: 68, code: 2, text: 'Partly cloudy', high: 72, low: 54, live: false,
      hourly: [68, 70, 71, 72, 70, 67, 64].map(function (t, i) { return { label: i === 0 ? 'Now' : (i + 12) % 12 + 1 + ' PM', temp: t, rain: [5, 5, 10, 10, 15, 10, 5][i] }; }),
      daily: [72, 74, 69, 65, 68, 71, 73].map(function (t, i) { return { day: C.addDays(day, i), high: t, low: [54, 56, 52, 48, 50, 53, 55][i], rain: [10, 20, 60, 30, 10, 5, 15][i] }; }) };
  }
  function notify(text) { clearTimeout(noticeTimeout); $('notice').textContent = text; $('notice').hidden = false; noticeTimeout = setTimeout(function () { $('notice').hidden = true; }, 5000); }
  function reveal() { lastInteraction = Date.now(); $('navigation').hidden = false; $('photo-controls').hidden = mode !== 'pure' && mode !== 'ambient'; }
  document.addEventListener('pointerdown', function () { lastInteraction = Date.now(); });
  document.addEventListener('keydown', function () { lastInteraction = Date.now(); });
  function setMode(next, user) {
    if (!preferences[next]) return;
    mode = next; $('board').dataset.mode = next; $('photos').hidden = next !== 'pure' && next !== 'ambient'; $('today').hidden = next !== 'today'; $('week').hidden = next !== 'week';
    if (next !== 'pure' && next !== 'ambient') { video.pause(); video.muted = true; soundUnlocked = false; }
    else if (videoActive && !paused && !video.ended && video.paused) playVideo();
    document.querySelectorAll('#overlays .recipe-link').forEach(function (link) { link.tabIndex = next === 'ambient' ? 0 : -1; });
    document.querySelectorAll('[data-mode]').forEach(function (node) { if (node.tagName === 'BUTTON') { if (node.dataset.mode === next) node.setAttribute('aria-current', 'page'); else node.removeAttribute('aria-current'); } });
    $('photo-controls').hidden = $('navigation').hidden || (next !== 'pure' && next !== 'ambient');
    if (user) { manual = true; reveal(); } window.scrollTo(0, 0);
  }
  document.querySelectorAll('button[data-mode]').forEach(function (b) { b.addEventListener('click', function () { setMode(b.dataset.mode, true); }); });
  document.querySelectorAll('.page').forEach(function (node) { node.addEventListener('click', reveal); });
  function soundControl() {
    var audible = !video.muted;
    $('video-sound').hidden = !videoActive;
    $('photos').classList.toggle('has-video', videoActive);
    $('video-sound-label').textContent = audible ? 'Sound on' : 'Sound off';
    $('video-sound').dataset.sound = audible ? 'on' : 'off';
    $('video-sound').setAttribute('aria-label', audible ? 'Mute clip sound' : 'Enable clip sound');
    $('video-sound').setAttribute('aria-pressed', String(audible));
  }
  listenVideo('volumechange', soundControl);
  var videoSafety = { failures: [], pausedUntil: 0, inFlight: null };
  try {
    var savedSafety = JSON.parse(localStorage.getItem('adventuresdisplay.video-safety.v1'));
    if (savedSafety && typeof savedSafety === 'object') {
      videoSafety.pausedUntil = Number(savedSafety.pausedUntil) || 0;
      videoSafety.failures = Array.isArray(savedSafety.failures) ? savedSafety.failures.filter(function (time) { return Number.isFinite(time) && Date.now() - time < 300000; }) : [];
      Object.keys(savedSafety.blocked || {}).slice(0, 500).forEach(function (id) { if (/^[a-zA-Z0-9-]{1,100}$/.test(id) && savedSafety.blocked[id] > Date.now()) blockedVideos[id] = savedSafety.blocked[id]; });
      if (savedSafety.inFlight && /^[a-zA-Z0-9-]{1,100}$/.test(savedSafety.inFlight.id || '') && Date.now() - savedSafety.inFlight.started < 300000) blockedVideos[savedSafety.inFlight.id] = Date.now() + 900000;
    }
  } catch (e) { /* Current-visit recovery still works without storage. */ }
  function saveVideoSafety() { try { localStorage.setItem('adventuresdisplay.video-safety.v1', JSON.stringify({ failures: videoSafety.failures, pausedUntil: videoSafety.pausedUntil, blocked: blockedVideos, inFlight: videoSafety.inFlight })); } catch (e) {} }
  function bindVideoEvent(target, name, handler) { target.addEventListener(name, function (event) { if (target === video) handler(event); }); }
  function listenVideo(name, handler) { videoEvents.push([name, handler]); bindVideoEvent(video, name, handler); }
  var workerRegistration = null, workerBuild = 'unknown';
  var playbackEvents = [];
  try { var storedPlayback = JSON.parse(localStorage.getItem('adventuresdisplay.playback-log.v1')); if (Array.isArray(storedPlayback)) playbackEvents = storedPlayback.filter(function (entry) { return typeof entry === 'string' && entry.length < 160; }).slice(-6); } catch (e) {}
  function playbackInfo() {
    if (!$('player-info')) return;
    var policy = forcedPhotoMode() ? 'Photos only (device protection)' : safeFrame() ? 'Photos only (safe mode)' : compatibilityRequested() ? 'Compatibility' : 'Standard';
    var actual = videoItemIndex < 0 ? 'No clip loaded' : video.dataset.renderer === 'legacy-inline' ? 'Compatibility frames' : 'Standard video';
    $('player-info').textContent = 'Player setting: ' + policy + ' · Actual: ' + actual + ' · kiosk-26';
    if ($('playback-diagnostics')) $('playback-diagnostics').textContent = 'Build: kiosk-26\nPlayer module: ' + !!window.AdventuresInlineVideo + '\nActual player: ' + actual + '\nReady: ' + video.readyState + ' · Network: ' + video.networkState + '\nPaused: ' + video.paused + ' · Muted: ' + video.muted + ' · Inline: ' + video.playsInline + '\nNative fullscreen: ' + nativePresentation() + '\nBrowser: ' + navigator.userAgent + '\nPlatform: ' + navigator.platform + ' · Touches: ' + navigator.maxTouchPoints + '\nViewport: ' + window.innerWidth + ' x ' + window.innerHeight + ' / Safe controls: ' + $('board').clientWidth + ' x ' + $('board').clientHeight + ' / Photo: ' + layers[activeLayer].clientWidth + ' x ' + layers[activeLayer].clientHeight + '\nFrame layout: ' + preferences.matMode + ' / Service worker: ' + workerBuild + (workerRegistration && workerRegistration.waiting ? ' (update waiting)' : '') + '\nRecent playback:\n' + playbackEvents.join('\n');
  }
  function playbackEvent(name) { playbackEvents.push(new Date().toISOString().slice(11,19) + ' ' + name); playbackEvents = playbackEvents.slice(-6); try { localStorage.setItem('adventuresdisplay.playback-log.v1', JSON.stringify(playbackEvents)); } catch (e) {} playbackInfo(); }
  function freshVideo() {
    var old = video; stopVideo(true); if (inlinePlayer) { inlinePlayer.dispose(); inlinePlayer = null; }
    var next = document.createElement('video'); next.id = 'album-video'; next.className = 'album-video'; next.defaultMuted = true; next.muted = true; next.setAttribute('muted', ''); next.setAttribute('playsinline', ''); next.setAttribute('webkit-playsinline', ''); next.preload = 'auto'; next.style.objectFit = effectiveFit();
    old.parentNode.replaceChild(next, old); video = next; soundUnlocked = false;
    videoEvents.forEach(function (entry) { bindVideoEvent(video, entry[0], entry[1]); }); inlineVideo(); inlinePlayer = compatibilityRequested() && window.AdventuresInlineVideo ? window.AdventuresInlineVideo.attach(video) : null; playbackInfo();
  }
  function inlineVideo() {
    video.controls = false; video.playsInline = true; video.loop = false; video.playbackRate = 1;
    video.setAttribute('playsinline', ''); video.setAttribute('webkit-playsinline', '');
    video.setAttribute('controlslist', 'nofullscreen'); video.setAttribute('disablepictureinpicture', ''); video.setAttribute('disableremoteplayback', '');
  }
  function nativePresentation() {
    return !!(video.webkitDisplayingFullscreen || (video.webkitPresentationMode && video.webkitPresentationMode !== 'inline') || document.fullscreenElement === video || document.pictureInPictureElement === video);
  }
  var exitingNative = false, lastNativeExit = 0;
  function exitNativeVideo() {
    if (exitingNative) return;
    exitingNative = true; lastNativeExit = Date.now();
    try {
      if (nativeVideo || nativePresentation()) {
        if (video.webkitPresentationMode === 'picture-in-picture' && typeof video.webkitSetPresentationMode === 'function') video.webkitSetPresentationMode('inline');
        else if (typeof video.webkitExitFullscreen === 'function') video.webkitExitFullscreen();
        else if (typeof video.webkitSetPresentationMode === 'function') video.webkitSetPresentationMode('inline');
      }
      if (document.fullscreenElement === video && document.exitFullscreen) { var promise = document.exitFullscreen(); if (promise) promise.catch(function () {}); }
      if (document.pictureInPictureElement === video && document.exitPictureInPicture) { var pip = document.exitPictureInPicture(); if (pip) pip.catch(function () {}); }
    } catch (e) { /* Retain the native state and retry on the next visible tick. */ }
    exitingNative = false; nativeVideo = nativePresentation();
  }
  function blockNativeVideo() {
    if (exitingNative) return;
    nativeVideo = true;
    if (!nativeBlocked) {
      nativeBlocked = true;
      try { localStorage.setItem('adventuresdisplay.native-video-block.v25', '1'); } catch (e) {}
      playbackEvent('Native video presentation detected; clips blocked on this device');
      applySafety();
    }
    if (videoActive || videoItemIndex >= 0) finishVideo('Videos stopped for this device. Photos will continue.', true);
    else exitNativeVideo();
  }
  function finishVideo(message, failed) {
    if (!videoActive && videoItemIndex < 0) return;
    playbackEvent(failed ? 'Clip failed; returning to photos' : 'Clip finished; returning to photos');
    var index = videoItemIndex >= 0 ? videoItemIndex : currentPhoto;
    if (failed && photos[index]) {
      blockedVideos[photos[index].id] = Date.now() + 900000;
      videoSafety.failures = videoSafety.failures.filter(function (time) { return Date.now() - time < 300000; }); videoSafety.failures.push(Date.now());
      if (videoSafety.failures.length >= 2) { videoSafety.pausedUntil = Date.now() + 900000; message = 'Videos paused for 15 minutes after playback trouble. Photos will continue.'; }
    }
    currentPhoto = index; photoToken++; photoBusy = false; stopVideo(true);
    layers[activeLayer].classList.add('active'); lastSlide = Date.now();
    if (message) notify(message);
    if (!paused) changePhoto(1);
  }
  function videoHealth(now) {
    if (!videoActive || paused || document.hidden || !$('locked').hidden || !$('connection-lost').hidden || recipeDeadline || !$('background-preview').hidden || (mode !== 'pure' && mode !== 'ambient')) return;
    if (video.ended || (Number.isFinite(video.duration) && video.duration > 0 && video.currentTime >= video.duration - .1)) { finishVideo(); return; }
    if (now - videoProgressAt > 20000 || video.currentTime > 105) finishVideo('Skipping a video that stopped playing.', true);
  }
  function videoProgress() { if (videoActive && video.currentTime > videoLastTime + .05) { videoLastTime = video.currentTime; videoProgressAt = Date.now(); video.classList.add('active'); } }
  listenVideo('timeupdate', videoProgress);
  listenVideo('playing', function () { if (videoActive) videoProgressAt = Date.now(); });
  listenVideo('webkitbeginfullscreen', blockNativeVideo);
  listenVideo('webkitendfullscreen', function () { nativeVideo = false; if (videoActive) finishVideo(); });
  listenVideo('webkitpresentationmodechanged', function () { if (nativePresentation()) blockNativeVideo(); });
  listenVideo('enterpictureinpicture', blockNativeVideo);
  document.addEventListener('fullscreenchange', function () { if (document.fullscreenElement === video) blockNativeVideo(); });
  function recoverPresentation() { if (!document.hidden && nativePresentation() && Date.now() - lastNativeExit >= 1000) blockNativeVideo(); }
  window.addEventListener('focus', function () { if (!document.hidden) { recoverPresentation(); videoHealth(Date.now()); } });
  window.addEventListener('pageshow', function () { if (!document.hidden) { recoverPresentation(); videoHealth(Date.now()); } });
  inlineVideo();
  function stopVideo(unload) { clearTimeout(videoTimeout); videoActive = false; video.pause(); video.muted = true; soundUnlocked = false; video.onloadeddata = null; video.onerror = null; exitNativeVideo(); videoItemIndex = -1; videoDeadline = 0; videoSafety.inFlight = null; saveVideoSafety(); video.classList.remove('active'); $('video-play').hidden = true; soundControl(); if (unload && video.hasAttribute('src')) { video.removeAttribute('src'); video.load(); } }
  function playVideo() {
    if (!videosAllowed() || !videoActive || paused || recipeDeadline || !$('background-preview').hidden || (mode !== 'pure' && mode !== 'ambient')) return;
    if (video.ended) { finishVideo(); return; }
    if (videoDeadline && Date.now() >= videoDeadline) { finishVideo('Continuing with photos after a video interruption.', true); return; }
    inlineVideo(); if (video.paused) videoProgressAt = Date.now();
    video.muted = !soundUnlocked; soundControl();
    if (!video.paused) return;
    playbackEvent(inlinePlayer ? 'Starting compatibility frames (no native video play)' : 'Starting standard video play');
    var token = photoToken, promise = video.play(); if (promise) promise.then(function () { if (token === photoToken) $('video-play').hidden = true; }).catch(function () {
      if (!videosAllowed() || !videoActive || token !== photoToken) return;
      if (!video.muted) { video.muted = true; soundControl(); var fallback = video.play(); if (fallback) fallback.catch(function () { $('video-play').hidden = false; }); }
      else $('video-play').hidden = false;
    });
  }
  function rememberPhoto(next, historyTarget) {
    var id = photos[next].id;
    if (historyTarget !== undefined) { historyPosition = historyTarget; return; }
    if (photoHistory[historyPosition] === id) return;
    photoHistory = photoHistory.slice(0, historyPosition + 1);
    photoHistory.push(id);
    if (photoHistory.length > 64) photoHistory.shift();
    historyPosition = photoHistory.length - 1;
  }
  function navigatePhoto(direction) {
    lastInteraction = Date.now();
    if (photoBusy) return;
    for (var h = historyPosition + direction; h >= 0 && h < photoHistory.length; h += direction) {
      var next = photos.findIndex(function (p) { return p.id === photoHistory[h] && !(failedStills[p.id] > Date.now()) && (videosAllowed() || p.type !== 'video'); });
      if (next >= 0 && next !== currentPhoto) { changePhoto(direction, next, h); return; }
    }
    changePhoto(direction);
  }
  function showVideo(next, token, historyTarget) {
    if (!videosAllowed()) { photoBusy = false; return; }
    freshVideo(); layers[activeLayer].classList.add('active');
    var item = photos[next]; videoItemIndex = next; if (compatibilityRequested() && !inlinePlayer) { playbackEvent('Compatibility setup failed; native play blocked'); finishVideo('Compatibility playback unavailable. Continuing photos.', true); return; } videoSafety.inFlight = {id:item.id,started:Date.now()}; saveVideoSafety(); inlineVideo(); clearTimeout(videoTimeout);
    videoTimeout = setTimeout(function () { if (token === photoToken) { finishVideo('Video unavailable. Continuing the frame.', true); } }, 15000);
    video.onloadeddata = function () {
      if (token !== photoToken || !videosAllowed()) return; clearTimeout(videoTimeout); videoActive = true; currentPhoto = next; rememberPhoto(next, historyTarget); videoProgressAt = Date.now(); videoDeadline = Date.now() + (Number.isFinite(video.duration) ? Math.min(100000, Math.max(15000, video.duration * 1000 + 8000)) : 100000); videoLastTime = 0; lastSlide = Date.now();
      layers[activeLayer].classList.add('active'); video.setAttribute('aria-label', item.alt || 'Album video'); $('photo-count').textContent = next + 1 + ' / ' + photos.length;
      photoBusy = false; playVideo();
    };
    video.onerror = function () { if (token !== photoToken) return; clearTimeout(videoTimeout); finishVideo('This video could not play. Continuing the frame.', true); };
    video.muted = true; video.src = item.src; video.load();
  }
  function cancelPhotoLoad() {
    photoToken++; clearTimeout(photoLoadTimer); clearTimeout(fadeTimer); photoBusy = false;
    var inactive = layers[1 - activeLayer];
    inactive.onload = inactive.onerror = null; inactive.classList.remove('active'); inactive.removeAttribute('src');
  }
  function stillHealth() {
    var active = layers[activeLayer], valid = active.classList.contains('active') && active.complete && active.naturalWidth > 0;
    $('photo-empty').hidden = valid || (videoActive && video.classList.contains('active'));
  }
  function showPhotoFallback(message) {
    displayedStillId = null;
    var active = layers[activeLayer];
    active.onload = stillHealth; active.onerror = stillHealth; active.alt = 'Placeholder while the album loads';
    active.src = '/photos/lake.jpg'; active.classList.add('active'); active.removeAttribute('aria-hidden');
    stillHealth(); notify(message);
  }
  function changePhoto(direction, selected, historyTarget) {
    if (photoBusy || !photos.length) return;
    var eligible = photos.map(function (p, index) { return { item: p, index: index }; }).filter(function (p) { return p.item.type !== 'video' ? !(failedStills[p.item.id] > Date.now()) : (videosAllowed() && videoSafety.pausedUntil <= Date.now() && !(blockedVideos[p.item.id] > Date.now())); });
    if (selected !== undefined && !eligible.some(function (p) { return p.index === selected; })) { notify('That item is unavailable in the current playback mode.'); return; }
    if (!eligible.length || (eligible.length < 2 && currentPhoto >= 0 && selected === undefined && eligible[0].index === currentPhoto)) return;
    var position = eligible.findIndex(function (p) { return p.index === currentPhoto; });
    var chosen = direction === -1 && position >= 0 ? (position + eligible.length - 1) % eligible.length : preferences.shuffle && selected === undefined ? photoShuffle.next(eligible.map(function (p) { return p.item; }), position) : C.nextIndex(position, eligible.length, false);
    var next = selected === undefined ? eligible[chosen].index : selected;
    var token = ++photoToken; photoBusy = true;
    if (photos[next].type === 'video') { showVideo(next, token, historyTarget); return; }
    var incoming = layers[1 - activeLayer], item = photos[next];
    function failPhoto() {
      if (token !== photoToken) return;
      failedStills[item.id] = Date.now() + 300000; cancelPhotoLoad(); lastSlide = Date.now();
      stillHealth(); notify('Photo unavailable. Trying other photos.');
    }
    photoLoadTimer = setTimeout(failPhoto, 10000);
    incoming.onload = function () {
      if (token !== photoToken) return; clearTimeout(photoLoadTimer);
      var resolved = photos.findIndex(function (p) { return p.id === item.id && p.src === item.src; });
      if (resolved < 0 || !incoming.naturalWidth) { failPhoto(); return; }
      incoming.onload = incoming.onerror = null; applyStillFit(incoming, effectiveFit());
      incoming.alt = item.alt || 'Album photograph'; incoming.removeAttribute('aria-hidden'); layers[activeLayer].setAttribute('aria-hidden', 'true');
      stopVideo(false); layers[activeLayer].classList.remove('active'); incoming.classList.add('active'); activeLayer = 1 - activeLayer; currentPhoto = resolved; displayedStillId = item.id; rememberPhoto(resolved, historyTarget); lastSlide = Date.now();
      $('photo-count').textContent = (resolved + 1) + ' / ' + photos.length; stillHealth();
      fadeTimer = setTimeout(function () {
        if (token !== photoToken) return;
        layers[1 - activeLayer].removeAttribute('src');
        photoBusy = false; if (video.hasAttribute('src')) { video.removeAttribute('src'); video.load(); }
      }, safeFrame() || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1900);
    };
    incoming.onerror = failPhoto;
    incoming.src = item.src;
  }
  $('next').addEventListener('click', function () { navigatePhoto(1); }); $('previous').addEventListener('click', function () { navigatePhoto(-1); });
  $('pause-slides').addEventListener('click', function () { paused = !paused; this.textContent = paused ? '▶' : 'Ⅱ'; this.setAttribute('aria-label', paused ? 'Resume slideshow' : 'Pause slideshow'); lastSlide = Date.now(); if (paused) { pauseStartedAt = Date.now(); video.pause(); } else { if (videoDeadline && pauseStartedAt) videoDeadline += Date.now() - pauseStartedAt; pauseStartedAt = 0; playVideo(); } });
  listenVideo('ended', function () { video.muted = true; soundControl(); finishVideo(); });
  $('video-play').addEventListener('click', function () { playVideo(); reveal(); });
  $('video-sound').addEventListener('click', function (e) { e.stopPropagation(); lastInteraction = Date.now(); preferences.videoSound = video.muted; soundUnlocked = preferences.videoSound; video.muted = !preferences.videoSound; soundControl(); var inlineSoundToken = photoToken; if (inlinePlayer) inlinePlayer.sound(!video.muted).catch(function () { if (inlineSoundToken !== photoToken || !videoActive) return; video.muted = true; soundUnlocked = false; soundControl(); notify('Sound could not start. The video will continue silently.'); }); try { localStorage.setItem('adventuresdisplay.preferences.v3', JSON.stringify(preferences)); } catch (e) { /* Apply for this visit. */ } if (!videosAllowed() || paused || !video.paused) return; var soundToken = photoToken, p = video.play(); if (p) p.catch(function () { if(soundToken !== photoToken || !videoActive)return; video.muted = true; soundControl(); $('video-play').hidden = false; }); });
  $('demo-video').addEventListener('click', function () { if (!videosAllowed()) { notify('Video playback is off. Change Video playback in Display preferences if desired.'); return; } var index = photos.findIndex(function (p) { return p.type === 'video'; }); if (index >= 0) changePhoto(1, index); });
  var touchX = null, touchY = null, touchId = null, suppressTapUntil = 0;
  function cancelSwipe() { touchX = null; touchY = null; touchId = null; }
  $('photo-stage').addEventListener('touchstart', function (e) {
    lastInteraction = Date.now();
    if (e.touches.length !== 1) { cancelSwipe(); return; }
    var touch = e.touches[0]; touchX = touch.clientX; touchY = touch.clientY; touchId = touch.identifier;
  }, { passive: true });
  $('photo-stage').addEventListener('touchmove', function (e) {
    if (touchX === null) return;
    if (e.touches.length !== 1) { cancelSwipe(); return; }
    var touch = e.touches[0], dx = touch.clientX - touchX, dy = touch.clientY - touchY;
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.25 && e.cancelable) e.preventDefault();
  }, { passive: false });
  $('photo-stage').addEventListener('touchend', function (e) {
    if (touchX === null) return;
    var touch = Array.prototype.find.call(e.changedTouches, function (t) { return t.identifier === touchId; });
    if (!touch) return;
    var dx = touch.clientX - touchX, dy = touch.clientY - touchY;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      suppressTapUntil = Date.now() + 700;
      navigatePhoto(dx > 0 ? -1 : 1);
      if (e.cancelable) e.preventDefault();
    }
    cancelSwipe();
  }, { passive: false });
  $('photo-stage').addEventListener('touchcancel', cancelSwipe, { passive: true });
  function tapPhoto(e) { if (e && e.target && e.target.closest('a,button:not(#photo-stage)')) return; if (Date.now() < suppressTapUntil) return; if ($('navigation').hidden) reveal(); else navigatePhoto(1); }
  $('photo-stage').addEventListener('click', tapPhoto);
  $('photo-stage').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapPhoto(); } if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); navigatePhoto(e.key === 'ArrowRight' ? 1 : -1); } });
  function visibleEvents() { return events.filter(function (e) { return preferences[String(e.calendar).toLowerCase()] !== false; }); }
  function eventRow(event) { var row = element('div', 'agenda-item ' + String(event.calendar).toLowerCase()); row.appendChild(element('time', '', event.time)); row.appendChild(element('h3', '', event.title)); if (event.location) row.appendChild(element('p', '', event.location)); return row; }
  var recipeWindow = null, recipeDeadline = 0;
  function returnFromRecipe() {
    try { if (recipeWindow && !recipeWindow.closed) recipeWindow.close(); } catch (e) { /* Safari may separate the external tab. */ }
    recipeWindow = null; recipeDeadline = 0; $('recipe-return').hidden = true;
    lastSlide = lastInteraction = cycleStart = Date.now(); manual = false; setMode(preferredPhotoMode());
    $('navigation').hidden = true; $('photo-controls').hidden = true;
    if (!document.hidden) playVideo();
  }
  function checkRecipeReturn() {
    if (!recipeDeadline) return;
    if (Date.now() >= recipeDeadline) { returnFromRecipe(); return; }
    try { if (recipeWindow && recipeWindow.closed) returnFromRecipe(); } catch (e) { /* Keep the manual return available. */ }
  }
  function recipeName(meal, suffix) {
    var url = !demo && /^[a-f0-9]{24}$/.test(meal.id || '') ? '/api/recipe/' + meal.id : C.recipeURL(meal.recipeURL), title = meal.title + (suffix || '');
    if (!url) return element('span', '', title);
    var link = element('a', 'recipe-link', title); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.referrerPolicy = 'no-referrer'; link.setAttribute('aria-label', 'Open ' + meal.title + ' in Plan to Eat');
    link.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation(); lastInteraction = Date.now();
      var opened;
      try { opened = window.open('about:blank', '_blank'); } catch (error) { /* Show an honest retry hint below. */ }
      if (!opened) { notify('Allow pop-ups for this display, then tap the recipe again.'); return; }
      // Retain the script-opened relationship so the browser permits closing this tab.
      // The authenticated resolver redirects only to validated Plan to Eat recipe pages.
      try { opened.location.replace(url); } catch (error) { opened.close(); notify('The recipe could not open. Please try again.'); return; }
      if (recipeWindow) { try { recipeWindow.close(); } catch (error) { /* Previous tab may already be closed. */ } }
      recipeWindow = opened; recipeDeadline = Date.now() + 3600000; $('recipe-return').hidden = false;
      video.pause(); video.muted = true; soundUnlocked = false;
    });
    return link;
  }
  $('recipe-return-button').addEventListener('click', returnFromRecipe);
  window.addEventListener('focus', checkRecipeReturn);
  function renderInformation() {
    var visible = visibleEvents(), todayEvents = visible.filter(function (e) { return e.day === day; }), todayMeals = meals.filter(function (m) { return m.day === day; });
    $('today-events').textContent = ''; todayEvents.slice(0, 4).forEach(function (e) { $('today-events').appendChild(eventRow(e)); }); if (!todayEvents.length) $('today-events').appendChild(element('p', 'fineprint', 'A little room in the day. No events planned.'));
    $('today-meals').textContent = ''; todayMeals.slice(0, 4).forEach(function (m) { var meal = element('div', 'meal'); var heading = element('h3'); heading.appendChild(recipeName(m)); meal.appendChild(heading); $('today-meals').appendChild(meal); });
    if (!todayMeals.length) $('today-meals').appendChild(element('p', 'fineprint', 'No dinner planned. A little room for inspiration.'));
    document.querySelectorAll('.meal-source').forEach(function (n) { n.textContent = demo ? 'Sample dinner plan · Plan to Eat connects privately' : 'Plan to Eat · Dinner plan'; });
    var upcoming = visible.filter(function (e) { return e.day === C.addDays(day, 1); }); $('tomorrow').textContent = '';
    if (upcoming.length) { $('tomorrow').appendChild(element('h3', '', 'Tomorrow, a little ahead')); $('tomorrow').appendChild(element('p', '', upcoming.slice(0, 2).map(function (e) { return e.time + ' · ' + e.title; }).join(' / '))); }
    var nowParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':'), minutes = Number(nowParts[0]) * 60 + Number(nowParts[1]);
    var nextEvent = todayEvents.filter(function (e) { var match = /^(\d+):(\d+)\s*([AP]M)/.exec(e.time); return match && ((Number(match[1]) % 12) * 60 + Number(match[2]) + (match[3] === 'PM' ? 720 : 0)) >= minutes; })[0]; $('next-event').textContent = nextEvent ? nextEvent.time + ' · ' + nextEvent.title : 'Nothing else on the calendar';
    $('dinner-text').textContent = ''; if (!todayMeals.length) $('dinner-text').textContent = 'No dinner planned'; todayMeals.forEach(function (m, i) { if (i) $('dinner-text').appendChild(document.createTextNode(' · ')); $('dinner-text').appendChild(recipeName(m)); });
    $('dinner-label').textContent = demo ? 'TONIGHT’S DINNER · SAMPLE' : 'TONIGHT’S DINNER';
    $('dinner-week-label').textContent = demo ? 'DINNERS THIS WEEK · SAMPLE' : 'DINNERS THIS WEEK';
    $('dinner-week-list').textContent = '';
    for (var dinnerDay = 0; dinnerDay < 7; dinnerDay++) {
      var dinnerDate = C.addDays(day, dinnerDay), dinners = meals.filter(function (meal) { return meal.day === dinnerDate; });
      if (!dinners.length) continue;
      var dinnerRow = element('li', 'dinner-day' + (dinnerDay === 0 ? ' dinner-today' : ''));
      var dinnerTime = element('time', '', dinnerDay === 0 ? 'Today' : labelDay(dinnerDate, { weekday: 'short' })); dinnerTime.dateTime = dinnerDate; dinnerRow.appendChild(dinnerTime);
      var names = element('span', 'dinner-name'); dinners.forEach(function (meal, i) { if (i) names.appendChild(document.createTextNode(' · ')); names.appendChild(recipeName(meal)); }); names.classList.toggle('has-recipes', !!names.querySelector('a')); dinnerRow.appendChild(names);
      $('dinner-week-list').appendChild(dinnerRow);
    }
    $('dinner-week-overlay').classList.toggle('has-recipe-links', !!$('dinner-week-list').querySelector('a'));
    $('board').classList.toggle('has-recipe-links', preferences.weeklyDinners && !!$('dinner-week-list').querySelector('a'));
    $('dinner-week-overlay').classList.toggle('few-dinners', $('dinner-week-list').children.length <= 3);
    $('dinner-week-overlay').hidden = !preferences.weeklyDinners || !$('dinner-week-list').children.length;
    document.querySelectorAll('#overlays .recipe-link').forEach(function (link) { link.tabIndex = mode === 'ambient' ? 0 : -1; });
    $('week-days').textContent = '';
    for (var i = 0; i < 7; i++) {
      var date = C.addDays(day, i), column = element('section', 'week-day'), forecast = weather.daily.filter(function (d) { return d.day === date; })[0];
      var dateBlock = element('div', 'week-date-block'); dateBlock.appendChild(element('h2', '', i === 0 ? 'Today' : labelDay(date, { weekday: 'short' }))); dateBlock.appendChild(element('span', 'week-date', labelDay(date, { month: 'short', day: 'numeric' }))); column.appendChild(dateBlock);
      var weatherNode = element('div', 'week-forecast'); if (forecast) { weatherNode.appendChild(element('strong', '', forecast.high + '°')); weatherNode.appendChild(element('span', '', forecast.low + '° low · ' + forecast.rain + '% rain')); } else weatherNode.appendChild(element('span', '', 'Forecast unavailable')); column.appendChild(weatherNode);
      var agenda = element('div', 'week-agenda'); visible.filter(function (e) { return e.day === date; }).slice(0, 2).forEach(function (e) { agenda.appendChild(eventRow(e)); }); column.appendChild(agenda);
      var planned = meals.filter(function (m) { return m.day === date; });
      var mealNode = element('div', 'week-meal'); mealNode.appendChild(element('span', '', 'DINNER'));
      if (!planned.length) mealNode.appendChild(element('p', '', 'Unplanned'));
      planned.slice(0, 1).forEach(function (m) { var name = element('p'); name.appendChild(recipeName(m, planned.length > 1 ? ' + ' + (planned.length - 1) + ' more' : '')); mealNode.appendChild(name); }); column.appendChild(mealNode); $('week-days').appendChild(column);
    }
  }
  function renderWeather() {
    $('temperature').textContent = weather.temp + '°'; $('overlay-condition').textContent = weather.text;
    var icon = weather.code >= 51 ? '<path d="M5 16h14M8 21l-1 2m6-2-1 2m6-2-1 2M6 16a4 4 0 010-8 6 6 0 0111-1 4 4 0 012 9"/>' : weather.code > 2 ? '<path d="M5 18a5 5 0 010-10 7 7 0 0113-1 5 5 0 011 11Z"/>' : '<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>';
    if (weather.code === 1 || weather.code === 2) icon = '<circle cx="8" cy="8" r="3"/><path d="M8 1v2M1 8h2M3 3l1.5 1.5M13 3l-1.5 1.5M6 20h12a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1A3.5 3.5 0 0 0 6 20Z"/>';
    $('weather-icon').innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">' + icon + '</svg>';
    $('highlow').textContent = 'High ' + weather.high + '° · Low ' + weather.low + '°';
    var source = weather.live ? (weather.stale ? 'Weather stale' : 'Updated ' + new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date(weatherUpdated))) : 'Sample weather';
    $('weather-source').textContent = source; $('weather-source').hidden = weather.live && !weather.stale; document.querySelector('.current-temp').textContent = weather.temp + '°'; document.querySelector('.current-condition').textContent = weather.text;
    document.querySelector('.current-range').textContent = 'High ' + weather.high + '° · Low ' + weather.low + '°'; document.querySelectorAll('.forecast-source').forEach(function (n) { n.textContent = preferences.location + ' · ' + source; });
    $('hourly').textContent = ''; weather.hourly.forEach(function (h) { var node = element('div', 'hour'); node.appendChild(element('span', '', h.label)); node.appendChild(element('strong', '', h.temp + '°')); node.appendChild(element('span', '', h.rain + '% rain')); $('hourly').appendChild(node); }); renderInformation();
  }
  function loadWeather() {
    if (weatherBusy) return; weatherBusy = true; weatherUpdated = Date.now(); var controller = new AbortController(), timeout = setTimeout(function () { controller.abort(); }, 12000);
    fetch('https://api.open-meteo.com/v1/forecast?latitude=' + preferences.latitude + '&longitude=' + preferences.longitude + '&current=temperature_2m,weather_code&hourly=temperature_2m,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=America%2FNew_York&forecast_days=7', { signal: controller.signal, credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (data) {
      if (!data.current || !data.daily || !data.hourly || !Number.isFinite(data.current.temperature_2m)) throw new Error();
      var start = Math.max(0, data.hourly.time.findIndex(function (t) { return t.slice(0, 13) >= data.current.time.slice(0, 13); }));
      weather = { temp: Math.round(data.current.temperature_2m), code: data.current.weather_code, text: C.condition(data.current.weather_code), high: Math.round(data.daily.temperature_2m_max[0]), low: Math.round(data.daily.temperature_2m_min[0]), live: true,
        hourly: data.hourly.time.slice(start, start + 7).map(function (t, i) { var h = Number(t.slice(11, 13)); return { label: i === 0 ? 'Now' : ((h + 11) % 12 + 1) + (h >= 12 ? ' PM' : ' AM'), temp: Math.round(data.hourly.temperature_2m[start + i]), rain: data.hourly.precipitation_probability[start + i] }; }),
        daily: data.daily.time.map(function (d, i) { return { day: d, high: Math.round(data.daily.temperature_2m_max[i]), low: Math.round(data.daily.temperature_2m_min[i]), rain: data.daily.precipitation_probability_max[i] }; }) }; renderWeather();
    }).catch(function () { weather.stale = true; renderWeather(); notify('Weather could not refresh. ' + (weather.live ? 'Showing the last forecast.' : 'Showing labeled sample weather.')); }).finally(function () { clearTimeout(timeout); weatherBusy = false; });
  }
  var fields = { interval: ['Seconds per photograph', 10, 600], inactivity: ['Return to photos after (seconds)', 15, 600], pureSeconds: ['Pure Photos duration (seconds)', 15, 3600], ambientSeconds: ['Ambient Photos duration (seconds)', 15, 3600], todaySeconds: ['Today duration (seconds)', 15, 300], weekSeconds: ['Weekly Outlook duration (seconds)', 15, 300], outlookEvery: ['Show outlook after this many photo cycles', 1, 12], nightStart: ['Dim from hour (Eastern, 0–23)', 0, 23], nightEnd: ['Dim until hour (Eastern, 0–23)', 0, 23], location: ['Weather location name'], latitude: ['Latitude', -90, 90], longitude: ['Longitude', -180, 180] };
  Object.keys(fields).forEach(function (key) { var label = element('label', '', fields[key][0]), input = element('input'); input.name = key; input.required = true; input.type = fields[key].length > 1 ? 'number' : 'text'; if (fields[key].length > 1) { input.min = fields[key][1]; input.max = fields[key][2]; input.step = key === 'latitude' || key === 'longitude' ? 'any' : '1'; } label.appendChild(input); $('preference-fields').appendChild(label); });
  var selects = { background: ['Photo background', [['evergreen', 'Original green'], ['charcoal', 'Charcoal'], ['taupe', 'Warm taupe'], ['slate', 'Slate blue'], ['ink', 'Near-black']]], fit: ['Photo layout', [['contain', 'Fit · preserve the whole photograph'], ['cover', 'Fill · may crop edges']]], layout: ['Overlay placement', [['kitchen', 'Kitchen corners · weekly dinners'], ['corners', 'Quiet corners'], ['bottom', 'Lower edge'], ['minimal', 'Essentials only']]], fontSize: ['Type size', [['normal', 'Comfortable'], ['large', 'Larger']]], matMode: ['Physical frame opening', [['auto', 'Automatic'], ['framed', '7 1/2 x 5 3/8 inch mat (landscape fill; full portraits)'], ['full', 'Unframed / full screen']]] };
  Object.keys(selects).forEach(function (key) { var label = element('label', '', selects[key][0]), select = element('select'); select.name = key; selects[key][1].forEach(function (pair) { var opt = element('option', '', pair[1]); opt.value = pair[0]; select.appendChild(opt); }); label.appendChild(select); $('preference-fields').appendChild(label); });
  var checks = { pure: 'Pure Photos', ambient: 'Ambient Photos', rotatePure: 'Automatically show unobstructed photos', today: 'Today', week: 'Weekly Outlook', clock: 'Clock', date: 'Date', temperature: 'Temperature & icon', highlow: 'Daily high & low', event: 'Next calendar event', dinner: 'Tonight’s dinner', weeklyDinners: 'Seven-day dinner overlay', shuffle: 'Shuffle album without early repeats', videos: 'Play album videos', videoSound: 'Allow clip sound after a tap', night: 'Nighttime visual dimming', liveWeather: 'Live weather', family: 'Family calendar', home: 'Home calendar', activities: 'Activities calendar' };
  Object.keys(checks).forEach(function (key) { var label = element('label'), input = element('input'); input.name = key; input.type = 'checkbox'; label.appendChild(input); label.appendChild(document.createTextNode(checks[key])); $('preference-checks').appendChild(label); });
  function closePreferences() { $('preferences').hidden = true; lastInteraction = Date.now(); if (returnFocus) returnFocus.focus(); }
  $('preferences-open').addEventListener('click', function () { returnFocus = document.activeElement; Object.keys(preferences).forEach(function (key) { var field = $('preferences-form').elements.namedItem(key); if (field) { if (field.type === 'checkbox') field.checked = !field.disabled && preferences[key]; else field.value = key === 'fit' ? effectiveFit() : preferences[key]; } }); $('photo-share').textContent = C.photoShare(preferences) + '% of automatic rotation is photographs.'; $('preferences').hidden = false; $('preferences-close').focus(); });
  $('preferences-close').addEventListener('click', closePreferences);
  $('preferences').addEventListener('keydown', function (e) { if (e.key === 'Escape') closePreferences(); if (e.key === 'Tab') { var nodes = this.querySelectorAll('button,input,select'), first = nodes[0], last = nodes[nodes.length - 1]; if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); } } });
  $('preferences-form').addEventListener('submit', function (e) { e.preventDefault(); var values = {}; Object.keys(preferences).forEach(function (key) { var f = $('preferences-form').elements.namedItem(key); if (f) values[key] = f.disabled ? preferences[key] : f.type === 'checkbox' ? f.checked : f.value; }); preferences = C.settings(values); try { localStorage.setItem('adventuresdisplay.background.v1', preferences.background); localStorage.setItem('adventuresdisplay.photo-fit.v25', preferences.fit); localStorage.setItem('adventuresdisplay.videos.v25', String(preferences.videos)); localStorage.setItem('adventuresdisplay.preferences.v3', JSON.stringify(preferences)); } catch (error) { notify('Preferences apply until this page closes; local storage is unavailable.'); } applyPreferences(); cycleStart = Date.now(); manual = false; setMode(preferredPhotoMode()); closePreferences(); if (preferences.liveWeather) loadWeather(); });
  $('refresh-weather').addEventListener('click', loadWeather);
  var backgroundColors = { evergreen: '#12251e', charcoal: '#252628', taupe: '#403832', slate: '#303e4b', ink: '#101113' };
  var backgroundFocus;
  function closeBackgrounds(resume) {
    $('background-preview').hidden = true;
    $('background-options').querySelectorAll('img').forEach(function (img) { img.removeAttribute('src'); });
    lastInteraction = lastSlide = Date.now();
    if (resume !== false) { playVideo(); if (backgroundFocus) backgroundFocus.focus(); }
  }
  function openBackgrounds() {
    if (!$('locked').hidden) return;
    backgroundFocus = document.activeElement;
    if (!$('preferences').hidden) closePreferences();
    video.pause(); video.muted = true; soundUnlocked = false;
    $('background-options').textContent = '';
    var source = layers[activeLayer].getAttribute('src');
    [['charcoal', 'Charcoal'], ['taupe', 'Warm taupe'], ['slate', 'Slate blue'], ['ink', 'Near-black']].forEach(function (shade) {
      var button = element('button', 'background-option'); button.type = 'button'; button.dataset.background = shade[0]; button.style.backgroundColor = backgroundColors[shade[0]]; button.setAttribute('aria-label', 'Use ' + shade[1] + ' background'); button.setAttribute('aria-pressed', String(preferences.background === shade[0]));
      var label = element('span', 'background-name', shade[1]); label.appendChild(element('small', '', backgroundColors[shade[0]].toUpperCase())); button.appendChild(label);
      var frame = element('span', 'background-photo'); if (source) { var img = element('img'); img.src = source; img.alt = 'Current album photograph'; frame.appendChild(img); } button.appendChild(frame);
      button.addEventListener('click', function () { preferences.background = shade[0]; try { localStorage.setItem('adventuresdisplay.background.v1', shade[0]); localStorage.setItem('adventuresdisplay.preferences.v3', JSON.stringify(preferences)); } catch (e) { notify('Background applies until this page closes.'); } applyPreferences(); closeBackgrounds(); });
      $('background-options').appendChild(button);
    });
    $('navigation').hidden = true; $('photo-controls').hidden = true;
    $('background-preview').hidden = false; $('backgrounds-close').focus(); lastInteraction = Date.now();
  }
  $('backgrounds-open').addEventListener('click', openBackgrounds);
  $('backgrounds-close').addEventListener('click', function () { closeBackgrounds(); });
  $('background-preview').addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeBackgrounds();
    if (e.key === 'Tab') { var nodes = this.querySelectorAll('button'), first = nodes[0], last = nodes[nodes.length - 1]; if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); } }
  });
  function framedMat() { return preferences.matMode === 'framed' && matchMedia('(orientation:landscape)').matches || preferences.matMode === 'auto' && matchMedia('(width:1024px) and (max-height:768px) and (orientation:landscape) and (any-pointer:coarse)').matches; }
  function effectiveFit() { var choice; try { choice = localStorage.getItem('adventuresdisplay.photo-fit.v25'); } catch (e) {} if (choice === 'contain' || choice === 'cover') return choice; return framedMat() ? 'cover' : preferences.fit; }
  // Natural dimensions are available after decoding. Keep each layer's own
  // fit during a crossfade, so portrait photos never inherit landscape bleed.
  function applyStillFit(photo, fit) {
    var portrait = framedMat() && photo.naturalWidth > 0 && photo.naturalHeight > photo.naturalWidth;
    photo.classList.toggle('portrait-fit', portrait);
    photo.style.objectFit = portrait ? 'contain' : fit;
  }
  function applyPhotoFit() { var fit = effectiveFit(); document.documentElement.dataset.photoFit = fit; layers.forEach(function (p) { applyStillFit(p, fit); }); video.style.objectFit = fit; }
  layers.forEach(function (p) { p.addEventListener('load', function () { applyStillFit(p, effectiveFit()); }); });
  window.addEventListener('resize', applyPhotoFit);
  function applyPreferences() { applySafety(); document.documentElement.dataset.matMode = preferences.matMode; document.documentElement.style.setProperty('--frame-background', backgroundColors[preferences.background]); applyPhotoFit(); if (!preferences.videoSound) { video.muted = true; soundUnlocked = false; } if (!videosAllowed() && (videoActive || videoItemIndex >= 0)) { cancelPhotoLoad(); stopVideo(true); currentPhoto = -1; photoBusy = false; changePhoto(1); } soundControl(); $('board').className = 'layout-' + preferences.layout + (preferences.fontSize === 'large' ? ' large-type' : '');
    ['clock', 'date', 'highlow'].forEach(function (key) { $(key).hidden = !preferences[key]; }); document.querySelector('.weather-overlay').hidden = !preferences.temperature; $('event-overlay').hidden = !preferences.event; $('dinner-overlay').hidden = !preferences.dinner || preferences.weeklyDinners; $('dinner-week-overlay').hidden = !preferences.weeklyDinners;
    document.querySelectorAll('button[data-mode]').forEach(function (b) { b.hidden = !preferences[b.dataset.mode]; }); renderInformation(); updateClock(); }
  function updateClock() { var now = new Date(); $('clock').textContent = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(now).replace(/\s[AP]M$/, ''); $('clock').dateTime = now.toISOString(); $('date').textContent = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' }).format(now); document.querySelectorAll('.date-label').forEach(function (n) { n.textContent = $('date').textContent; }); var h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' }).format(now)); var night = preferences.nightStart > preferences.nightEnd ? h >= preferences.nightStart || h < preferences.nightEnd : h >= preferences.nightStart && h < preferences.nightEnd; $('night-shade').hidden = !preferences.night || !night; var d = C.zonedDay(now); if (d !== day) { day = d; if (demo) { events = C.sampleEvents(day); meals = C.sampleMeals(day); } renderInformation(); } }
  var lastSyncNotice = '';
  function syncNotice(data) {
    var status = data.sourceStatus, message = '';
    if (status) {
      if (status.meals === 'failed') message = 'Dinner plan could not refresh. Showing the last saved meals.';
      else if (status.calendars === 'failed') message = 'Calendar could not refresh. Showing the last saved events.';
      else if (status.photos === 'unavailable') message = 'Apple album is temporarily unavailable. Continuing saved photos.';
      else if (status.photos === 'media-error') message = 'A new album item could not be imported. Continuing saved photos.';
      else if (status.photos === 'importing' && data.photoProgress) message = 'Adding album photos · ' + data.photoProgress.ready + ' of ' + data.photoProgress.total + ' ready';
      else if (status.photos === 'partial') message = 'Some album items could not be imported. Continuing available photos.';
    } else if (data.stale) message = 'A source could not sync. Showing last saved information.';
    if (message && message !== lastSyncNotice) notify(message);
    lastSyncNotice = message;
  }
  function loadSnapshot() {
    if (snapshotBusy) return; snapshotBusy = true; var abort = new AbortController(), deadline = setTimeout(function () { abort.abort(); }, 25000); snapshotTime = Date.now(); fetch('/api/snapshot', { credentials: 'same-origin', cache: 'no-store', headers: safeFrame() ? {'X-Adventures-Photos-Only':'1'} : {}, signal: abort.signal }).then(function (r) { if(r.status !== 401)return r; return window.AdventuresDeviceAuth.recover().then(function (restored) { return restored ? fetch('/api/snapshot', {credentials:'same-origin',cache:'no-store',headers:safeFrame()?{'X-Adventures-Photos-Only':'1'}:{},signal:abort.signal}) : r; }); }).then(function (r) { if (r.status === 401) { lockDisplay(); throw new Error(); } if (!r.ok) throw new Error(); return r.json(); }).then(function (data) {
      if (!data || data.demo) return; window.AdventuresDeviceAuth.ensure(); demo = false; $('demo-status').hidden = true; offlineLeaseUntil = data.offlineLeaseUntil || 0; offlineSnapshot = !!data.offline; $('locked').hidden = true; $('connection-lost').hidden = true; events = data.events || []; meals = data.meals || []; $('sample-label').textContent = data.stale ? 'Sync interrupted · last saved information' : 'Household display'; $('data-source').textContent = data.stale ? 'Last saved information · sync interrupted' : 'Household calendars & Plan to Eat';
      if (data.preferences) { var deviceMatMode = preferences.matMode; preferences = C.settings(data.preferences); preferences.matMode = deviceMatMode; try { var deviceBackground = localStorage.getItem('adventuresdisplay.background.v1'); if (Object.prototype.hasOwnProperty.call(backgroundColors, deviceBackground)) preferences.background = deviceBackground; var deviceFit = localStorage.getItem('adventuresdisplay.photo-fit.v25'); if (deviceFit === 'contain' || deviceFit === 'cover') preferences.fit = deviceFit; var deviceVideos = localStorage.getItem('adventuresdisplay.videos.v25'); if (deviceVideos === 'true' || deviceVideos === 'false') preferences.videos = deviceVideos === 'true'; } catch (e) { /* Use household defaults when storage is unavailable. */ } applyPreferences(); }
      $('demo-video').hidden = true;
      if (Array.isArray(data.photos)) {
        var changed = data.photos.length !== photos.length || data.photos.some(function (p, i) { return !photos[i] || p.id !== photos[i].id || p.src !== photos[i].src; });
        var oldStill = photos.find(function (p) { return p.id === displayedStillId; });
        if (changed) {
          cancelPhotoLoad(); stopVideo(true); failedStills = Object.create(null); photos = data.photos; photoShuffle = C.createPhotoShuffle();
          currentPhoto = photos.findIndex(function (p) { return oldStill && p.id === oldStill.id && p.src === oldStill.src; });
          if (currentPhoto < 0) {
            photoHistory = []; historyPosition = -1;
            showPhotoFallback(photos.length ? 'Loading your album.' : 'Your album is empty. Connect a photo source in administration.');
            if (photos.length) changePhoto(1);
          }
        } else photos = data.photos;
        $('photo-count').textContent = photos.length ? Math.max(1, currentPhoto + 1) + ' / ' + photos.length : 'No album items';
      }
      setMode(preferences[mode] ? mode : preferredPhotoMode()); renderInformation(); syncNotice(data);
    }).catch(function () { if (!demo && $('locked').hidden && (!offlineLeaseUntil || offlineLeaseUntil <= Date.now())) reconnectDisplay(); }).then(function () { clearTimeout(deadline); snapshotBusy = false; });
  }
  function reconnectDisplay() {
    closeBackgrounds(false); $('preferences').hidden = true; $('connection-lost').hidden = false; video.pause(); video.muted = true; soundUnlocked = false;
    $('photos').hidden = true; $('today').hidden = true; $('week').hidden = true;
    $('navigation').hidden = true; $('photo-controls').hidden = true;
  }
  $('retry-connection').addEventListener('click', loadSnapshot);
  function lockDisplay() { cancelPhotoLoad(); displayedStillId = null; $('demo-status').hidden = true; $('connection-lost').hidden = true; returnFromRecipe(); closeBackgrounds(false); $('locked').hidden = false; $('photos').hidden = true; photoToken++; stopVideo(true); photoShuffle = C.createPhotoShuffle(); photoHistory = []; historyPosition = -1; events = []; meals = []; photos = []; layers.forEach(function (layer) { layer.removeAttribute('src'); layer.alt = ''; }); renderInformation(); }
  function tick() { if (!$('preferences').hidden) playbackInfo(); var now = Date.now(); checkRecipeReturn(); updateClock(); stillHealth();
    recoverPresentation();
    if (videoActive && !paused && !recipeDeadline && $('background-preview').hidden && $('locked').hidden && $('connection-lost').hidden && videoDeadline && now >= videoDeadline) finishVideo('Continuing with photos after a video interruption.', true);
    if (!$('connection-lost').hidden && now - snapshotTime >= 15000) loadSnapshot(); if (!document.hidden && $('locked').hidden && $('connection-lost').hidden) {
    if (!demo && (offlineSnapshot || !navigator.onLine) && (!offlineLeaseUntil || offlineLeaseUntil <= now)) { reconnectDisplay(); return; }
    if (!manual && $('preferences').hidden && $('background-preview').hidden && !videoActive) { var scheduled = C.modeAt(preferences, (now - cycleStart) / 1000); if (mode !== scheduled) setMode(scheduled); }
    if ((mode === 'pure' || mode === 'ambient') && !paused && !videoActive && $('background-preview').hidden && now - lastSlide >= preferences.interval * 1000) changePhoto(1);
    videoHealth(now);
    if (now - lastInteraction > preferences.inactivity * 1000) { if (!$('background-preview').hidden) closeBackgrounds(); if (!$('preferences').hidden) closePreferences(); if (manual) { manual = false; cycleStart = now; setMode(preferredPhotoMode()); } $('navigation').hidden = true; $('photo-controls').hidden = true; }
    else if (now - lastInteraction > 8000) { $('navigation').hidden = true; $('photo-controls').hidden = true; }
    if (preferences.liveWeather && now - weatherUpdated >= 900000 && navigator.onLine) loadWeather();
        // Reclaim long-lived WebKit resources while the authorized legacy iPad is idle and online.
    if (now - loadedAt >= (safeFrame() ? 5400000 : 21600000) && navigator.onLine && !demo && !offlineSnapshot && !snapshotBusy && !photoBusy && !videoActive && !manual && !paused && !recipeDeadline && $('preferences').hidden && $('background-preview').hidden && now - lastInteraction > preferences.inactivity * 1000 && /iPad|MacIntel/.test(navigator.platform) && (navigator.maxTouchPoints > 1 || /iPad/.test(navigator.userAgent)) && /Version\/15\.|CPU OS 15_/.test(navigator.userAgent)) { window.location.reload(); return; }
    if (now - snapshotTime >= 900000 && navigator.onLine) loadSnapshot();
  } }
  document.addEventListener('visibilitychange', function () { if (document.hidden) { video.pause(); video.muted = true; soundUnlocked = false; } else { checkRecipeReturn(); lastSlide = Date.now(); updateClock(); videoHealth(Date.now()); if (videoActive) { videoProgressAt = Date.now(); playVideo(); } if (Date.now() - snapshotTime > 900000) loadSnapshot(); } });
  window.addEventListener('online', function () { loadSnapshot(); if (preferences.liveWeather) loadWeather(); });
  window.addEventListener('offline', function () { notify('Offline · using saved photographs. Information may be out of date.'); });
  applyPreferences(); renderWeather(); setMode(preferredPhotoMode()); loadSnapshot(); if (preferences.liveWeather) loadWeather();
  function healthyTick() { try { tick(); if (window.AdventuresWatchdog) window.AdventuresWatchdog.beat(); } catch (e) { /* Independent watchdog exposes recovery if the tick keeps failing. */ } }
  setInterval(healthyTick, 1000);
  document.documentElement.dataset.displayVersion = 'kiosk-26'; stillHealth(); playbackInfo(); if (window.AdventuresWatchdog) window.AdventuresWatchdog.beat();
  if ($('video-player-choice')) {
    $('video-player-choice').value = playerChoice();
    $('video-player-choice').addEventListener('change', function () {
      if (forcedPhotoMode()) { applySafety(); return; }
      try { localStorage.setItem('adventuresdisplay.video-player.v1', this.value); localStorage.setItem('adventuresdisplay.video-policy.v23', '1'); } catch (e) { notify('This browser could not save the player choice.'); return; }
      cancelPhotoLoad(); stopVideo(true); if (inlinePlayer) { inlinePlayer.dispose(); inlinePlayer = null; }
      applySafety(); video.removeAttribute('data-renderer'); layers[activeLayer].classList.add('active'); lastSlide = Date.now(); playbackEvent('Player choice changed to ' + this.value); notify('Player choice saved. Applies to the next video.');
    });
    $('test-video').addEventListener('click', function () {
      if (!$('locked').hidden || !$('connection-lost').hidden) return;
      if (!videosAllowed()) { notify('Video playback is off in this mode. Photos remain active.'); return; }
      var next = -1; for (var offset = 1; offset <= photos.length; offset++) { var index = (Math.max(0, currentPhoto) + offset) % photos.length; if (photos[index].type === 'video') { next = index; break; } }
      if (next < 0) { notify('No videos are available in this album.'); return; }
      cancelPhotoLoad(); stopVideo(true); delete blockedVideos[photos[next].id]; videoSafety.failures = []; videoSafety.pausedUntil = 0; saveVideoSafety(); closePreferences(); changePhoto(1, next); reveal();
    });
    $('reload-display').addEventListener('click', reloadDisplay);
  }
  function inspectWorker() {
    if (!navigator.serviceWorker.controller) return;
    try {
      var channel = new MessageChannel();
      channel.port1.onmessage = function (e) { if (e.data && /^kiosk-[0-9]+$/.test(e.data.build)) { workerBuild = e.data.build; playbackInfo(); } channel.port1.close(); };
      navigator.serviceWorker.controller.postMessage({type:'BUILD'}, [channel.port2]);
      setTimeout(function () { channel.port1.close(); }, 3000);
    } catch (e) {}
  }
  function reloadDisplay() {
    if (!workerRegistration || !navigator.onLine) { window.location.reload(); return; }
    var finished = false;
    function reloadOnce() { if (!finished) { finished = true; window.location.reload(); } }
    navigator.serviceWorker.addEventListener('controllerchange', reloadOnce, {once:true});
    setTimeout(reloadOnce, 5000);
    function activateWaiting() {
      if (workerRegistration.waiting) { workerRegistration.waiting.postMessage({type:'ACTIVATE'}); return; }
      var installing = workerRegistration.installing;
      if (installing) installing.addEventListener('statechange', function () { if (installing.state === 'installed') activateWaiting(); else if (installing.state === 'redundant') reloadOnce(); });
      else reloadOnce();
    }
    workerRegistration.update().then(activateWaiting, activateWaiting);
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', {updateViaCache:'none'}).then(function (r) { workerRegistration = r; inspectWorker(); r.update().catch(function () {}); }).catch(function () { /* The online frame remains available. */ });
    navigator.serviceWorker.addEventListener('controllerchange', inspectWorker);
  }
})();
