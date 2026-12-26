// Maritime sound & ambient atmosphere manager (renderer only, local assets/sounds/*.mp3).
const bsmaAudio = (() => {
  const STORAGE_KEY = 'bsma_audio';
  const SOUND_BASE = '../../assets/sounds/';

  const DEFAULT_PREFS = {
    enabled: true,
    uiEnabled: true,
    hoverEnabled: true,
    alertsEnabled: true,
    ambientEnabled: false,
    ambientTrack: 'waves',
    sfxVolume: 0.28,
    ambientVolume: 0.14,
  };

  const SFX_CATALOG = {
    helmTurn: { file: 'helm-turn.mp3', group: 'ui', gain: 0.9, cooldown: 180 },
    uiClick: { file: 'ui-click.mp3', group: 'ui', gain: 0.65, cooldown: 50 },
    uiHover: { file: 'ui-hover.mp3', group: 'hover', gain: 0.32, cooldown: 95 },
    sidebarSlide: { file: 'sidebar-slide.mp3', group: 'ui', gain: 0.72, cooldown: 160 },
    modalOpen: { file: 'modal-open.mp3', group: 'ui', gain: 0.75, cooldown: 140 },
    syncSonar: { file: 'sync-sonar.mp3', group: 'alerts', gain: 0.8, cooldown: 400 },
    syncBell: { file: 'sync-bell.mp3', group: 'alerts', gain: 0.85, cooldown: 500 },
    newMark: { file: 'new-mark.mp3', group: 'alerts', gain: 0.9, cooldown: 350 },
    goalReached: { file: 'goal-reached.mp3', group: 'alerts', gain: 0.9, cooldown: 400 },
    warningHorn: { file: 'warning-horn.mp3', group: 'alerts', gain: 0.65, cooldown: 900 },
    errorTone: { file: 'error-tone.mp3', group: 'alerts', gain: 0.8, cooldown: 400 },
    inboxDrop: { file: 'inbox-drop.mp3', group: 'alerts', gain: 0.85, cooldown: 350 },
    pdfDownload: { file: 'pdf-download.mp3', group: 'alerts', gain: 0.9, cooldown: 200 },
    libraryOpen: { file: 'library-open.mp3', group: 'ui', gain: 0.82, cooldown: 200 },
  };

  const AMBIENT_TRACKS = [
    { id: 'waves', file: 'ambient-waves.mp3', labelKey: 'ambientWaves', fallback: 'Shore Waves' },
    { id: 'harbor', file: 'ambient-harbor.mp3', labelKey: 'ambientHarbor', fallback: 'Night Ocean' },
    { id: 'rain', file: 'ambient-rain.mp3', labelKey: 'ambientRain', fallback: 'Cabin Rain' },
    { id: 'ship', file: 'ambient-ship.mp3', labelKey: 'ambientShip', fallback: 'Wooden Hull' },
  ];

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_PREFS,
        ...parsed,
        sfxVolume: clamp(Number(parsed.sfxVolume ?? DEFAULT_PREFS.sfxVolume), 0, 1),
        ambientVolume: clamp(Number(parsed.ambientVolume ?? DEFAULT_PREFS.ambientVolume), 0, 1),
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function clamp(v, min, max) {
    return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
  }

  let prefs = loadPrefs();
  const sfxTemplates = new Map();
  const lastPlayed = new Map();
  let lastSpecializedAt = 0;
  let lastHoveredEl = null;

  let ambientAudio = null;
  let ambientCurrentId = null;
  let ambientFadeRaf = null;
  let unlocked = false;

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }

  function getTemplate(name) {
    const entry = SFX_CATALOG[name];
    if (!entry) return null;
    if (!sfxTemplates.has(name)) {
      const a = new Audio(SOUND_BASE + entry.file);
      a.preload = 'auto';
      sfxTemplates.set(name, a);
    }
    return sfxTemplates.get(name);
  }

  function groupAllowed(group) {
    if (!prefs.enabled) return false;
    if (group === 'hover') return prefs.uiEnabled && prefs.hoverEnabled;
    if (group === 'ui') return prefs.uiEnabled;
    if (group === 'alerts') return prefs.alertsEnabled;
    return true;
  }

  function play(name, { force = false } = {}) {
    const entry = SFX_CATALOG[name];
    if (!entry) return;
    if (!force && !groupAllowed(entry.group)) return;
    const now = performance.now();
    if (!force && now - (lastPlayed.get(name) || 0) < entry.cooldown) return;

    const baseVol = force ? Math.max(0.2, prefs.sfxVolume) : prefs.sfxVolume;
    const volume = clamp(baseVol * entry.gain, 0, 1);
    if (volume <= 0.001) return;

    lastPlayed.set(name, now);
    if (name !== 'uiClick' && name !== 'uiHover') {
      lastSpecializedAt = now;
    }

    const template = getTemplate(name);
    if (!template) return;
    try {
      // Clone only when overlapping so rapid sounds never cut each other off harshly.
      const inst = template.paused ? template : template.cloneNode(true);
      inst.volume = volume;
      inst.currentTime = 0;
      const p = inst.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // ignore playback errors
    }
  }

  function cancelAmbientFade() {
    if (ambientFadeRaf !== null) {
      cancelAnimationFrame(ambientFadeRaf);
      ambientFadeRaf = null;
    }
  }

  function fadeAmbient(targetVol, durationMs, onDone) {
    if (!ambientAudio) {
      onDone?.();
      return;
    }
    cancelAmbientFade();
    const startVol = ambientAudio.volume;
    const target = clamp(targetVol, 0, 1);
    const start = performance.now();

    function step(now) {
      if (!ambientAudio) return;
      const t = Math.min(1, Math.max(0, (now - start) / durationMs));
      const eased = 1 - (1 - t) ** 2;
      ambientAudio.volume = clamp(startVol + (target - startVol) * eased, 0, 1);
      if (t < 1) {
        ambientFadeRaf = requestAnimationFrame(step);
      } else {
        ambientFadeRaf = null;
        onDone?.();
      }
    }
    ambientFadeRaf = requestAnimationFrame(step);
  }

  function syncAmbient() {
    const shouldPlay = prefs.enabled && prefs.ambientEnabled && prefs.ambientVolume > 0.001;
    const track = AMBIENT_TRACKS.find((x) => x.id === prefs.ambientTrack) || AMBIENT_TRACKS[0];

    if (!shouldPlay) {
      if (ambientAudio && !ambientAudio.paused) {
        const audioRef = ambientAudio;
        fadeAmbient(0, 320, () => {
          if (audioRef === ambientAudio && !(prefs.enabled && prefs.ambientEnabled)) {
            audioRef.pause();
          }
        });
      }
      return;
    }

    if (!ambientAudio || ambientCurrentId !== track.id) {
      const oldAudio = ambientAudio;
      if (oldAudio) {
        try {
          oldAudio.pause();
          oldAudio.currentTime = 0;
        } catch {
          // ignore
        }
      }
      ambientCurrentId = track.id;
      ambientAudio = new Audio(SOUND_BASE + track.file);
      ambientAudio.loop = true;
      ambientAudio.preload = 'auto';
      ambientAudio.volume = 0;
    }

    const playPromise = ambientAudio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          unlocked = true;
          fadeAmbient(prefs.ambientVolume, 550);
        })
        .catch(() => {
          // Autoplay blocked until first user gesture; listener below will retry.
        });
    } else {
      fadeAmbient(prefs.ambientVolume, 550);
    }
  }

  function updateToggleButton() {
    const btn = document.getElementById('audio-toggle-btn');
    if (!btn) return;
    const on = Boolean(prefs.enabled);
    btn.classList.toggle('is-muted', !on);
    btn.setAttribute('aria-pressed', String(on));
    const onIcon = btn.querySelector('.audio-icon-on');
    const offIcon = btn.querySelector('.audio-icon-off');
    if (onIcon) onIcon.classList.toggle('hidden', !on);
    if (offIcon) offIcon.classList.toggle('hidden', on);
  }

  function setPrefs(patch = {}) {
    prefs = {
      ...prefs,
      ...patch,
    };
    prefs.sfxVolume = clamp(Number(prefs.sfxVolume), 0, 1);
    prefs.ambientVolume = clamp(Number(prefs.ambientVolume), 0, 1);
    savePrefs();
    updateToggleButton();
    syncAmbient();
  }

  function toggleMaster() {
    const next = !prefs.enabled;
    setPrefs({ enabled: next });
    if (next) play('uiClick', { force: true });
    return next;
  }

  function resetPrefs() {
    prefs = { ...DEFAULT_PREFS };
    savePrefs();
    updateToggleButton();
    syncAmbient();
  }

  // Unlock audio & start ambient (if enabled) on first gesture.
  function handleFirstGesture() {
    if (unlocked) return;
    unlocked = true;
    if (prefs.enabled && prefs.ambientEnabled) {
      syncAmbient();
    }
  }

  // Delegated UI hover & click feedback with priority suppression for specialized sounds.
  function bindGlobalListeners() {
    document.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    document.addEventListener('keydown', handleFirstGesture, { passive: true });

    document.getElementById('audio-toggle-btn')?.addEventListener('click', () => {
      toggleMaster();
      const masterCb = document.getElementById('audio-enabled-toggle');
      if (masterCb) masterCb.checked = prefs.enabled;
    });

    document.addEventListener('pointerover', (e) => {
      const target = e.target.closest('.nav-item, .btn-primary, .preset-btn, .goal-grade-btn, .audio-track-btn');
      if (!target || target === lastHoveredEl || target.disabled) return;
      lastHoveredEl = target;
      play('uiHover');
    }, { passive: true });

    document.addEventListener('pointerout', (e) => {
      if (lastHoveredEl && !e.relatedTarget?.closest?.('.nav-item, .btn-primary, .preset-btn, .goal-grade-btn, .audio-track-btn')) {
        lastHoveredEl = null;
      }
    }, { passive: true });

    document.addEventListener('click', (e) => {
      const btn = e.target.closest(
        'button, .preset-btn, .color-swatch, .portal-alert-pill, .subject-card'
      );
      if (!btn || btn.disabled) return;
      if (
        btn.id === 'helm' ||
        btn.id === 'sync-btn' ||
        btn.id === 'audio-toggle-btn' ||
        btn.id === 'sidebar-toggle-btn' ||
        btn.id === 'sidebar-close-btn' ||
        btn.classList.contains('nav-item') ||
        btn.dataset.dlSyl !== undefined ||
        btn.id === 'syl-download-btn' ||
        btn.dataset.fileUrl !== undefined ||
        btn.dataset.openSyl !== undefined ||
        btn.dataset.pdfSyl !== undefined
      ) {
        return;
      }
      if (performance.now() - lastSpecializedAt < 120) return;
      play('uiClick');
    });

    // Subtle warning/error audio when banners transition from hidden to visible.
    const watchErrorEl = (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      let wasHidden = el.classList.contains('hidden');
      new MutationObserver(() => {
        const isHidden = el.classList.contains('hidden');
        if (wasHidden && !isHidden && el.textContent.trim()) {
          play('errorTone');
        }
        wasHidden = isHidden;
      }).observe(el, { attributes: true, attributeFilter: ['class'] });
    };
    watchErrorEl('sync-error');
    watchErrorEl('login-error');
    watchErrorEl('license-error');

    updateToggleButton();
    if (prefs.enabled && prefs.ambientEnabled) {
      syncAmbient();
    }
  }

  function renderStudioCard(translate) {
    const tr = typeof translate === 'function' ? translate : (k) => k;
    const sfxPct = Math.round(prefs.sfxVolume * 100);
    const ambPct = Math.round(prefs.ambientVolume * 100);

    const tracksHtml = AMBIENT_TRACKS.map((trItem) => `
      <button type="button" class="audio-track-btn ${prefs.ambientTrack === trItem.id ? 'active' : ''}" data-ambient-track="${trItem.id}">
        <span class="audio-track-dot" aria-hidden="true"></span>
        <span>${escapeForAttr(tr(trItem.labelKey) || trItem.fallback)}</span>
      </button>
    `).join('');

    return `
      <div class="card audio-studio-card" style="grid-column: 1 / -1;">
        <div class="audio-studio-head">
          <div>
            <h3>${escapeForAttr(tr('audioStudioTitle'))}</h3>
            <div class="muted small">${escapeForAttr(tr('audioStudioSub'))}</div>
          </div>
          <label class="checkbox-row audio-master-pill" style="margin-bottom:0;">
            <input id="audio-enabled-toggle" type="checkbox" ${prefs.enabled ? 'checked' : ''} />
            <span>${escapeForAttr(tr('audioMasterToggle'))}</span>
          </label>
        </div>

        <div class="audio-studio-grid">
          <div class="audio-studio-col">
            <div class="audio-toggles-list">
              <label class="checkbox-row" style="margin-bottom:0;">
                <input id="audio-ui-toggle" type="checkbox" ${prefs.uiEnabled ? 'checked' : ''} />
                <span>${escapeForAttr(tr('audioUiToggle'))}</span>
              </label>
              <label class="checkbox-row" style="margin-bottom:0;">
                <input id="audio-hover-toggle" type="checkbox" ${prefs.hoverEnabled ? 'checked' : ''} />
                <span>${escapeForAttr(tr('audioHoverToggle'))}</span>
              </label>
              <label class="checkbox-row" style="margin-bottom:0;">
                <input id="audio-alerts-toggle" type="checkbox" ${prefs.alertsEnabled ? 'checked' : ''} />
                <span>${escapeForAttr(tr('audioAlertsToggle'))}</span>
              </label>
            </div>

            <div class="slider-row" style="margin-top:14px;">
              <div style="display:flex;justify-content:space-between;font-size:12.5px;">
                <span>${escapeForAttr(tr('audioSfxVolume'))}</span>
                <strong id="audio-sfx-val">${sfxPct}%</strong>
              </div>
              <input id="audio-sfx-slider" type="range" min="0" max="100" value="${sfxPct}" />
            </div>
          </div>

          <div class="audio-studio-col">
            <label class="checkbox-row" style="margin-bottom:10px;">
              <input id="audio-ambient-toggle" type="checkbox" ${prefs.ambientEnabled ? 'checked' : ''} />
              <span>${escapeForAttr(tr('audioAmbientToggle'))}</span>
            </label>

            <div class="audio-tracks-grid">${tracksHtml}</div>

            <div class="slider-row" style="margin-top:14px;">
              <div style="display:flex;justify-content:space-between;font-size:12.5px;">
                <span>${escapeForAttr(tr('audioAmbientVolume'))}</span>
                <strong id="audio-ambient-val">${ambPct}%</strong>
              </div>
              <input id="audio-ambient-slider" type="range" min="0" max="100" value="${ambPct}" />
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function escapeForAttr(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function bindStudioCard(rootEl) {
    if (!rootEl) return;
    rootEl.querySelector('#audio-enabled-toggle')?.addEventListener('change', (e) => {
      setPrefs({ enabled: e.target.checked });
      if (e.target.checked) play('uiClick', { force: true });
    });
    rootEl.querySelector('#audio-ui-toggle')?.addEventListener('change', (e) => {
      setPrefs({ uiEnabled: e.target.checked });
      if (e.target.checked) play('uiClick', { force: true });
    });
    rootEl.querySelector('#audio-hover-toggle')?.addEventListener('change', (e) => {
      setPrefs({ hoverEnabled: e.target.checked });
      if (e.target.checked) play('uiHover', { force: true });
    });
    rootEl.querySelector('#audio-alerts-toggle')?.addEventListener('change', (e) => {
      setPrefs({ alertsEnabled: e.target.checked });
      if (e.target.checked) play('newMark', { force: true });
    });
    rootEl.querySelector('#audio-ambient-toggle')?.addEventListener('change', (e) => {
      setPrefs({ ambientEnabled: e.target.checked });
      if (e.target.checked && prefs.enabled) play('uiClick', { force: true });
    });
    rootEl.querySelector('#audio-sfx-slider')?.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      const valEl = rootEl.querySelector('#audio-sfx-val');
      if (valEl) valEl.textContent = `${pct}%`;
      setPrefs({ sfxVolume: pct / 100 });
    });
    rootEl.querySelector('#audio-ambient-slider')?.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      const valEl = rootEl.querySelector('#audio-ambient-val');
      if (valEl) valEl.textContent = `${pct}%`;
      setPrefs({ ambientVolume: pct / 100 });
    });
    rootEl.querySelectorAll('[data-ambient-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const trackId = btn.dataset.ambientTrack;
        rootEl.querySelectorAll('[data-ambient-track]').forEach((b) => {
          b.classList.toggle('active', b.dataset.ambientTrack === trackId);
        });
        setPrefs({ ambientTrack: trackId, ambientEnabled: true, enabled: true });
        const ambCb = rootEl.querySelector('#audio-ambient-toggle');
        if (ambCb) ambCb.checked = true;
        const masterCb = rootEl.querySelector('#audio-enabled-toggle');
        if (masterCb) masterCb.checked = true;
      });
    });
  }

  bindGlobalListeners();

  return {
    play,
    getPrefs: () => ({ ...prefs }),
    setPrefs,
    toggleMaster,
    resetPrefs,
    renderStudioCard,
    bindStudioCard,
  };
})();
