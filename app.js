(function () {
  'use strict';

  var OFFICIAL_INDEX = 'https://fossrevive.github.io/fdroid-repo/repo/index-v2.json';
  var DEV_INDEX = 'https://fossrevive.github.io/fdroid-repo/dev/repo/index-v2.json';
  var SITE_URL = 'https://fossrevive.github.io/';
  var SHARE_TEXT = 'FOSSRevive — Offline-first, modular, zero-telemetry Android & AI utilities (F-Droid / Neo Store / Obtainium).';

  var ECO_DETAILS = {
    core: {
      title: 'Madhumangal Core (io.github.fossrevive.madhumangal)',
      body: 'Offline-first personal memory, voice autopilot, and on-screen OCR engine. Keeps a lean madhu-contract provider entry point so Assistant Manager drives it cleanly without duplicating switcher UI.'
    },
    contract: {
      title: 'madhu-contract (Typed IPC & Security)',
      body: 'Shared Kotlin contract defining EcosystemPackages, VoiceEngineContract, ScreenQrContract, DbInspectorContract, and strict CallerAuthSpec signature verification across every companion app.'
    },
    host: {
      title: 'Assistant Manager (io.github.fossrevive.assistant)',
      body: 'Zero-INTERNET multi-assistant slot hub and plugin orchestrator. Routes VoiceInteraction triggers, external assistant slots, and screen context to Madhumangal and companion plugins.'
    },
    plugins: {
      title: 'Modular Plugins (QR · STT · Toggles · DataLab)',
      body: 'Each capability installs independently with zero INTERNET permission: Madhu QR (UPI/QR scanner), Madhu STT (offline Sherpa-ONNX), Madhu Toggles (Quick Settings), and Madhu DataLab (embeddings & microscopic SQLite/Room lab).'
    },
    keyboard: {
      title: 'Unexpected Keyboard Next (io.github.fossrevive.keyboard.uk)',
      body: 'Standalone GPL-3.0 fork of Unexpected Keyboard with offline visual layout maker and SAF JSON backup. Installs side-by-side with upstream juloo.keyboard2; nightly-* builds are Obtainium-only.'
    }
  };

  var state = { catalog: null, filter: 'all' };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    var btn = document.getElementById('themeToggle');
    if (btn) btn.textContent = theme === 'dark' ? 'Light' : 'Dark';
    try { localStorage.setItem('fossrevive_theme', theme); } catch (_) {}
  }

  function initTheme() {
    var preferred = 'dark';
    try {
      var saved = localStorage.getItem('fossrevive_theme');
      if (saved === 'light' || saved === 'dark') preferred = saved;
      else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) preferred = 'light';
    } catch (_) {}
    applyTheme(preferred);
    var btn = document.getElementById('themeToggle');
    if (btn) {
      btn.addEventListener('click', function () {
        applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
      });
    }
  }

  function renderQrInto(elId, value, size) {
    var el = document.getElementById(elId);
    if (!el || !window.FossQR) return;
    try {
      el.innerHTML = window.FossQR.renderSvgString(value, { size: size || 176, margin: 2 });
    } catch (_) {
      el.textContent = 'QR unavailable';
    }
  }

  function extractIndexVersions(indexJson) {
    var map = {};
    var pkgs = indexJson && indexJson.packages;
    if (!pkgs || typeof pkgs !== 'object') return map;
    Object.keys(pkgs).forEach(function (pkgId) {
      var versions = pkgs[pkgId] && pkgs[pkgId].versions;
      if (!versions || typeof versions !== 'object') return;
      var bestCode = -1, bestName = '', bestLog = '';
      Object.keys(versions).forEach(function (vk) {
        var v = versions[vk];
        var m = v && v.manifest;
        var code = m && Number(m.versionCode) || 0;
        if (code >= bestCode) {
          bestCode = code;
          bestName = m && m.versionName ? String(m.versionName) : '';
          var wn = v && v.whatsNew;
          if (wn && typeof wn === 'object') {
            bestLog = String(wn['en-US'] || wn[Object.keys(wn)[0]] || '').trim();
          }
        }
      });
      if (bestName) map[pkgId] = { version: bestName, changelog: bestLog };
    });
    return map;
  }

  function matchesFilter(role, filter) {
    if (filter === 'all') return true;
    if (filter === 'core') return role === 'core' || role === 'host';
    return role === filter;
  }

  function renderApps() {
    var grid = document.getElementById('appsGrid');
    if (!grid || !state.catalog) return;
    var apps = (state.catalog.apps || []).filter(function (a) { return matchesFilter(a.role, state.filter); });
    grid.innerHTML = apps.map(function (a) {
      var chClass = a.channel && a.channel.indexOf('official') !== -1 ? 'official' : 'dev';
      var chLabel = a.channel === 'official+dev' ? 'Official + Dev' : (a.channel === 'official' ? 'Official' : 'Dev');
      return (
        '<article class="card">' +
          '<div class="app-top">' +
            '<h3>' + esc(a.name) + '</h3>' +
            '<span class="badge ' + chClass + '">' + esc(chLabel) + '</span>' +
          '</div>' +
          '<p class="muted">' + esc(a.summary) + '</p>' +
          '<div class="meta-row">' +
            '<span><strong>v' + esc(a.version) + '</strong></span>' +
            '<span><code>' + esc(a.package_id) + '</code></span>' +
          '</div>' +
          '<div class="meta-row"><span>' + esc(a.license) + ' · ' + esc(a.permissions_note) + '</span></div>' +
          (a.changelog ? '<p class="muted" style="font-size:0.84rem;margin:2px 0 0;"><em>Latest:</em> ' + esc(a.changelog) + '</p>' : '') +
          '<div class="app-actions">' +
            '<a class="btn sm" href="' + esc(a.repo) + '/releases">Releases</a>' +
            '<a class="btn secondary sm" href="' + esc(a.repo) + '">Source</a>' +
          '</div>' +
        '</article>'
      );
    }).join('');
  }

  function setSyncPill(text, live) {
    var el = document.getElementById('syncStatus');
    if (!el) return;
    el.textContent = text;
    el.className = 'sync-pill' + (live ? ' live' : '');
  }

  function mergeLive(catalog, offMap, devMap) {
    var liveHits = 0;
    (catalog.apps || []).forEach(function (a) {
      var cands = [
        a.package_id, a.beta_package_id, a.dev_package_id,
        (a.package_id || '').replace('datalab', 'dbviewer').replace('keyboard.uk', 'unexpectednext'),
        (a.dev_package_id || '').replace('datalab', 'dbviewer').replace('keyboard.uk', 'unexpectednext'),
      ].filter(Boolean);
      var offHit = null, devHit = null;
      for (var i = 0; i < cands.length; i++) {
        if (!offHit && offMap[cands[i]]) offHit = offMap[cands[i]];
        if (!devHit && devMap[cands[i]]) devHit = devMap[cands[i]];
      }
      var chosen = offHit || devHit;
      if (chosen) {
        liveHits++;
        a.version = chosen.version;
        if (chosen.changelog) a.changelog = chosen.changelog;
      }
      if (offHit && devHit) a.channel = 'official+dev';
      else if (offHit) a.channel = 'official';
      else if (devHit) a.channel = 'dev';
    });
    return liveHits;
  }

  function loadCatalog() {
    fetch('data/catalog.json')
      .then(function (r) { return r.json(); })
      .then(function (cat) {
        state.catalog = cat;
        if (cat.fingerprint_sha256) {
          var fpEl = document.getElementById('repoFingerprint');
          if (fpEl) fpEl.textContent = cat.fingerprint_sha256;
          var offUrl = (cat.official_repo_url || 'https://fossrevive.github.io/fdroid-repo/repo');
          var devUrl = (cat.dev_repo_url || 'https://fossrevive.github.io/fdroid-repo/dev/repo');
          var fpClean = cat.fingerprint_sha256.replace(/\s+/g, '');
          var offLink = document.getElementById('officialDeepLink');
          var devLink = document.getElementById('devDeepLink');
          if (offLink) offLink.href = offUrl + '?fingerprint=' + encodeURIComponent(fpClean);
          if (devLink) devLink.href = devUrl + '?fingerprint=' + encodeURIComponent(fpClean);
          renderQrInto('qrOfficial', offUrl + '?fingerprint=' + fpClean, 176);
          renderQrInto('qrDev', devUrl + '?fingerprint=' + fpClean, 176);
        }
        renderApps();
        setSyncPill('Offline fallback catalog', false);
        return Promise.all([
          fetch(OFFICIAL_INDEX).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
          fetch(DEV_INDEX).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
        ]);
      })
      .then(function (results) {
        if (!results) return;
        var offMap = extractIndexVersions(results[0]);
        var devMap = extractIndexVersions(results[1]);
        var hits = mergeLive(state.catalog, offMap, devMap);
        if (hits > 0) {
          renderApps();
          setSyncPill('Live F-Droid Sync (' + hits + '/7)', true);
        }
      })
      .catch(function () {
        setSyncPill('Fallback unavailable', false);
      });
  }

  function loadSupport() {
    var box = document.getElementById('upiContent');
    if (!box) return;
    fetch('data/support.json')
      .then(function (r) { return r.json(); })
      .then(function (cfg) {
        var upiId = String((cfg && cfg.upi_id) || '').trim();
        var payee = String((cfg && cfg.payee_name) || 'FOSSRevive').trim();
        var note = String((cfg && cfg.note) || 'Support FOSSRevive').trim();
        if (!upiId) {
          box.className = 'support-status';
          box.innerHTML =
            '<strong>Not configured yet.</strong><br/>' +
            'Configure your real UPI ID in <code>data/support.json</code> (<code>upi_id</code>, <code>payee_name</code>, <code>note</code>) to automatically enable the client-side SVG QR, Copy UPI ID button, and mobile Pay via UPI App link.';
          return;
        }
        var upiUri = 'upi://pay?pa=' + encodeURIComponent(upiId) +
          '&pn=' + encodeURIComponent(payee) +
          '&tn=' + encodeURIComponent(note) +
          '&cu=INR';
        box.className = '';
        box.innerHTML =
          '<div id="qrUpi" class="qr-box" aria-label="UPI payment QR code"></div>' +
          '<div class="copy-row" style="margin-top:8px;">' +
            '<code id="upiIdText">' + esc(upiId) + '</code>' +
            '<button id="copyUpiBtn" class="btn secondary sm" type="button">Copy UPI ID</button>' +
          '</div>' +
          '<div class="app-actions">' +
            '<a class="btn green sm" href="' + esc(upiUri) + '">Pay via UPI App</a>' +
          '</div>';
        renderQrInto('qrUpi', upiUri, 176);
        var copyBtn = document.getElementById('copyUpiBtn');
        if (copyBtn) copyBtn.addEventListener('click', function () { copyText(upiId, copyBtn); });
      })
      .catch(function () {
        box.textContent = 'Configure data/support.json to enable UPI support.';
      });
  }

  function copyText(txt, btn) {
    var orig = btn ? btn.textContent : '';
    var done = function () {
      if (!btn) return;
      btn.textContent = 'Copied!';
      setTimeout(function () { btn.textContent = orig; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done).catch(function () {});
    } else {
      var ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (_) {}
      document.body.removeChild(ta);
      done();
    }
  }

  function initControls() {
    document.querySelectorAll('.filter-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        state.filter = btn.getAttribute('data-filter') || 'all';
        renderApps();
      });
    });

    function showEco(key) {
      var detail = ECO_DETAILS[key] || ECO_DETAILS.core;
      var box = document.getElementById('ecoDetail');
      if (box) box.innerHTML = '<strong>' + esc(detail.title) + '</strong><p class="muted" style="margin:6px 0 0;">' + esc(detail.body) + '</p>';
      document.querySelectorAll('.eco-node').forEach(function (n) {
        var on = n.getAttribute('data-eco') === key;
        n.classList.toggle('active', on);
        n.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    document.querySelectorAll('.eco-node').forEach(function (n) {
      n.addEventListener('click', function () { showEco(n.getAttribute('data-eco')); });
      n.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); showEco(n.getAttribute('data-eco')); }
      });
    });
    showEco('core');

    document.querySelectorAll('[data-copy-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.getAttribute('data-copy-target'));
        if (target) copyText(target.textContent.trim(), btn);
      });
    });

    var shareBtn = document.getElementById('shareBtn');
    var copyShareBtn = document.getElementById('copyShareBtn');
    var shareFb = document.getElementById('shareFeedback');
    if (shareBtn) {
      shareBtn.addEventListener('click', function () {
        if (navigator.share) {
          navigator.share({ title: 'FOSSRevive', text: SHARE_TEXT, url: SITE_URL })
            .then(function () { if (shareFb) shareFb.textContent = 'Shared—thank you!'; })
            .catch(function () {});
        } else {
          copyText(SITE_URL, shareBtn);
          if (shareFb) shareFb.textContent = 'Link copied to clipboard!';
        }
      });
    }
    if (copyShareBtn) {
      copyShareBtn.addEventListener('click', function () {
        copyText(SITE_URL, copyShareBtn);
        if (shareFb) shareFb.textContent = 'Link copied: ' + SITE_URL;
      });
    }
  }

  initTheme();
  initControls();
  renderQrInto('qrOfficial', 'https://fossrevive.github.io/fdroid-repo/repo', 176);
  renderQrInto('qrDev', 'https://fossrevive.github.io/fdroid-repo/dev/repo', 176);
  loadCatalog();
  loadSupport();
})();
