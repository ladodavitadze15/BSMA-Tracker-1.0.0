(function () {
  function ctx() {
    return window.BSMA_SHARED;
  }

  function pickText(val, fallback = '') {
    if (val === null || val === undefined) return fallback;
    if (typeof val === 'string' || typeof val === 'number') {
      const s = String(val).trim();
      return s || fallback;
    }
    if (typeof val === 'object') {
      const lang = ctx().state.lang === 'en' ? 'en' : 'ka';
      const altKey = lang === 'en' ? 'altName' : 'name';
      const candidates = [
        val[lang],
        val[altKey],
        val.ka,
        val.en,
        val.name,
        val.altName,
        val.title,
        val.fullName,
      ];
      for (const c of candidates) {
        if (typeof c === 'string' && c.trim()) return c.trim();
        if (c && typeof c === 'object') {
          const nested = pickText(c, '');
          if (nested) return nested;
        }
      }
      if (val.firstName || val.lastName) {
        return `${val.firstName || ''} ${val.lastName || ''}`.trim() || fallback;
      }
    }
    return fallback;
  }

  function isSafeHttpUrl(url) {
    if (typeof url !== 'string') return false;
    try {
      const u = new URL(url.trim());
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function safeRichTextHtml(raw) {
    const { escapeHtml } = ctx();
    const str = pickText(raw, '');
    if (!str) return '';

    let doc;
    try {
      doc = new DOMParser().parseFromString(str, 'text/html');
    } catch {
      return escapeHtml(str);
    }

    function walk(node) {
      if (!node) return '';
      if (node.nodeType === Node.TEXT_NODE) {
        return escapeHtml(node.textContent || '').replace(/\n/g, '<br>');
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const tag = node.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object') return '';
      if (tag === 'br') return '<br>';
      if (tag === 'a') {
        const href = node.getAttribute('href') || '';
        const label = escapeHtml((node.textContent || href).trim() || href);
        if (isSafeHttpUrl(href)) {
          return `<button type="button" class="inline-ext-link" data-ext-url="${escapeHtml(href.trim())}">${label}</button>`;
        }
        return label;
      }
      const inner = Array.from(node.childNodes).map(walk).join('');
      if (tag === 'p' || tag === 'div' || tag === 'li') {
        return inner ? `<div>${inner}</div>` : '';
      }
      if (tag === 'strong' || tag === 'b') {
        return `<strong>${inner}</strong>`;
      }
      return inner;
    }

    const rendered = walk(doc.body);
    return rendered || escapeHtml(str);
  }

  function pad2(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return '00';
    return num < 10 ? `0${num}` : String(num);
  }

  function formatDurationHours(minutes) {
    const m = Number(minutes);
    if (!Number.isFinite(m) || m <= 0) return '';
    const hrs = Math.round(((m + 1) / 60) * 10) / 10;
    return `${hrs} ${ctx().t('durationHrs')}`;
  }

  function formatSlotProfessors(prof, slotData = null) {
    const lang = ctx().state.lang === 'en' ? 'en' : 'ka';
    const candidates = [];
    if (prof) {
      candidates.push(...(Array.isArray(prof) ? prof : [prof]));
    }
    if (Array.isArray(slotData?.meetings)) {
      for (const m of slotData.meetings) {
        if (m?.prof) candidates.push(m.prof);
      }
    }
    const seen = new Set();
    const out = [];
    for (const p of candidates) {
      let label = '';
      if (typeof p === 'string') {
        label = p.trim();
      } else if (p && typeof p === 'object') {
        if (lang === 'en' && p.nameEng && String(p.nameEng).trim()) {
          label = String(p.nameEng).trim();
        } else if (p.firstName || p.lastName) {
          label = lang === 'en' && (p.firstNameEng || p.lastNameEng)
            ? `${p.firstNameEng || p.firstName || ''} ${p.lastNameEng || p.lastName || ''}`.trim()
            : `${p.firstName || ''} ${p.lastName || ''}`.trim();
        } else {
          label = pickText(p, '');
        }
      }
      if (label && !seen.has(label.toLowerCase())) {
        seen.add(label.toLowerCase());
        out.push(label);
      }
    }
    return out.join(', ');
  }

  function extractSlotZoomInfo(slot) {
    const meetings = Array.isArray(slot?.data?.meetings) ? slot.data.meetings : [];
    const directCandidates = [
      slot?.data?.auditorium?.zoomLink,
      slot?.item?.book?.link,
    ];
    let isLive = false;
    let url = '';
    for (const c of directCandidates) {
      if (!url && isSafeHttpUrl(c)) url = c.trim();
    }
    for (const m of meetings) {
      if (Number(m?.prof?.isZoomLive || 0) === 1) isLive = true;
      if (!url && isSafeHttpUrl(m?.prof?.zoomLink)) url = m.prof.zoomLink.trim();
      if (!url && isSafeHttpUrl(m?.auditorium?.zoomLink)) url = m.auditorium.zoomLink.trim();
    }
    return { url, isLive };
  }

  function extractCountVal(obj) {
    if (typeof obj === 'number') return obj;
    if (!obj || typeof obj !== 'object') return 0;
    // Live BSMA unread endpoints return { result: 'yes', inbox: N, required: M }
    if (obj.inbox !== undefined || obj.required !== undefined) {
      return (Number(obj.inbox) || 0) + (Number(obj.required) || 0);
    }
    const raw = obj.count ?? obj.unread ?? obj.data ?? obj.total ?? 0;
    return Number(raw) || 0;
  }

  function extractLmsUnread(lmsNotifObj) {
    if (!lmsNotifObj) return 0;
    if (typeof lmsNotifObj === 'number') return lmsNotifObj;
    const notif = lmsNotifObj.notifications;
    if (typeof notif === 'number') return notif;
    if (Array.isArray(notif)) {
      return notif.reduce((s, x) => s + (Number(x?.notifications || x?.count || 0) || (x ? 1 : 0)), 0);
    }
    if (notif && typeof notif === 'object') {
      return Object.values(notif).reduce((s, x) => s + (Number(x?.notifications || x?.count || x || 0) || 0), 0);
    }
    if (Array.isArray(lmsNotifObj.data)) {
      return lmsNotifObj.data.reduce((s, x) => s + (Number(x?.notifications || x?.count || 0) || (x?.id ? 1 : 0)), 0);
    }
    return extractCountVal(lmsNotifObj);
  }

  // Global delegated click handlers (CSP compliant)
  document.addEventListener('click', (e) => {
    const elibOpenBtn = e.target.closest('[data-elib-open-url]');
    if (elibOpenBtn) {
      const url = elibOpenBtn.dataset.elibOpenUrl;
      const title = elibOpenBtn.dataset.elibOpenTitle || 'BSMA Book';
      if (!isSafeHttpUrl(url)) return;
      elibOpenBtn.disabled = true;
      window.bsma.openElibBook({ url, title })
        .then(() => {
          if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('pdfDownload');
        })
        .catch((err) => {
          const { state, showToast } = ctx();
          if (/expired|sign in/i.test(err.message)) {
            state.portalCache.libAuth = { checked: true, connected: false, pn: '', categories: [] };
            renderLibrary();
          }
          showToast(err.message);
        })
        .finally(() => {
          elibOpenBtn.disabled = false;
        });
      return;
    }

    const extBtn = e.target.closest('[data-ext-url]');
    if (extBtn) {
      const url = extBtn.getAttribute('data-ext-url');
      if (isSafeHttpUrl(url)) {
        if (extBtn.closest('.lib-book-card') && typeof bsmaAudio !== 'undefined') {
          bsmaAudio.play('libraryOpen');
        }
        window.bsma.openExternalUrl(url).catch((err) => ctx().showToast(err.message));
      }
      return;
    }

    const fileBtn = e.target.closest('[data-file-url]');
    if (fileBtn) {
      const url = fileBtn.dataset.fileUrl;
      const suggestedName = fileBtn.dataset.fileName || 'bsma-file';
      const openAfter = fileBtn.dataset.fileOpen === '1';
      if (!isSafeHttpUrl(url)) return;
      fileBtn.disabled = true;
      window.bsma.downloadExternalFile({ url, suggestedName, openAfter })
        .then((res) => {
          if (res?.saved) {
            if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('pdfDownload');
            ctx().showToast(`✓ ${suggestedName}`);
          }
        })
        .catch(async (err) => {
          if (!(await ctx().handleApiError(err))) ctx().showToast(err.message);
        })
        .finally(() => {
          fileBtn.disabled = false;
        });
      return;
    }

    // Close sync health popover when clicking outside
    const popover = document.getElementById('sync-health-popover');
    const pill = document.getElementById('sync-health-pill');
    if (popover && pill && !popover.classList.contains('hidden')) {
      if (!e.target.closest('.sync-health-wrap')) {
        popover.classList.add('hidden');
        pill.setAttribute('aria-expanded', 'false');
      }
    }
  });

  // ============================================================================
  // SYNC HEALTH DIAGNOSTICS CHIP & POPOVER
  // ============================================================================
  let syncHealthBound = false;
  function renderSyncHealthChip() {
    const { state, t, escapeHtml } = ctx();
    const pill = document.getElementById('sync-health-pill');
    const popover = document.getElementById('sync-health-popover');
    if (!pill || !popover) return;

    const health = state.data?.syncHealth;
    if (!health || typeof health !== 'object') {
      pill.classList.add('hidden');
      popover.classList.add('hidden');
      return;
    }

    if (!syncHealthBound) {
      syncHealthBound = true;
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = !popover.classList.contains('hidden');
        popover.classList.toggle('hidden', isOpen);
        pill.setAttribute('aria-expanded', String(!isOpen));
      });
    }

    const entries = Object.entries(health).filter(([, v]) => v && typeof v === 'object');
    const total = entries.length;
    const okCount = entries.filter(([, v]) => v.ok).length;
    const warnCount = total - okCount;
    const hasHardError = entries.some(([, v]) => !v.ok && !v.unavailable);

    pill.classList.remove('hidden', 'is-warn', 'is-err');
    if (warnCount > 0) pill.classList.add(hasHardError ? 'is-err' : 'is-warn');
    pill.textContent = warnCount === 0
      ? `${t('syncHealthOk', { ok: okCount, total })}`
      : `${t('syncHealthPartial', { ok: okCount, total, warn: warnCount })}`;

    const duration = Number(state.data?.syncDurationMs || 0);
    popover.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong style="font-size:12.5px;">${escapeHtml(t('syncHealthTitle'))}</strong>
        ${duration ? `<span class="muted small">${escapeHtml(t('syncHealthDuration', { ms: duration }))}</span>` : ''}
      </div>
      ${entries.map(([key, info]) => {
        const labelKey = 'health' + key.charAt(0).toUpperCase() + key.slice(1);
        const label = window.I18N.en[labelKey] ? t(labelKey) : key;
        const badgeCls = info.ok ? 'badge-green' : (info.unavailable ? 'badge-amber' : 'badge-red');
        const statusTxt = info.ok
          ? (info.cached ? `${t('syncHealthCached')}` : `${info.ms ?? 0}ms`)
          : (info.unavailable ? t('syncHealthUnavailable') : t('syncHealthError'));
        return `
          <div class="sync-health-row" title="${escapeHtml(info.error || '')}">
            <span>${escapeHtml(label)}</span>
            <span class="badge ${badgeCls}">${escapeHtml(statusTxt)}</span>
          </div>
        `;
      }).join('')}
    `;
  }

  // ============================================================================
  // A. OVERVIEW PORTAL ALERTS, UNREAD BADGES & TODAY'S CLASSES / ZOOM
  // ============================================================================
  function renderOverviewExtras() {
    const { state, t, escapeHtml, switchTab } = ctx();
    const pulse = state.data?.portalPulse || {};

    const notifCount =
      extractCountVal(pulse.unreadNotifications) +
      extractCountVal(pulse.unreadUserNotifications);
    const taskCount = extractCountVal(pulse.unreadTasks);
    const elCount = extractCountVal(pulse.unreadElLearning);
    const lmsCount = extractLmsUnread(pulse.lmsNotifications);

    const inboxTotal = notifCount + taskCount;
    const inboxBadge = document.getElementById('nav-badge-inbox');
    if (inboxBadge) {
      inboxBadge.textContent = String(inboxTotal);
      inboxBadge.classList.toggle('hidden', inboxTotal <= 0);
    }
    const lmsBadge = document.getElementById('nav-badge-lms');
    if (lmsBadge) {
      lmsBadge.textContent = String(lmsCount);
      lmsBadge.classList.toggle('hidden', lmsCount <= 0);
    }

    // Alerts Strip
    const alertsEl = document.getElementById('overview-portal-alerts');
    if (alertsEl) {
      const pills = [];
      if (pulse.pollAlert?.status) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-danger" data-ext-url="https://study.bsma.edu.ge">
            ⚠ ${escapeHtml(t('mandatoryPollWarn'))}
          </button>
        `);
      }
      const mandatoryNotSeen = Array.isArray(pulse.mandatoryEvents?.notSeen)
        ? pulse.mandatoryEvents.notSeen
        : [];
      if (pulse.mandatoryEvents?.result === 'yes' && mandatoryNotSeen.length > 0) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-warn" data-jump-tab="inbox" data-jump-sub="calendar">
            ${escapeHtml(t('mandatoryEventWarn', { n: mandatoryNotSeen.length }))}
          </button>
        `);
      }
      if (pulse.stipendiaInfo?.result === true) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-warn" data-jump-tab="services" data-jump-sub="finances">
            ${escapeHtml(t('stipendiaAlertWarn'))}
          </button>
        `);
      }
      if (notifCount > 0) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-info" data-jump-tab="inbox" data-jump-sub="notifications">
            ${escapeHtml(t('unreadNotifChip', { n: notifCount }))}
          </button>
        `);
      }
      if (taskCount > 0) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-info" data-jump-tab="inbox" data-jump-sub="tasks">
            ${escapeHtml(t('unreadTaskChip', { n: taskCount }))}
          </button>
        `);
      }
      if (lmsCount > 0) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-info" data-jump-tab="lms">
            ${escapeHtml(t('unreadLmsChip', { n: lmsCount }))}
          </button>
        `);
      }
      if (elCount > 0) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-info" data-jump-tab="schedule">
            E-Learning: ${elCount}
          </button>
        `);
      }

      if (pills.length > 0) {
        alertsEl.innerHTML = pills.join('');
        alertsEl.classList.remove('hidden');
        alertsEl.querySelectorAll('[data-jump-tab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tab = btn.dataset.jumpTab;
            const sub = btn.dataset.jumpSub;
            if (tab === 'inbox' && sub) state.portalCache.inboxSubtab = sub;
            if (tab === 'services' && sub) state.portalCache.servicesSubtab = sub;
            switchTab(tab);
          });
        });
      } else {
        alertsEl.innerHTML = '';
        alertsEl.classList.add('hidden');
      }
    }

    // Today's Classes + Active Zoom Links card
    const todayCard = document.getElementById('overview-today-card');
    if (todayCard) {
      const timetable = pulse.timetable;
      const zoomLinks = Array.isArray(pulse.zoomLinks) ? pulse.zoomLinks : [];
      const todayJsDay = new Date().getDay(); // 0=Sun..6=Sat
      const bsmaTodayIdx = (todayJsDay + 6) % 7; // Mon=0..Sun=6
      const todayClasses = getDayClassesFromTimetable(timetable, bsmaTodayIdx, todayJsDay);

      if (todayClasses.length === 0 && zoomLinks.length === 0) {
        todayCard.classList.add('hidden');
        todayCard.innerHTML = '';
        return;
      }

      const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
      const classesHtml = todayClasses.length
        ? `<div class="today-classes-list">
            ${todayClasses.map((slot) => {
              const startMin = Number(slot?.data?.h || 0) * 60 + Number(slot?.data?.m || 0);
              const dur = Number(slot?.data?.duration || 50) + 1;
              const isLive = nowMinutes >= startMin && nowMinutes <= startMin + dur;
              const subject = pickText(slot?.item?.book, t('navSchedule'));
              const room = pickText(slot?.data?.auditorium?.name, '—');
              const prof = formatSlotProfessors(slot?.prof, slot?.data);
              const zoom = extractSlotZoomInfo(slot);
              const typeBadge = getSlotTypeLabel(slot?.type);
              return `
                <div class="today-class-row ${isLive ? 'today-class-live' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <strong>${pad2(slot?.data?.h)}:${pad2(slot?.data?.m)}</strong>
                    <span style="display:inline-flex;gap:4px;align-items:center;">
                      ${zoom.isLive ? `<span class="badge zoom-live-badge">${escapeHtml(t('zoomLiveBadge'))}</span>` : ''}
                      <span class="badge ${isLive ? 'badge-green' : 'badge-blue'}">${escapeHtml(isLive ? t('happeningNow') : typeBadge)}</span>
                    </span>
                  </div>
                  <div class="row-title" style="margin-top:4px;font-size:13px;">${escapeHtml(subject)}</div>
                  <div class="row-sub" style="margin-top:2px;"><span class="room-tag">${escapeHtml(t('roomLabel'))} · ${escapeHtml(room)}</span>${prof ? ` • ${escapeHtml(prof)}` : ''}</div>
                  ${zoom.url ? `<button type="button" class="inline-ext-link" style="text-align:left;font-size:11.5px;margin-top:4px;" data-ext-url="${escapeHtml(zoom.url)}">↗ ${escapeHtml(t('openZoomBtn'))}</button>` : ''}
                </div>
              `;
            }).join('')}
          </div>`
        : `<div class="muted small" style="margin-top:8px;">${escapeHtml(t('noClassesToday'))}</div>`;

      const zoomHtml = zoomLinks.length
        ? `<div class="zoom-links-row">
            ${zoomLinks.map((z) => {
              const url = z?.link || z?.url || z?.join_url || z?.zoomLink || '';
              const label = pickText(z?.name || z?.title || z?.subject || z?.book, t('openZoomBtn'));
              return isSafeHttpUrl(url)
                ? `<button type="button" class="zoom-link-chip" data-ext-url="${escapeHtml(url)}">↗ ${escapeHtml(label)}</button>`
                : `<span class="badge badge-blue">↗ ${escapeHtml(label)}</span>`;
            }).join('')}
          </div>`
        : '';

      todayCard.innerHTML = `
        <div class="card-header wrap-header" style="margin-bottom:4px;">
          <div>
            <h3 class="watch-title"><span class="watch">${escapeHtml(t('onWatch'))}</span>${escapeHtml(t('todayClassesTitle'))}</h3>
          </div>
          <button id="overview-open-schedule-btn" type="button" class="btn-ghost btn-sm">${escapeHtml(t('navSchedule'))} →</button>
        </div>
        ${classesHtml}
        ${zoomHtml}
      `;
      todayCard.classList.remove('hidden');
      document.getElementById('overview-open-schedule-btn')?.addEventListener('click', () => switchTab('schedule'));
    }

    renderOverviewAcademyNews();
  }

  async function renderOverviewAcademyNews() {
    const { state, t, escapeHtml, switchTab } = ctx();
    const card = document.getElementById('overview-news-card');
    if (!card || !window.bsma?.getAcademyNews) return;
    const epoch = state.sessionEpoch;
    const lang = state.lang === 'ka' ? 'ka' : 'en';

    let newsPayload = state.portalCache[`academyNews:${lang}:3`];
    if (!newsPayload) {
      try {
        newsPayload = await window.bsma.getAcademyNews({ lang, limit: 3 });
        if (epoch !== state.sessionEpoch || state.lang !== lang) return;
        state.portalCache[`academyNews:${lang}:3`] = newsPayload;
      } catch {
        card.classList.add('hidden');
        return;
      }
    }

    const items = Array.isArray(newsPayload?.items) ? newsPayload.items.slice(0, 3) : [];
    if (items.length === 0) {
      card.classList.add('hidden');
      return;
    }

    card.innerHTML = `
      <div class="card-header wrap-header" style="margin-bottom:10px;">
        <div>
          <h3 style="margin:0;">${escapeHtml(t('academyNewsTitle'))}</h3>
          <div class="muted small">${escapeHtml(t('academyNewsOverviewSub'))}</div>
        </div>
        <button id="overview-open-news-btn" type="button" class="btn-ghost btn-sm">${escapeHtml(t('viewAllNewsBtn'))} →</button>
      </div>
      <div class="news-preview-grid">
        ${items.map((item) => `
          <button type="button" class="news-preview-item" data-ext-url="${escapeHtml(item.url)}">
            ${item.imageUrl ? `<div class="news-thumb-wrap"><img class="news-thumb" src="${escapeHtml(item.imageUrl)}" alt="" loading="lazy" /></div>` : ''}
            <div class="news-preview-body">
              <div class="news-meta-row">
                <span class="badge badge-blue">${escapeHtml(item.date || 'BSMA')}</span>
                <span class="muted small">↗ bsma.edu.ge</span>
              </div>
              <div class="news-item-title">${escapeHtml(item.title)}</div>
              ${item.excerpt ? `<div class="muted small news-item-excerpt">${escapeHtml(item.excerpt)}</div>` : ''}
            </div>
          </button>
        `).join('')}
      </div>
    `;
    card.classList.remove('hidden');
    document.getElementById('overview-open-news-btn')?.addEventListener('click', () => {
      state.portalCache.inboxSubtab = 'news';
      switchTab('inbox');
    });
  }

  function checkUnreadDeltaNotifications(data) {
    const { state, t } = ctx();
    const pulse = data?.portalPulse;
    if (!pulse) return { notifDelta: 0, taskDelta: 0, lmsDelta: 0 };
    const notif = extractCountVal(pulse.unreadNotifications) + extractCountVal(pulse.unreadUserNotifications);
    const tasks = extractCountVal(pulse.unreadTasks);
    const lms = extractLmsUnread(pulse.lmsNotifications);
    const prev = state.prevUnreadCounts;
    state.prevUnreadCounts = { notif, tasks, lms };
    if (!prev) return { notifDelta: 0, taskDelta: 0, lmsDelta: 0 };

    const notifDelta = Math.max(0, notif - (prev.notif || 0));
    const taskDelta = Math.max(0, tasks - (prev.tasks || 0));
    const lmsDelta = Math.max(0, lms - (prev.lms || 0));

    const lines = [];
    if (notifDelta > 0) lines.push(t('unreadNotifChip', { n: notif }));
    if (taskDelta > 0) lines.push(t('unreadTaskChip', { n: tasks }));
    if (lmsDelta > 0) lines.push(t('unreadLmsChip', { n: lms }));
    if (lines.length > 0) {
      if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('inboxDrop');
      window.bsma.notify('BSMA Portal', lines.join(' • '));
    }
    return { notifDelta, taskDelta, lmsDelta };
  }

  // 15-Minute Pre-Class Desktop Reminder (with 1-click Zoom launch)
  const remindedClassKeys = new Set();
  function checkUpcomingClassReminders() {
    const { state, t, showToast } = ctx();
    if (!state.data?.portalPulse?.timetable) return;
    if (state.appSettings && state.appSettings.classReminders === false) return;

    const now = new Date();
    const dayStr = now.toISOString().slice(0, 10);
    const jsDay = now.getDay();
    const monZeroIdx = (jsDay + 6) % 7;
    const nowMin = now.getHours() * 60 + now.getMinutes();

    const todaySlots = getDayClassesFromTimetable(state.data.portalPulse.timetable, monZeroIdx, jsDay);
    for (const slot of todaySlots) {
      const h = Number(slot?.data?.h);
      const m = Number(slot?.data?.m || 0);
      if (!Number.isFinite(h)) continue;
      const startMin = h * 60 + m;
      const diff = startMin - nowMin;
      if (diff >= 1 && diff <= 15) {
        const subject = pickText(slot?.item?.book, t('navSchedule'));
        const room = pickText(slot?.data?.auditorium?.name, '');
        const key = `${state.username || 'u'}:${dayStr}:${h}:${m}:${subject}`;
        if (remindedClassKeys.has(key)) continue;
        remindedClassKeys.add(key);

        const zoom = extractSlotZoomInfo(slot);
        const timeText = `${pad2(h)}:${pad2(m)}`;
        const title = t('classReminderTitle', { subject, min: diff });
        const body = zoom.url
          ? t('classReminderZoomBody', { time: timeText, room: room || 'Online' })
          : t('classReminderRoomBody', { time: timeText, room: room || 'BSMA' });

        if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('newMark');
        window.bsma.notifyClassReminder?.({ title, body, zoomUrl: zoom.url || '' });
        showToast(`⏰ ${title}`);
      }
    }
  }

  // ============================================================================
  // B. WEEKLY TIMETABLE & ZOOM LINKS (#tab-schedule)
  // ============================================================================
  function getSlotTypeLabel(type) {
    const { t } = ctx();
    if (type === 'seminar') return t('typeSeminar');
    if (type === 'laboratory' || type === 'lab') return t('typeLab');
    return t('typeLecture');
  }

  function getDayClassesFromTimetable(timetable, monZeroIdx, jsDay) {
    if (!timetable || !Array.isArray(timetable.items)) return [];
    const items = timetable.items;
    // items can be array-of-7-arrays [Mon..Sun] or array with day field inside
    const list = [];
    if (Array.isArray(items[monZeroIdx])) {
      list.push(...items[monZeroIdx]);
    } else {
      for (const bucket of items) {
        const arr = Array.isArray(bucket) ? bucket : (bucket && typeof bucket === 'object' ? [bucket] : []);
        for (const s of arr) {
          const d = Number(s?.data?.day);
          if (d === monZeroIdx || (d + 1) % 7 === jsDay) {
            list.push(s);
          }
        }
      }
    }
    return list
      .filter((s) => s && !s?.data?.curation)
      .sort((a, b) => (Number(a?.data?.h || 0) * 60 + Number(a?.data?.m || 0)) - (Number(b?.data?.h || 0) * 60 + Number(b?.data?.m || 0)));
  }

  let scheduleBound = false;
  function bindScheduleControls() {
    if (scheduleBound) return;
    scheduleBound = true;
    document.getElementById('sched-prev-week')?.addEventListener('click', () => {
      const { state } = ctx();
      state.portalCache.schedWeekOffset = Number(state.portalCache.schedWeekOffset || 0) - 1;
      state.portalCache.scheduleLoadedKey = null;
      renderSchedule();
    });
    document.getElementById('sched-today-week')?.addEventListener('click', () => {
      const { state } = ctx();
      state.portalCache.schedWeekOffset = 0;
      state.portalCache.scheduleLoadedKey = null;
      renderSchedule();
    });
    document.getElementById('sched-next-week')?.addEventListener('click', () => {
      const { state } = ctx();
      state.portalCache.schedWeekOffset = Number(state.portalCache.schedWeekOffset || 0) + 1;
      state.portalCache.scheduleLoadedKey = null;
      renderSchedule();
    });
    document.getElementById('sched-refresh-btn')?.addEventListener('click', () => {
      const { state } = ctx();
      state.portalCache.scheduleLoadedKey = null;
      state.portalCache.zoomLoaded = false;
      renderSchedule();
    });
    document.getElementById('sched-group-select')?.addEventListener('change', (e) => {
      const { state } = ctx();
      const [eduId, groupId] = String(e.target.value || '').split(':');
      state.portalCache.schedEduId = eduId ? Number(eduId) : null;
      state.portalCache.schedGroupId = groupId ? Number(groupId) : null;
      state.portalCache.scheduleLoadedKey = null;
      renderSchedule();
    });
  }

  async function renderSchedule() {
    bindScheduleControls();
    const { state, t, escapeHtml, showToast, handleApiError } = ctx();
    const epoch = state.sessionEpoch;
    const zoomCard = document.getElementById('schedule-zoom-card');
    const grid = document.getElementById('schedule-timetable-grid');
    const weekLabel = document.getElementById('sched-week-label');
    if (!zoomCard || !grid) return;

    const weekOffset = Number(state.portalCache.schedWeekOffset || 0);
    const cacheKey = `${weekOffset}:${state.portalCache.schedEduId || ''}:${state.portalCache.schedGroupId || ''}`;
    const studentId = state.data?.student?.student?.id || state.data?.card?.student?.id;

    // Seed week 0 from portalPulse if available
    if (weekOffset === 0 && !state.portalCache.timetableData && state.data?.portalPulse?.timetable) {
      state.portalCache.timetableData = state.data.portalPulse.timetable;
      state.portalCache.scheduleLoadedKey = cacheKey;
    }

    if (state.portalCache.scheduleLoadedKey !== cacheKey || !state.portalCache.zoomData) {
      grid.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
      try {
        const [ttRes, zoomRes] = await Promise.all([
          state.portalCache.scheduleLoadedKey === cacheKey
            ? Promise.resolve(state.portalCache.timetableData)
            : window.bsma.getTimetable({
                studentId,
                eduId: state.portalCache.schedEduId || state.data?.eduId || null,
                groupId: state.portalCache.schedGroupId || null,
                weekOffset,
              }),
          state.portalCache.zoomLoaded
            ? Promise.resolve(state.portalCache.zoomData)
            : window.bsma.getZoomAndElLearning({ page: 1, limit: 15 }),
        ]);
        if (epoch !== state.sessionEpoch) return;
        state.portalCache.timetableData = ttRes;
        state.portalCache.scheduleLoadedKey = cacheKey;
        state.portalCache.zoomData = zoomRes;
        state.portalCache.zoomLoaded = true;
      } catch (err) {
        if (epoch !== state.sessionEpoch) return;
        if (await handleApiError(err)) return;
        grid.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
        return;
      }
    }

    const tt = state.portalCache.timetableData || { dates: [], items: [] };
    const dates = Array.isArray(tt.dates) ? tt.dates : [];
    if (weekLabel && dates.length >= 2) {
      weekLabel.textContent = `${dates[0].date} — ${dates[dates.length - 1].date}`;
    }

    // Group selector if multiple registrationGroups exist
    const grpSel = document.getElementById('sched-group-select');
    if (grpSel && Array.isArray(tt.registrationGroups) && tt.registrationGroups.length > 1) {
      grpSel.classList.remove('hidden');
      const curVal = `${tt.eduId || ''}:${tt.groupId || ''}`;
      grpSel.innerHTML = tt.registrationGroups.map((g) => {
        const val = `${tt.eduId || ''}:${g.id}`;
        const label = pickText(g.name || g, `Group ${g.id}`);
        return `<option value="${escapeHtml(val)}" ${val === curVal ? 'selected' : ''}>${escapeHtml(label)}</option>`;
      }).join('');
    } else if (grpSel) {
      grpSel.classList.add('hidden');
    }

    // Zoom & E-Learning card
    const zd = state.portalCache.zoomData || { zoomLinks: [], events: [] };
    const zoomHtml = zd.zoomLinks.length
      ? `<div class="zoom-links-row">
          ${zd.zoomLinks.map((z) => {
            const url = z?.link || z?.url || z?.join_url || z?.zoomLink || '';
            const label = pickText(z?.name || z?.title || z?.subject || z?.book, t('openZoomBtn'));
            const meta = [z?.time, pickText(z?.prof, '')].filter(Boolean).join(' • ');
            return isSafeHttpUrl(url)
              ? `<button type="button" class="zoom-link-chip" data-ext-url="${escapeHtml(url)}">↗ ${escapeHtml(label)}${meta ? ` (${escapeHtml(meta)})` : ''}</button>`
              : `<span class="badge badge-blue">↗ ${escapeHtml(label)}</span>`;
          }).join('')}
        </div>`
      : `<div class="muted small" style="margin-top:6px;">${escapeHtml(t('noZoomLinks'))}</div>`;

    const eventsHtml = zd.events.length
      ? `<div style="margin-top:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:13px;">${escapeHtml(t('elLearningEventsTitle'))}</strong>
            <button id="el-mark-read-btn" type="button" class="btn-ghost btn-xs">${escapeHtml(t('markAllRead'))}</button>
          </div>
          ${zd.events.slice(0, 6).map((ev) => `
            <div class="list-row" style="padding:7px 0;">
              <div>${safeRichTextHtml(ev?.link || ev?.text || ev?.title || '')}</div>
              <div class="muted small">${escapeHtml(ev?.created_at || '')}</div>
            </div>
          `).join('')}
        </div>`
      : `<div class="muted small" style="margin-top:10px;">${escapeHtml(t('noElEvents'))}</div>`;

    zoomCard.innerHTML = `
      <h3 style="margin-bottom:4px;">${escapeHtml(t('zoomSectionTitle'))}</h3>
      ${zoomHtml}
      ${eventsHtml}
    `;
    document.getElementById('el-mark-read-btn')?.addEventListener('click', async () => {
      try {
        await window.bsma.markElLearningRead();
        showToast('✓ ' + t('markAllRead'));
        if (state.data?.portalPulse) state.data.portalPulse.unreadElLearning = { count: 0 };
        renderOverviewExtras();
      } catch (err) {
        if (!(await handleApiError(err))) showToast(err.message);
      }
    });

    // Weekly Timetable Columns (Mon..Sat, plus Sun if classes exist)
    const clock = new Date();
    const todayIso = [clock.getFullYear(), pad2(clock.getMonth() + 1), pad2(clock.getDate())].join('-');
    const now = clock.getHours() * 60 + clock.getMinutes();
    const colIndices = [0, 1, 2, 3, 4, 5];
    const sunClasses = getDayClassesFromTimetable(tt, 6, 0);
    if (sunClasses.length > 0) colIndices.push(6);

    const EN_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    grid.innerHTML = colIndices.map((idx) => {
      const dayMeta = dates[idx] || {};
      const jsDay = (idx + 1) % 7;
      const slots = getDayClassesFromTimetable(tt, idx, jsDay);
      const dayTitle = state.lang === 'en' ? EN_DAYS[idx] : (dayMeta.day || EN_DAYS[idx]);
      const isToday = dayMeta.date === todayIso;

      const start = slot => Number(slot.data?.h) * 60 + Number(slot.data?.m || 0);
      const next = isToday ? slots.find(slot => start(slot) >= now) : null;
      const slotsHtml = slots.length
        ? slots.map((slot) => {
            const typeCls = slot?.type === 'seminar' ? 'type-seminar' : (slot?.type === 'laboratory' || slot?.type === 'lab') ? 'type-lab' : '';
            const subjName = pickText(slot?.item?.book, t('navSchedule'));
            const prof = formatSlotProfessors(slot?.prof, slot?.data);
            const room = pickText(slot?.data?.auditorium?.name, '—');
            const dur = formatDurationHours(slot?.data?.duration);
            const zoom = extractSlotZoomInfo(slot);
            return `
              <div class="class-slot-card ${typeCls} ${slot === next ? 'next-class' : ''}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong>${pad2(slot?.data?.h)}:${pad2(slot?.data?.m)}</strong>
                  <span style="display:inline-flex;gap:4px;align-items:center;">
                    ${zoom.isLive ? `<span class="badge zoom-live-badge">${escapeHtml(t('zoomLiveBadge'))}</span>` : ''}
                    <span class="badge badge-blue">${escapeHtml(getSlotTypeLabel(slot?.type))}</span>
                  </span>
                </div>
                ${slot === next ? `<span class="watch">${escapeHtml(t('nextSlot'))}</span>` : ''}
                <div class="row-title" style="font-size:13px;">${escapeHtml(subjName)}</div>
                <div class="row-sub"><span class="room-tag">${escapeHtml(t('roomLabel'))} · ${escapeHtml(room)}</span>${dur ? ` • ${escapeHtml(dur)}` : ''}</div>
                ${prof ? `<div class="muted small">${escapeHtml(prof)}</div>` : ''}
                ${zoom.url ? `<button type="button" class="inline-ext-link" style="text-align:left;font-size:11.5px;margin-top:2px;" data-ext-url="${escapeHtml(zoom.url)}">↗ ${escapeHtml(t('openZoomBtn'))}</button>` : ''}
              </div>
            `;
          }).join('')
        : `<div class="muted small" style="padding:10px 0;">${escapeHtml(t('noClassesDay'))}</div>`;

      return `
        <div class="day-column ${isToday ? 'is-today' : ''}">
          <div class="day-column-header">
            <strong>${escapeHtml(dayTitle)}</strong>
            <span class="muted small">${escapeHtml(dayMeta.date || '')}</span>
          </div>
          ${slotsHtml}
        </div>
      `;
    }).join('');
  }

  // ============================================================================
  // C. INTERACTIVE EXAMS (#tab-exams)
  // ============================================================================
  // Date-only picks stay highlighted through the end of the local exam day.
  function examSignal(pick) {
    const raw = String(typeof pick === 'string' ? pick : pick?.date || pick?.examDate || '');
    const iso = /^(\d{4})-(\d\d)-(\d\d)/.exec(raw);
    const local = /^(\d\d)[./](\d\d)[./](\d{4})/.exec(raw);
    if (!iso && !local) return '';
    const [, y, m, d] = iso || [null, local[3], local[2], local[1]];
    const delta = new Date(+y, +m - 1, +d, 23, 59, 59).getTime() - Date.now();
    return delta < 0 ? 'elapsed' : delta < 86400000 ? 'imminent' : delta < 259200000 ? 'approaching' : '';
  }

  function formatExamPick(pick) {
    if (!pick) return '';
    if (typeof pick === 'string') return pick;
    const parts = [
      pick.date || pick.examDate,
      pick.time || pick.startTime,
      pickText(pick.auditorium || pick.room || pick.place, ''),
    ].filter(Boolean);
    return parts.length ? parts.join(' • ') : JSON.stringify(pick);
  }

  async function loadExamType(examType) {
    const { state, handleApiError, showToast } = ctx();
    const epoch = state.sessionEpoch;
    state.examType = Number(examType || 3);
    const listEl = document.getElementById('exams-list');
    if (listEl) listEl.innerHTML = `<div class="muted sonar">${ctx().escapeHtml(ctx().t('loadingDetails'))}</div>`;
    try {
      const fresh = await window.bsma.getExams({ examType: state.examType });
      if (epoch !== state.sessionEpoch || !state.data) return;
      state.data.exams = fresh;
      renderInteractiveExams();
    } catch (err) {
      if (epoch !== state.sessionEpoch) return;
      if (!(await handleApiError(err))) showToast(err.message);
    }
  }

  function renderInteractiveExams() {
    const { state, t, escapeHtml, showToast, handleApiError } = ctx();
    const exams = state.data?.exams || { examType: 3, selectionOpen: false, subjects: [], slotsByListId: {} };
    const currentType = Number(state.examType || exams.examType || 3);
    const pillsEl = document.getElementById('exams-type-pills');
    const banner = document.getElementById('exams-banner');
    const listEl = document.getElementById('exams-list');
    if (!banner || !listEl) return;

    if (pillsEl) {
      const types = [
        { val: 1, label: t('examTypeMidterm') },
        { val: 3, label: t('examTypeFinal') },
        { val: 4, label: t('examTypeRetake') },
      ];
      pillsEl.innerHTML = types.map((tp) => `
        <button type="button" class="sem-pill ${currentType === tp.val ? 'active' : ''}" data-exam-type="${tp.val}">
          ${escapeHtml(tp.label)}
        </button>
      `).join('');
      pillsEl.querySelectorAll('[data-exam-type]').forEach((btn) => {
        btn.addEventListener('click', () => loadExamType(Number(btn.dataset.examType)));
      });
    }

    banner.textContent = exams.selectionOpen ? t('examsOpen') : t('examsClosed');

    if (!exams.subjects || !exams.subjects.length) {
      listEl.innerHTML = `<div class="muted">${escapeHtml(t('noExams'))}</div>`;
      return;
    }

    listEl.innerHTML = exams.subjects.map((subj) => {
      const slots = exams.slotsByListId?.[subj.listId] || [];
      const pick = subj.pick;
      const pickLabel = pick ? `${t('selectedSlot')}: ${formatExamPick(pick)}` : t('noSlotSelected');
      const bySystem = pick && (pick.bySystem || pick.isSystem || pick.system);
      const pickOriginBadge = pick
        ? `<span class="badge ${bySystem ? 'badge-amber' : 'badge-green'}">${escapeHtml(bySystem ? t('assignedBySystem') : t('selectedByYou'))}</span>`
        : '';
      const cancelBtnHtml = pick && exams.selectionOpen
        ? `<button type="button" class="btn-ghost btn-xs btn-danger-ghost" data-cancel-exam="${subj.listId}">${escapeHtml(t('cancelSlotBtn'))}</button>`
        : '';

      const slotsHtml = exams.selectionOpen && slots.length > 0
        ? `<div class="exam-slots-wrap">
            ${slots.map((sl) => {
              const sid = sl.scheduleId ?? sl.id;
              const dateStr = sl.date || sl.examDate || '';
              const timeStr = sl.time || sl.startTime || '';
              const room = pickText(sl.auditorium || sl.room, '');
              const free = sl.freeSeats ?? sl.available ?? sl.seats ?? null;
              const pickedThis = pick && String(pick.scheduleId || pick.id || '') === String(sid);
              return `
                <div class="exam-slot-pill ${examSignal(sl)}">
                  <div>
                    <strong>${escapeHtml(`${dateStr} ${timeStr}`.trim() || 'Slot')}</strong>
                    ${room ? `<span class="muted small"> • ${escapeHtml(room)}</span>` : ''}
                    ${free !== null ? `<span class="muted small"> • ${escapeHtml(t('seatsLeft', { n: free }))}</span>` : ''}
                  </div>
                  <button type="button" class="btn-primary btn-xs" data-pick-list="${subj.listId}" data-pick-sched="${sid}" ${pickedThis ? 'disabled' : ''}>
                    ${escapeHtml(pickedThis ? '✓' : t('pickSlotBtn'))}
                  </button>
                </div>
              `;
            }).join('')}
          </div>`
        : `<div class="row-sub" style="margin-top:4px;">${escapeHtml(slots.length > 0 ? t('openSlotsAvailable', { n: slots.length }) : t('noOpenSlots'))}</div>`;

      return `
        <div class="card exam-card ${examSignal(pick)}">
          <div class="subject-top">
            <div class="row-title">${escapeHtml(pickText(subj.name || subj, 'Subject'))}</div>
            <span class="badge ${subj.admitted ? 'badge-green' : 'badge-red'}">
              ${escapeHtml(subj.admitted ? t('admitted') : t('notAdmitted'))}
            </span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <div class="row-sub" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span>${escapeHtml(pickLabel)}</span>
              ${pickOriginBadge}
            </div>
            ${cancelBtnHtml}
          </div>
          ${slotsHtml}
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-pick-list]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const listId = Number(btn.dataset.pickList);
        const scheduleId = Number(btn.dataset.pickSched);
        btn.disabled = true;
        try {
          const res = await window.bsma.pickExamSlot({ listId, scheduleId, examType: currentType });
          if (res?.result === 'yes' || res?.success || !res?.error) {
            showToast(t('slotPickedToast'));
            await loadExamType(currentType);
          } else {
            showToast(res?.error || res?.message || 'Could not reserve slot.');
            btn.disabled = false;
          }
        } catch (err) {
          btn.disabled = false;
          if (!(await handleApiError(err))) showToast(err.message);
        }
      });
    });

    listEl.querySelectorAll('[data-cancel-exam]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm(t('confirmCancelSlot'))) return;
        const listId = Number(btn.dataset.cancelExam);
        btn.disabled = true;
        try {
          const res = await window.bsma.cancelExamSlot({ listId, examType: currentType });
          if (res?.result === 'yes' || res?.success || !res?.error) {
            showToast(t('slotCanceledToast'));
            await loadExamType(currentType);
          } else {
            showToast(res?.error || res?.message || 'Could not cancel slot.');
            btn.disabled = false;
          }
        } catch (err) {
          btn.disabled = false;
          if (!(await handleApiError(err))) showToast(err.message);
        }
      });
    });
  }

  // ============================================================================
  // D. LMS HUB (#tab-lms)
  // ============================================================================
  let lmsBound = false;
  function bindLmsControls() {
    if (lmsBound) return;
    lmsBound = true;
    document.getElementById('lms-group-select')?.addEventListener('change', (e) => {
      const { state } = ctx();
      const sel = e.target;
      const opt = sel.options[sel.selectedIndex];
      state.portalCache.lmsRegGroupId = sel.value;
      state.portalCache.lmsLearningYear = opt?.dataset?.year || '';
      state.portalCache.lmsLoaded = false;
      state.portalCache.lmsSelectedCourse = null;
      renderLms();
    });
    document.getElementById('lms-refresh-btn')?.addEventListener('click', () => {
      const { state } = ctx();
      state.portalCache.lmsLoaded = false;
      state.portalCache.lmsContentByGroup = {};
      renderLms();
    });
    document.getElementById('lms-back-btn')?.addEventListener('click', () => {
      const { state } = ctx();
      state.portalCache.lmsSelectedCourse = null;
      renderLms();
    });
  }

  async function renderLms() {
    bindLmsControls();
    const { state, t, escapeHtml, handleApiError } = ctx();
    const epoch = state.sessionEpoch;
    const coursesGrid = document.getElementById('lms-courses-grid');
    const detailPanel = document.getElementById('lms-detail-panel');
    const groupSelect = document.getElementById('lms-group-select');
    if (!coursesGrid || !detailPanel) return;

    if (!state.portalCache.lmsLoaded) {
      coursesGrid.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
      detailPanel.classList.add('hidden');
      try {
        const res = await window.bsma.getLmsGroupsAndCourses({
          learningYear: state.portalCache.lmsLearningYear || '',
          registrationGroupId: state.portalCache.lmsRegGroupId || '',
        });
        if (epoch !== state.sessionEpoch) return;
        state.portalCache.lmsData = res;
        state.portalCache.lmsLoaded = true;
        if (res.selectedGroup) {
          state.portalCache.lmsRegGroupId = res.selectedGroup.id;
          state.portalCache.lmsLearningYear = res.selectedGroup.year || res.selectedGroup.learningYear || '';
        }
      } catch (err) {
        if (epoch !== state.sessionEpoch) return;
        if (await handleApiError(err)) return;
        coursesGrid.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
        return;
      }
    }

    const lmsData = state.portalCache.lmsData || { groups: [], courses: [] };
    if (groupSelect) {
      groupSelect.innerHTML = lmsData.groups.map((g) => {
        const isSel = String(g.id) === String(state.portalCache.lmsRegGroupId || lmsData.selectedGroup?.id || '');
        const yearStr = g.seasonYear || g.year || g.learningYear || '';
        const seasonStr = g.comment || g.season || '';
        const label = pickText(g.name, [yearStr, seasonStr].filter(Boolean).join(' — ') || `#${g.id}`);
        return `<option value="${escapeHtml(g.id)}" data-year="${escapeHtml(g.year || g.learningYear || '')}" ${isSel ? 'selected' : ''}>${escapeHtml(label)}</option>`;
      }).join('');
    }

    const selected = state.portalCache.lmsSelectedCourse;
    if (selected) {
      coursesGrid.classList.add('hidden');
      detailPanel.classList.remove('hidden');
      await renderLmsDetail(selected);
      return;
    }

    detailPanel.classList.add('hidden');
    coursesGrid.classList.remove('hidden');
    const courses = Array.isArray(lmsData.courses) ? lmsData.courses : [];
    if (!courses.length) {
      coursesGrid.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('lmsNoCourses'))}</div></div>`;
      return;
    }

    coursesGrid.innerHTML = courses.map((course) => {
      const cname = pickText(course, 'Course');
      const unread = Number(course.notifications || 0);
      const subItems = Array.isArray(course.items) ? course.items : [];
      const btnsHtml = subItems.map((it) => {
        const typeLabel = getSlotTypeLabel(it.type);
        const itUnread = Number(it.notifications || 0);
        return `
          <button type="button" class="btn-ghost btn-sm"
            data-lms-open-course="${escapeHtml(course.listId)}"
            data-lms-group="${escapeHtml(it.courseGroupId)}"
            data-lms-title="${escapeHtml(`${cname} — ${it.groupName || ''} (${typeLabel})`)}">
            ${escapeHtml(it.groupName || typeLabel)} (${escapeHtml(typeLabel)})
            ${itUnread > 0 ? `<span class="badge badge-blue" style="margin-left:4px;">${itUnread}</span>` : ''}
          </button>
        `;
      }).join('');

      return `
        <div class="lms-course-card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <div class="row-title">${escapeHtml(cname)}</div>
            ${unread > 0 ? `<span class="badge badge-blue">${unread}</span>` : ''}
          </div>
          <div class="lms-group-btns">${btnsHtml}</div>
        </div>
      `;
    }).join('');

    coursesGrid.querySelectorAll('[data-lms-open-course]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.portalCache.lmsSelectedCourse = {
          courseId: btn.dataset.lmsOpenCourse,
          groupId: btn.dataset.lmsGroup,
          title: btn.dataset.lmsTitle,
          subtab: state.portalCache.lmsDetailSubtab || 'announcements',
        };
        renderLms();
      });
    });
  }

  async function renderLmsDetail(selected) {
    const { state, t, escapeHtml, showToast, handleApiError } = ctx();
    const epoch = state.sessionEpoch;
    const titleEl = document.getElementById('lms-detail-title');
    const subtabsEl = document.getElementById('lms-detail-subtabs');
    const bodyEl = document.getElementById('lms-detail-body');
    if (titleEl) titleEl.textContent = selected.title;

    const sub = selected.subtab || 'announcements';
    if (subtabsEl) {
      const tabs = [
        { id: 'announcements', label: t('lmsAnnouncements') },
        { id: 'assignments', label: t('lmsAssignments') },
        { id: 'materials', label: t('lmsMaterials') },
      ];
      subtabsEl.innerHTML = tabs.map((tb) => `
        <button type="button" class="subtab-btn ${sub === tb.id ? 'active' : ''}" data-lms-sub="${tb.id}">${escapeHtml(tb.label)}</button>
      `).join('');
      subtabsEl.querySelectorAll('[data-lms-sub]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selected.subtab = btn.dataset.lmsSub;
          state.portalCache.lmsDetailSubtab = selected.subtab;
          renderLmsDetail(selected);
        });
      });
    }

    state.portalCache.lmsContentByGroup = state.portalCache.lmsContentByGroup || {};
    const key = `${selected.courseId}:${selected.groupId}`;
    if (!state.portalCache.lmsContentByGroup[key]) {
      bodyEl.innerHTML = `<div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div>`;
      try {
        const content = await window.bsma.getLmsCourseContent({
          courseId: selected.courseId,
          groupId: selected.groupId,
        });
        if (epoch !== state.sessionEpoch) return;
        state.portalCache.lmsContentByGroup[key] = content;
      } catch (err) {
        if (epoch !== state.sessionEpoch) return;
        if (await handleApiError(err)) return;
        bodyEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
        return;
      }
    }

    const data = state.portalCache.lmsContentByGroup[key] || { announcements: [], assignments: [], materials: [] };

    const renderFileLinks = (fileUrls) => {
      const files = Array.isArray(fileUrls) ? fileUrls.filter(Boolean) : [];
      if (!files.length) return '';
      return `
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
          ${files.map((url) => {
            const name = decodeURIComponent(String(url).split('/').pop() || 'file');
            return `
              <span class="badge badge-muted" style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px;">
                <span>📎 ${escapeHtml(name)}</span>
                <button type="button" class="btn-ghost btn-xs" data-file-url="${escapeHtml(url)}" data-file-name="${escapeHtml(name)}" data-file-open="1">${escapeHtml(t('lmsOpenFile'))}</button>
                <button type="button" class="btn-ghost btn-xs" data-file-url="${escapeHtml(url)}" data-file-name="${escapeHtml(name)}" data-file-open="0">${escapeHtml(t('lmsDownloadFile'))}</button>
              </span>
            `;
          }).join('')}
        </div>
      `;
    };

    if (sub === 'announcements') {
      const items = data.announcements || [];
      if (!items.length) {
        bodyEl.innerHTML = `<div class="muted">${escapeHtml(t('lmsNoAnnouncements'))}</div>`;
      } else {
        bodyEl.innerHTML = items.map((a) => {
          const comments = Array.isArray(a.comments) ? a.comments : [];
          return `
            <div class="lms-announcement-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${escapeHtml(pickText(a.title || a, 'Announcement'))}</strong>
                <span class="muted small">${escapeHtml(a.created_at || '')}</span>
              </div>
              <div class="muted small" style="margin-top:6px;">${safeRichTextHtml(a.text || a.description || a.comment || '')}</div>
              ${renderFileLinks(a.file_urls)}
              ${comments.length ? `
                <div style="margin-top:8px;">
                  ${comments.map((cm) => `
                    <div class="lms-comment-item">
                      <strong>${escapeHtml(pickText(cm.author || cm.user || cm.authorName, ''))}</strong>
                      <span class="muted small"> ${escapeHtml(cm.created_at || '')}</span>
                      <div>${safeRichTextHtml(cm.comment || cm.text || '')}</div>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
              <form class="lms-comment-form" data-ann-comment-form="${escapeHtml(a.id)}">
                <input type="text" class="search-input" style="flex:1;" placeholder="${escapeHtml(t('lmsAddCommentPlaceholder'))}" />
                <button type="submit" class="btn-primary btn-sm">${escapeHtml(t('lmsPostComment'))}</button>
              </form>
            </div>
          `;
        }).join('');
      }
    } else if (sub === 'assignments') {
      const items = data.assignments || [];
      if (!items.length) {
        bodyEl.innerHTML = `<div class="muted">${escapeHtml(t('lmsNoAssignments'))}</div>`;
      } else {
        bodyEl.innerHTML = items.map((ass) => {
          const done = Boolean(ass.student_answer || ass.student_files);
          const hasScore = ass.student_score !== null && ass.student_score !== undefined;
          return `
            <div class="lms-assignment-row">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${escapeHtml(pickText(ass.title || ass, 'Assignment'))}</strong>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${ass.week ? `<span class="badge badge-blue">W${escapeHtml(ass.week)}</span>` : ''}
                  <span class="badge ${done ? 'badge-green' : 'badge-amber'}">${escapeHtml(done ? t('lmsSubmitted') : t('lmsPending'))}</span>
                  ${hasScore ? `<span class="badge badge-purple">${escapeHtml(t('lmsScore'))}: ${escapeHtml(ass.student_score)}</span>` : ''}
                </div>
              </div>
              ${ass.end_date ? `<div class="row-sub" style="margin-top:4px;">${escapeHtml(t('lmsDeadline'))}: ${escapeHtml(ass.end_date)}</div>` : ''}
              ${ass.description ? `<div class="muted small" style="margin-top:6px;">${safeRichTextHtml(ass.description)}</div>` : ''}
              ${ass.student_comment ? `<div class="lms-comment-item"><strong>Feedback:</strong> ${safeRichTextHtml(ass.student_comment)}</div>` : ''}
              ${renderFileLinks(ass.file_urls)}
            </div>
          `;
        }).join('');
      }
    } else {
      const items = data.materials || [];
      if (!items.length) {
        bodyEl.innerHTML = `<div class="muted">${escapeHtml(t('lmsNoMaterials'))}</div>`;
      } else {
        bodyEl.innerHTML = items.map((mat) => `
          <div class="lms-material-row">
            <strong>${escapeHtml(pickText(mat.title || mat, 'Material'))}</strong>
            ${mat.description ? `<div class="muted small" style="margin-top:6px;">${safeRichTextHtml(mat.description)}</div>` : ''}
            ${renderFileLinks(mat.file_urls)}
          </div>
        `).join('');
      }
    }

    bodyEl.querySelectorAll('[data-ann-comment-form]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = form.querySelector('input');
        const comment = (input?.value || '').trim();
        if (!comment) return;
        const announcementId = Number(form.dataset.annCommentForm);
        try {
          await window.bsma.addLmsComment({ announcementId, comment });
          showToast(t('lmsCommentPosted'));
          delete state.portalCache.lmsContentByGroup[key];
          renderLmsDetail(selected);
        } catch (err) {
          if (!(await handleApiError(err))) showToast(err.message);
        }
      });
    });
  }

  // ============================================================================
  // E. INBOX & CALENDAR (#tab-inbox)
  // ============================================================================
  async function renderInbox() {
    const { state, t, escapeHtml, showToast, handleApiError } = ctx();
    const epoch = state.sessionEpoch;
    const subtabsEl = document.getElementById('inbox-subtabs');
    const pollBanner = document.getElementById('inbox-poll-banner');
    const mandBanner = document.getElementById('inbox-mandatory-banner');
    const contentEl = document.getElementById('inbox-content');
    if (!contentEl || !subtabsEl) return;

    const sub = state.portalCache.inboxSubtab || 'notifications';
    subtabsEl.innerHTML = [
      { id: 'notifications', label: t('subNotifications') },
      { id: 'tasks', label: t('subTasks') },
      { id: 'calendar', label: t('subCalendar') },
      { id: 'news', label: t('subAcademyNews') },
    ].map((tb) => `
      <button type="button" class="subtab-btn ${sub === tb.id ? 'active' : ''}" data-inbox-sub="${tb.id}">${escapeHtml(tb.label)}</button>
    `).join('');
    subtabsEl.querySelectorAll('[data-inbox-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.portalCache.inboxSubtab = btn.dataset.inboxSub;
        renderInbox();
      });
    });

    // Poll & Mandatory alerts
    const pulse = state.data?.portalPulse || {};
    if (pollBanner) {
      if (pulse.pollAlert?.status) {
        pollBanner.innerHTML = `
          <div class="error-banner" style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
            <span>⚠ ${escapeHtml(t('mandatoryPollWarn'))}</span>
            <button type="button" class="btn-primary btn-sm" data-ext-url="https://study.bsma.edu.ge">${escapeHtml(t('openPortalBtn'))}</button>
          </div>
        `;
        pollBanner.classList.remove('hidden');
      } else {
        pollBanner.classList.add('hidden');
        pollBanner.innerHTML = '';
      }
    }

    const mandNotSeen = Array.isArray(pulse.mandatoryEvents?.notSeen) ? pulse.mandatoryEvents.notSeen : [];
    if (mandBanner) {
      if (mandNotSeen.length > 0) {
        mandBanner.innerHTML = `
          <div class="info-banner" style="margin-bottom:12px;">
            ${mandNotSeen.map((ev) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;">
                <span>📌 ${escapeHtml(pickText(ev.title || ev.name || ev, 'Event'))}</span>
                ${ev.id ? `<button type="button" class="btn-ghost btn-xs" data-cal-seen="${escapeHtml(ev.id)}">${escapeHtml(t('markSeenBtn'))}</button>` : ''}
              </div>
            `).join('')}
          </div>
        `;
        mandBanner.classList.remove('hidden');
        mandBanner.querySelectorAll('[data-cal-seen]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await window.bsma.markCalendarSeen({ id: Number(btn.dataset.calSeen) });
              pulse.mandatoryEvents.notSeen = mandNotSeen.filter((x) => String(x.id) !== String(btn.dataset.calSeen));
              renderOverviewExtras();
              renderInbox();
            } catch (err) {
              if (!(await handleApiError(err))) showToast(err.message);
            }
          });
        });
      } else {
        mandBanner.classList.add('hidden');
        mandBanner.innerHTML = '';
      }
    }

    if (sub === 'notifications') {
      const page = Number(state.portalCache.notifPage || 1);
      const q = String(state.portalCache.notifQuery || '');
      if (!state.portalCache.notifData) {
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
        try {
          const res = await window.bsma.getNotifications({ page, limit: 20, text: q, date: '' });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache.notifData = res || { data: [], total: 0 };
        } catch (err) {
          if (epoch !== state.sessionEpoch) return;
          if (await handleApiError(err)) return;
          contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
          return;
        }
      }

      const list = Array.isArray(state.portalCache.notifData?.data) ? state.portalCache.notifData.data : [];
      if (!state.portalCache.activeNotif && list.length > 0) {
        state.portalCache.activeNotif = list[0];
      }
      const activeN = state.portalCache.activeNotif;

      contentEl.innerHTML = `
        <div class="card glass-panel">
          <div style="display:flex;gap:8px;margin-bottom:12px;">
            <input id="notif-search-input" type="search" class="search-input" style="flex:1;" value="${escapeHtml(q)}" placeholder="${escapeHtml(t('searchPlaceholder'))}" />
            <button id="notif-search-btn" type="button" class="btn-primary btn-sm">${escapeHtml(t('libSearchBtn'))}</button>
          </div>
          ${list.length === 0 ? `<div class="muted">${escapeHtml(t('noNotifications'))}</div>` : `
            <div class="inbox-split">
              <div class="notif-list">
                ${list.map((n) => `
                  <button type="button" class="notif-item ${!n.read_at ? 'is-unread' : ''} ${activeN?.id === n.id ? 'active' : ''}" data-notif-id="${escapeHtml(n.id)}">
                    <div style="display:flex;justify-content:space-between;gap:6px;">
                      <strong style="font-size:12.5px;">${escapeHtml(pickText(n.title, 'Notification'))}</strong>
                      <span class="badge ${n.read_at ? 'badge-muted' : 'badge-blue'}">${escapeHtml(n.read_at ? t('readBadge') : t('unreadBadge'))}</span>
                    </div>
                    <div class="muted small" style="margin-top:4px;">${escapeHtml(n.created_at || '')}</div>
                  </button>
                `).join('')}
              </div>
              <div class="card" style="margin:0;">
                ${activeN ? `
                  <h3 style="margin-bottom:6px;">${escapeHtml(pickText(activeN.title, 'Notification'))}</h3>
                  <div class="muted small" style="margin-bottom:12px;">${escapeHtml(activeN.created_at || '')}</div>
                  <div style="font-size:13.5px;line-height:1.55;">${safeRichTextHtml(activeN.text)}</div>
                ` : ''}
              </div>
            </div>
          `}
        </div>
      `;

      document.getElementById('notif-search-btn')?.addEventListener('click', () => {
        state.portalCache.notifQuery = document.getElementById('notif-search-input')?.value || '';
        state.portalCache.notifPage = 1;
        state.portalCache.notifData = null;
        state.portalCache.activeNotif = null;
        renderInbox();
      });
      contentEl.querySelectorAll('[data-notif-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const item = list.find((x) => String(x.id) === String(btn.dataset.notifId));
          if (!item) return;
          state.portalCache.activeNotif = item;
          if (!item.read_at) {
            try {
              const r = await window.bsma.markNotificationRead({ notification: item });
              item.read_at = r?.result || new Date().toISOString();
              if (state.data?.portalPulse?.unreadNotifications) {
                const cur = extractCountVal(state.data.portalPulse.unreadNotifications);
                state.data.portalPulse.unreadNotifications = { inbox: Math.max(0, cur - 1), required: 0 };
              }
              renderOverviewExtras();
            } catch {
              // ignore mark-read hiccup
            }
          }
          renderInbox();
        });
      });
    } else if (sub === 'tasks') {
      if (!state.portalCache.tasksData) {
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
        try {
          const res = await window.bsma.getTasks({ page: 1, limit: 25, filter: {} });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache.tasksData = res || { data: [], total: 0 };
        } catch (err) {
          if (epoch !== state.sessionEpoch) return;
          if (await handleApiError(err)) return;
          contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
          return;
        }
      }

      const tasksUnavailable = Boolean(state.portalCache.tasksData?.unavailable);
      const items = Array.isArray(state.portalCache.tasksData?.data) ? state.portalCache.tasksData.data : [];
      contentEl.innerHTML = `
        <div class="card glass-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h3 style="margin:0;">${escapeHtml(t('subTasks'))}</h3>
            ${tasksUnavailable ? '' : `<button id="tasks-mark-read-btn" type="button" class="btn-ghost btn-sm">${escapeHtml(t('markTasksReadBtn'))}</button>`}
          </div>
          ${tasksUnavailable
            ? `<div class="info-banner">${escapeHtml(t('tasksUnavailableNotice'))}</div>`
            : (items.length === 0 ? `<div class="muted">${escapeHtml(t('noTasks'))}</div>` : items.map((tk) => `
            <div class="lms-assignment-row">
              <div style="display:flex;justify-content:space-between;gap:8px;">
                <strong>${escapeHtml(pickText(tk.title || tk.listName || tk, 'Task'))}</strong>
                <span class="muted small">${escapeHtml(tk.created_at || '')}</span>
              </div>
              <div class="muted small" style="margin-top:6px;">${safeRichTextHtml(tk.text || tk.description || '')}</div>
            </div>
          `).join(''))}
        </div>
      `;
      document.getElementById('tasks-mark-read-btn')?.addEventListener('click', async () => {
        try {
          await window.bsma.markTasksRead();
          if (state.data?.portalPulse) state.data.portalPulse.unreadTasks = { inbox: 0, required: 0 };
          renderOverviewExtras();
          showToast('✓ ' + t('markTasksReadBtn'));
        } catch (err) {
          if (!(await handleApiError(err))) showToast(err.message);
        }
      });
    } else {
      // Official Calendar
      const weekOffset = Number(state.portalCache.calWeekOffset || 0);
      if (!state.portalCache.calData || state.portalCache.calLoadedOffset !== weekOffset) {
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
        try {
          const res = await window.bsma.getCalendar({ weekOffset, page: 1, limit: 25 });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache.calData = res;
          state.portalCache.calLoadedOffset = weekOffset;
        } catch (err) {
          if (epoch !== state.sessionEpoch) return;
          if (await handleApiError(err)) return;
          contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
          return;
        }
      }

      const cal = state.portalCache.calData || { dates: [], items: [], nativeList: [] };
      const nativeList = Array.isArray(cal.nativeList) ? cal.nativeList : [];
      const rangeStr = cal.dates?.length >= 2 ? `${cal.dates[0].date} — ${cal.dates[cal.dates.length - 1].date}` : '';

      contentEl.innerHTML = `
        <div class="card glass-panel" style="margin-bottom:14px;">
          <div class="card-header wrap-header" style="margin-bottom:10px;">
            <h3 style="margin:0;">${escapeHtml(t('calendarWeekGrid'))}</h3>
            <div class="inline-controls">
              <button id="cal-prev-btn" type="button" class="btn-ghost btn-sm">${escapeHtml(t('prevWeek'))}</button>
              <button id="cal-today-btn" type="button" class="btn-ghost btn-sm">${escapeHtml(t('thisWeek'))}</button>
              <button id="cal-next-btn" type="button" class="btn-ghost btn-sm">${escapeHtml(t('nextWeek'))}</button>
              <span class="version-pill">${escapeHtml(rangeStr)}</span>
            </div>
          </div>
          <div class="timetable-grid">
            ${(cal.dates || []).map((d, idx) => {
              const events = [];
              if (Array.isArray(cal.items)) {
                for (const row of cal.items) {
                  const dayEvents = row?.days?.[d.date] || row?.days?.[idx] || [];
                  if (Array.isArray(dayEvents)) events.push(...dayEvents);
                }
              }
              return `
                <div class="day-column">
                  <div class="day-column-header">
                    <strong>${escapeHtml(d.day || d.date)}</strong>
                    <span class="muted small">${escapeHtml(d.date)}</span>
                  </div>
                  ${events.length ? events.map((ev) => `
                    <div class="class-slot-card">
                      <strong>${escapeHtml(pickText(ev.title || ev.name || ev, 'Event'))}</strong>
                      ${ev.text || ev.description ? `<div class="muted small">${safeRichTextHtml(ev.text || ev.description)}</div>` : ''}
                    </div>
                  `).join('') : `<div class="muted small">—</div>`}
                </div>
              `;
            }).join('')}
          </div>
        </div>
        <div class="card glass-panel">
          <h3>${escapeHtml(t('calendarEventsList'))}</h3>
          ${nativeList.length === 0 ? `<div class="muted small">${escapeHtml(t('noCalendarEvents'))}</div>` : nativeList.map((ev) => {
            const files = Array.isArray(ev.files) ? ev.files.filter((f) => isSafeHttpUrl(f?.address || f?.url || '')) : [];
            const isUnseen = ev.seen === 0 || ev.seen === false;
            const dateStr = [ev.startDate || ev.date || ev.created_at || '', ev.time ? String(ev.time).slice(0, 5) : ''].filter(Boolean).join(' ');
            const filesHtml = files.length
              ? `<div class="cal-file-chips">
                  ${files.map((f) => {
                    const url = f.address || f.url;
                    let fname = f.originalName || f.fileName || 'attachment';
                    try { fname = decodeURIComponent(fname); } catch { /* keep raw */ }
                    return `
                      <span class="badge badge-muted" style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px;">
                        <span>📎 ${escapeHtml(fname)}</span>
                        <button type="button" class="btn-ghost btn-xs" data-file-url="${escapeHtml(url)}" data-file-name="${escapeHtml(fname)}" data-file-open="1">${escapeHtml(t('lmsOpenFile'))}</button>
                        <button type="button" class="btn-ghost btn-xs" data-file-url="${escapeHtml(url)}" data-file-name="${escapeHtml(fname)}" data-file-open="0">${escapeHtml(t('lmsDownloadFile'))}</button>
                      </span>
                    `;
                  }).join('')}
                </div>`
              : '';
            return `
              <div class="lms-assignment-row">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <strong>${escapeHtml(pickText(ev.title || ev.name || ev, 'Event'))}</strong>
                    ${Number(ev.mandatory) === 1 ? `<span class="badge badge-amber">${escapeHtml(t('calMandatoryBadge'))}</span>` : ''}
                    ${isUnseen ? `<span class="badge badge-blue">${escapeHtml(t('calUnreadBadge'))}</span>` : ''}
                  </div>
                  <span class="muted small">${escapeHtml(dateStr)}${ev.authorName ? ` • ${escapeHtml(ev.authorName)}` : ''}</span>
                </div>
                ${ev.description || ev.text ? `<div class="muted small" style="margin-top:6px;">${safeRichTextHtml(ev.description || ev.text)}</div>` : ''}
                ${filesHtml}
              </div>
            `;
          }).join('')}
        </div>
      `;

      document.getElementById('cal-prev-btn')?.addEventListener('click', () => {
        state.portalCache.calWeekOffset = weekOffset - 1;
        renderInbox();
      });
      document.getElementById('cal-today-btn')?.addEventListener('click', () => {
        state.portalCache.calWeekOffset = 0;
        renderInbox();
      });
      document.getElementById('cal-next-btn')?.addEventListener('click', () => {
        state.portalCache.calWeekOffset = weekOffset + 1;
        renderInbox();
      });
      return;
    }

    if (sub === 'news') {
      const lang = state.lang === 'ka' ? 'ka' : 'en';
      const cacheKey = `academyNews:${lang}:12`;
      if (!state.portalCache[cacheKey]) {
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
        try {
          const res = await window.bsma.getAcademyNews({ lang, limit: 12 });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache[cacheKey] = res || { items: [] };
        } catch (err) {
          if (epoch !== state.sessionEpoch) return;
          contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
          return;
        }
      }

      const payload = state.portalCache[cacheKey] || { items: [] };
      const items = Array.isArray(payload.items) ? payload.items : [];
      contentEl.innerHTML = `
        <div class="card glass-panel">
          <div class="card-header wrap-header" style="margin-bottom:14px;">
            <div>
              <h3 style="margin:0;">${escapeHtml(t('academyNewsTitle'))}</h3>
              <div class="muted small">${escapeHtml(t('academyNewsSub'))}</div>
            </div>
            <div class="inline-controls">
              <button id="academy-news-refresh-btn" type="button" class="btn-ghost btn-sm">${escapeHtml(t('refreshBtn'))}</button>
              <button type="button" class="btn-primary btn-sm" data-ext-url="https://bsma.edu.ge/news">↗ bsma.edu.ge</button>
            </div>
          </div>
          ${items.length === 0 ? `<div class="muted">${escapeHtml(t('noAcademyNews'))}</div>` : `
            <div class="news-feed-grid">
              ${items.map((item) => `
                <article class="news-feed-card">
                  ${item.imageUrl ? `<div class="news-feed-thumb-wrap"><img class="news-thumb" src="${escapeHtml(item.imageUrl)}" alt="" loading="lazy" /></div>` : ''}
                  <div class="news-feed-body">
                    <div class="news-meta-row">
                      <span class="badge badge-blue">${escapeHtml(item.date || 'BSMA')}</span>
                      ${item.isMain ? `<span class="badge badge-amber">${escapeHtml(t('featuredBadge'))}</span>` : ''}
                    </div>
                    <h4 class="news-feed-title">${escapeHtml(item.title)}</h4>
                    ${item.excerpt ? `<p class="muted small news-feed-excerpt">${escapeHtml(item.excerpt)}</p>` : ''}
                    <div style="margin-top:auto;padding-top:8px;">
                      <button type="button" class="inline-ext-link" data-ext-url="${escapeHtml(item.url)}">↗ ${escapeHtml(t('readOnBsmaBtn'))}</button>
                    </div>
                  </div>
                </article>
              `).join('')}
            </div>
          `}
        </div>
      `;

      document.getElementById('academy-news-refresh-btn')?.addEventListener('click', async () => {
        delete state.portalCache[cacheKey];
        delete state.portalCache[`academyNews:${lang}:3`];
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
        try {
          const res = await window.bsma.getAcademyNews({ lang, limit: 12, forceRefresh: true });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache[cacheKey] = res || { items: [] };
          renderInbox();
        } catch (err) {
          if (epoch !== state.sessionEpoch) return;
          contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
        }
      });
    }
  }

  // ============================================================================
  // F. FINANCES, STIPEND/FELLOWSHIP, E-DOCUMENTS, COMMANDS & APPEALS (#tab-services)
  // ============================================================================
  const CURRENCY_MAP = { 1: '₾', 2: '$', 3: '€' };

  async function renderServices() {
    const { state, t, escapeHtml, showToast, handleApiError } = ctx();
    const epoch = state.sessionEpoch;
    const subtabsEl = document.getElementById('services-subtabs');
    const contentEl = document.getElementById('services-content');
    if (!subtabsEl || !contentEl) return;

    const sub = state.portalCache.servicesSubtab || 'finances';
    subtabsEl.innerHTML = [
      { id: 'finances', label: t('subFinances') },
      { id: 'docs', label: t('subDocsCommands') },
      { id: 'appeals', label: t('subAppeals') },
    ].map((tb) => `
      <button type="button" class="subtab-btn ${sub === tb.id ? 'active' : ''}" data-svc-sub="${tb.id}">${escapeHtml(tb.label)}</button>
    `).join('');
    subtabsEl.querySelectorAll('[data-svc-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.portalCache.servicesSubtab = btn.dataset.svcSub;
        renderServices();
      });
    });

    if (sub === 'finances') {
      const seasonId = state.portalCache.finSeasonId || null;
      const eduId = state.data?.eduId || state.data?.card?.view?.eduId || state.data?.student?.educationInfo?.id || null;
      if (!state.portalCache.finData) {
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
        try {
          const res = await window.bsma.getFinancesAndFellowship({ learningSeasonId: seasonId, page: 1, limit: 25, eduId });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache.finData = res;
        } catch (err) {
          if (epoch !== state.sessionEpoch) return;
          if (await handleApiError(err)) return;
          contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
          return;
        }
      }

      const fd = state.portalCache.finData || {};
      const acc = fd.meta?.account || {};
      const pv = fd.portalAccountView || state.data?.dashboardInfo?.view || state.data?.card?.view || {};
      const regInfo = fd.registrationInfo || state.data?.registrationInfo || null;
      const extra = fd.officialExtra || null;
      const cur = CURRENCY_MAP[acc.currency || pv.defaultCurrency] || acc.currencySymbol || '₾';
      const verified = Boolean(
        fd.verifyStatus?.verified ||
        fd.verifyStatus?.result === 'yes' ||
        fd.verifyStatus?.status === 1 ||
        pv.financeVerified
      );
      const legacyFinAvailable = fd.legacyFinancesAvailable !== false;
      const felBookingAvailable = fd.fellowshipBookingAvailable !== false;
      const regHistory = Array.isArray(fd.registrationHistory) ? fd.registrationHistory : [];

      const liveBalance = regInfo?.balance ?? acc.balance ?? null;
      const creditLimit = regInfo?.calcCredits?.creditLimit ?? null;
      const officialGpa = pv.gpa ?? extra?.gpa ?? null;
      const officialCredits = pv.credit ?? extra?.credit ?? null;

      const availChildren = fd.fellowshipAvailable?.dates && typeof fd.fellowshipAvailable.dates === 'object'
        ? Object.values(fd.fellowshipAvailable.dates).flat()
        : [];
      const availList = availChildren.length
        ? availChildren
        : (Array.isArray(fd.fellowshipAvailable?.data) ? fd.fellowshipAvailable.data : []);
      const myDates = Array.isArray(fd.fellowshipMyDates) ? fd.fellowshipMyDates : [];

      contentEl.innerHTML = `
        <div class="card glass-panel" style="margin-bottom:14px;">
          <div class="card-header wrap-header">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <h3 style="margin:0;">${escapeHtml(t('finPortalAccountTitle'))}</h3>
              <span class="badge ${verified ? 'badge-green' : 'badge-amber'}">${escapeHtml(verified ? t('finVerified') : t('finNotVerified'))}</span>
              ${pv.allowBuyCredit !== undefined ? `<span class="badge badge-muted">${escapeHtml(pv.allowBuyCredit ? t('finBuyCreditAllowed') : t('finBuyCreditLocked'))}</span>` : ''}
              ${extra?.validUntil ? `<span class="badge badge-blue">${escapeHtml(t('finValidUntil', { date: extra.validUntil }))}</span>` : ''}
            </div>
            ${Array.isArray(fd.learningYears) && fd.learningYears.length ? `
              <select id="fin-season-select" class="select-input compact">
                ${fd.learningYears.map((y) => `<option value="${escapeHtml(y.id)}" ${String(y.id) === String(fd.activeSeasonId) ? 'selected' : ''}>${escapeHtml(pickText(y.name || y.year || y, y.id))}</option>`).join('')}
              </select>
            ` : ''}
          </div>
          <div class="finance-kpi-grid">
            <div class="kpi-card">
              <div class="kpi-label">${escapeHtml(t('finBalance'))}</div>
              <div class="kpi-value" style="color:var(--green);">${liveBalance !== null ? `${escapeHtml(liveBalance)} ${escapeHtml(cur)}` : '—'}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">${escapeHtml(t('finCreditLimit'))}</div>
              <div class="kpi-value">${creditLimit !== null ? escapeHtml(creditLimit) : '—'}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">${escapeHtml(t('finOfficialGpa'))}</div>
              <div class="kpi-value" style="color:#60a5fa;">${officialGpa !== null ? escapeHtml(Number(officialGpa).toFixed(2)) : '—'}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">${escapeHtml(t('finOfficialCredits'))}</div>
              <div class="kpi-value">${officialCredits !== null ? `${escapeHtml(officialCredits)} ECTS` : '—'}</div>
            </div>
          </div>
          ${(!legacyFinAvailable && !felBookingAvailable)
            ? `<div class="info-banner" style="margin-top:12px;">ℹ ${escapeHtml(t('finLegacyUnavailable'))}</div>`
            : ''}
        </div>

        ${fd.stipendiaInfo?.result === true ? `<div class="info-banner" style="margin-bottom:14px;">${escapeHtml(t('stipendiaAlertWarn'))}</div>` : ''}

        ${regHistory.length ? `
          <div class="card glass-panel" style="margin-bottom:14px;">
            <h3>${escapeHtml(t('regHistoryTitle'))}</h3>
            <table class="portal-data-table">
              <thead><tr><th>ID</th><th>${escapeHtml(t('tableSeason'))}</th><th>${escapeHtml(t('tableYear'))}</th><th>${escapeHtml(t('tableCreditLimit'))}</th></tr></thead>
              <tbody>
                ${regHistory.map((rh) => `
                  <tr>
                    <td>${escapeHtml(rh.id ?? '—')}</td>
                    <td>${escapeHtml(rh.comment || rh.season || '—')}</td>
                    <td>${escapeHtml(rh.seasonYear || rh.year || '—')}</td>
                    <td>${escapeHtml(rh.semesterCredit || rh.yearCreditLimit || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}

        ${felBookingAvailable ? `
          <div class="card glass-panel" style="margin-bottom:14px;">
            <h3>${escapeHtml(t('fellowshipTitle'))}</h3>
            <div style="margin-bottom:10px;">
              <strong>${escapeHtml(t('fellowshipMyDates'))}:</strong>
              ${myDates.length === 0 ? `<span class="muted small"> —</span>` : myDates.map((d, i) => `
                <div class="exam-slot-pill" style="margin-top:6px;">
                  <span>${escapeHtml(d.examDateTime || d.examDate || JSON.stringify(d))}</span>
                  <button type="button" class="btn-ghost btn-xs btn-danger-ghost" data-fel-cancel="${i}">${escapeHtml(t('cancelBtn'))}</button>
                </div>
              `).join('')}
            </div>
            <div>
              <strong>${escapeHtml(t('fellowshipAvailable'))}:</strong>
              ${availList.length === 0 ? `<span class="muted small"> —</span>` : availList.slice(0, 12).map((d, i) => `
                <div class="exam-slot-pill" style="margin-top:6px;">
                  <span>${escapeHtml(d.examDateTime || d.examDate || JSON.stringify(d))}</span>
                  <button type="button" class="btn-primary btn-xs" data-fel-reserve="${i}" ${d.disable === 'yes' ? 'disabled' : ''}>${escapeHtml(t('reserveBtn'))}</button>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        ${legacyFinAvailable ? `
          <div class="card glass-panel">
            <h3>${escapeHtml(t('finPaymentsHistory'))}</h3>
            ${Array.isArray(fd.events) && fd.events.length ? `
              <table class="portal-data-table">
                <thead><tr><th>ID</th><th>${escapeHtml(t('tableAction'))}</th><th>${escapeHtml(t('tableAmount'))}</th><th>${escapeHtml(t('tableDate'))}</th></tr></thead>
                <tbody>
                  ${fd.events.map((ev) => `
                    <tr>
                      <td>${escapeHtml(ev.id ?? '—')}</td>
                      <td>${escapeHtml(pickText(ev.action || ev.type || ev.description, '—'))}</td>
                      <td><strong>${escapeHtml(ev.amount ?? '—')} ${escapeHtml(cur)}</strong></td>
                      <td>${escapeHtml(ev.date || ev.created_at || '—')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : `<div class="muted small">—</div>`}
          </div>
        ` : ''}
      `;

      document.getElementById('fin-season-select')?.addEventListener('change', (e) => {
        state.portalCache.finSeasonId = e.target.value;
        state.portalCache.finData = null;
        renderServices();
      });
      contentEl.querySelectorAll('[data-fel-reserve]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const item = availList[Number(btn.dataset.felReserve)];
          if (!item) return;
          try {
            const res = await window.bsma.reserveFellowshipDate({ payload: item });
            if (res?.result === 'yes') {
              showToast('✓ ' + t('reserveBtn'));
              state.portalCache.finData = null;
              renderServices();
            } else {
              showToast(res?.error || res?.message || 'Error');
            }
          } catch (err) {
            if (!(await handleApiError(err))) showToast(err.message);
          }
        });
      });
      contentEl.querySelectorAll('[data-fel-cancel]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const item = myDates[Number(btn.dataset.felCancel)];
          if (!item) return;
          try {
            const res = await window.bsma.cancelFellowshipDate({ payload: item });
            if (res?.result === 'yes') {
              showToast('✓ ' + t('cancelBtn'));
              state.portalCache.finData = null;
              renderServices();
            } else {
              showToast(res?.error || res?.message || 'Error');
            }
          } catch (err) {
            if (!(await handleApiError(err))) showToast(err.message);
          }
        });
      });
    } else if (sub === 'docs') {
      if (!state.portalCache.docsData) {
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
        try {
          const res = await window.bsma.getDocsAndCommands({ page: 1, limit: 25 });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache.docsData = res || { documents: [], commands: [] };
        } catch (err) {
          if (epoch !== state.sessionEpoch) return;
          if (await handleApiError(err)) return;
          contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
          return;
        }
      }

      const dd = state.portalCache.docsData || { documents: [], commands: [] };
      contentEl.innerHTML = `
        <div class="card glass-panel" style="margin-bottom:14px;">
          <h3>${escapeHtml(t('elDocsTitle'))}</h3>
          ${!dd.documents.length ? `<div class="muted small">${escapeHtml(t('noElDocs'))}</div>` : dd.documents.map((doc) => {
            const fileCount = Math.max(1, Number(doc.files || 1));
            const buttons = Array.from({ length: fileCount }, (_v, idx) => `
              <span style="display:inline-flex;gap:6px;margin-right:8px;">
                <button type="button" class="btn-ghost btn-sm" data-eldoc-id="${escapeHtml(doc.id)}" data-eldoc-idx="${idx}" data-eldoc-name="${escapeHtml(doc.name || 'document')}" data-eldoc-open="1">${escapeHtml(t('elDocOpen'))}${fileCount > 1 ? ` #${idx + 1}` : ''}</button>
                <button type="button" class="btn-primary btn-sm" data-eldoc-id="${escapeHtml(doc.id)}" data-eldoc-idx="${idx}" data-eldoc-name="${escapeHtml(doc.name || 'document')}" data-eldoc-open="0">${escapeHtml(t('elDocSave'))}${fileCount > 1 ? ` #${idx + 1}` : ''}</button>
              </span>
            `).join('');
            return `
              <div class="doc-card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <div>
                  <strong>${escapeHtml(pickText(doc.name, `Document #${doc.id}`))}</strong>
                  ${doc.created_at ? `<div class="muted small">${escapeHtml(doc.created_at)}</div>` : ''}
                </div>
                <div>${buttons}</div>
              </div>
            `;
          }).join('')}
        </div>
        <div class="card glass-panel">
          <h3>${escapeHtml(t('commandsTitle'))}</h3>
          ${!dd.commands.length ? `<div class="muted small">${escapeHtml(t('noCommands'))}</div>` : `
            <table class="portal-data-table">
              <thead><tr><th>ID</th><th>${escapeHtml(t('tableType'))}</th><th>${escapeHtml(t('tableStartDate'))}</th><th>${escapeHtml(t('tableDescription'))}</th></tr></thead>
              <tbody>
                ${dd.commands.map((cmd) => `
                  <tr>
                    <td>${escapeHtml(cmd.id ?? '—')}</td>
                    <td>${escapeHtml(pickText(cmd.type || cmd.category, '—'))}</td>
                    <td>${escapeHtml(cmd.startDate || cmd.createdDate || '—')}</td>
                    <td>${safeRichTextHtml(cmd.desc || cmd.description || '')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `}
        </div>
      `;

      contentEl.querySelectorAll('[data-eldoc-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            const res = await window.bsma.downloadElDocument({
              docId: btn.dataset.eldocId,
              fileIndex: Number(btn.dataset.eldocIdx || 0),
              suggestedName: btn.dataset.eldocName,
              openAfter: btn.dataset.eldocOpen === '1',
            });
            if (res?.saved) showToast(`✓ ${btn.dataset.eldocName}`);
          } catch (err) {
            if (!(await handleApiError(err))) showToast(err.message);
          } finally {
            btn.disabled = false;
          }
        });
      });
    } else {
      // Grade Appeals & Chancellery
      if (!state.portalCache.chancelleryData) {
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
        try {
          const res = await window.bsma.getChancellery({ page: 1, limit: 20 });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache.chancelleryData = res || { journals: [], reappealSubjects: [], appelation: [] };
        } catch (err) {
          if (epoch !== state.sessionEpoch) return;
          if (await handleApiError(err)) return;
          contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
          return;
        }
      }

      const cd = state.portalCache.chancelleryData;
      const appeals = Array.isArray(cd.appelation) ? cd.appelation : [];
      const reappeal = Array.isArray(cd.reappealSubjects) ? cd.reappealSubjects : [];
      const journals = Array.isArray(cd.journals) ? cd.journals : [];

      if (!appeals.length && !reappeal.length && !journals.length) {
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('noAppeals'))}</div></div>`;
        return;
      }

      contentEl.innerHTML = `
        <div class="card glass-panel" style="margin-bottom:14px;">
          <h3>${escapeHtml(t('appealsActive'))}</h3>
          ${!appeals.length ? `<div class="muted small">—</div>` : appeals.map((ap) => `
            <div class="appeal-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${escapeHtml(pickText(ap.book || ap.subject || ap.name, `Appeal #${ap.id}`))}</strong>
                <button type="button" class="btn-ghost btn-xs" data-appeal-comments="${escapeHtml(ap.id)}">${escapeHtml(t('viewCommentsBtn'))}</button>
              </div>
              <div class="muted small">${escapeHtml(ap.status || ap.created_at || '')}</div>
              <div id="appeal-comments-${escapeHtml(ap.id)}" class="hidden" style="margin-top:8px;"></div>
            </div>
          `).join('')}
        </div>
        <div class="card glass-panel" style="margin-bottom:14px;">
          <h3>${escapeHtml(t('appealsEligible'))}</h3>
          ${!reappeal.length ? `<div class="muted small">—</div>` : reappeal.map((r) => `
            <div class="list-row">
              <strong>${escapeHtml(pickText(r.book || r.subject || r.name, 'Subject'))}</strong>
              <span class="badge ${r.alreadySent ? 'badge-amber' : 'badge-green'}">${escapeHtml(r.alreadySent ? 'Sent' : 'Open')}</span>
            </div>
          `).join('')}
        </div>
        <div class="card glass-panel">
          <h3>${escapeHtml(t('appealsSent'))}</h3>
          ${!journals.length ? `<div class="muted small">—</div>` : journals.map((j) => `
            <div class="list-row">
              <div>
                <strong>${escapeHtml(pickText(j.title || j.template || j, `Request #${j.id}`))}</strong>
                <div class="muted small">${escapeHtml(j.created_at || j.date || '')}</div>
              </div>
              <span class="badge badge-blue">${escapeHtml(pickText(j.status, 'Sent'))}</span>
            </div>
          `).join('')}
        </div>
      `;

      contentEl.querySelectorAll('[data-appeal-comments]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.appealComments;
          const target = document.getElementById(`appeal-comments-${id}`);
          if (!target) return;
          target.classList.remove('hidden');
          target.innerHTML = `<div class="muted small sonar">${escapeHtml(t('loadingDetails'))}</div>`;
          try {
            const res = await window.bsma.getAppealComments({ id: Number(id) });
            const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
            target.innerHTML = list.length
              ? list.map((c) => `<div class="lms-comment-item">${safeRichTextHtml(c.comment || c.text || c)}</div>`).join('')
              : `<div class="muted small">—</div>`;
          } catch (err) {
            if (!(await handleApiError(err))) target.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
          }
        });
      });
    }
  }

  // ============================================================================
  // G. OFFICIAL GPA TREND & LECTURER SUBJECT COMMENTS
  // ============================================================================
  async function renderOfficialGpaSection() {
    const { state, t, escapeHtml, handleApiError } = ctx();
    const epoch = state.sessionEpoch;
    const container = document.getElementById('analytics-official-gpa');
    if (!container) return;

    const eduId =
      state.data?.eduId ||
      state.data?.card?.view?.eduId ||
      state.data?.card?.edu?.id ||
      state.data?.student?.educationInfo?.id;
    if (!eduId) {
      container.innerHTML = `<div class="muted small">${escapeHtml(t('officialGpaEmpty'))}</div>`;
      return;
    }

    if (!state.portalCache.officialGpa) {
      container.innerHTML = `<div class="muted small sonar">${escapeHtml(t('loadingDetails'))}</div>`;
      try {
        const res = await window.bsma.getOfficialGpa({ eduId });
        if (epoch !== state.sessionEpoch) return;
        state.portalCache.officialGpa = res || {};
      } catch (err) {
        if (epoch !== state.sessionEpoch) return;
        if (await handleApiError(err)) return;
        container.innerHTML = `<div class="muted small">${escapeHtml(t('officialGpaEmpty'))}</div>`;
        return;
      }
    }

    const mode = state.portalCache.officialGpaMode || 'semester';
    const ds = mode === 'season' ? state.portalCache.officialGpa.bySeason : state.portalCache.officialGpa.bySemester;
    const labels = Array.isArray(ds?.labels) ? ds.labels : [];
    const values = Array.isArray(ds?.data) ? ds.data : [];


    const barsHtml = labels.length && values.length
      ? `<div class="gpa-bar-chart">
          ${labels.map((lbl, idx) => {
            const val = Number(values[idx] || 0);
            const hPct = Math.max(8, Math.min(100, Math.round((val / 4.0) * 100)));
            const col = idx % 2 ? 'var(--brass)' : 'var(--aqua)';
            return `
              <div class="gpa-bar-col">
                <strong style="font-size:12px;">${val.toFixed(2)}</strong>
                <div class="bar-scale"><div class="gpa-bar-fill" style="height:${hPct}%;--bar-color:${col};--step:${Math.min(350, idx * 40)}ms"></div></div>
                <span class="muted small" style="text-align:center;">${escapeHtml(String(lbl))}</span>
              </div>
            `;
          }).join('')}
        </div>`
      : `<div class="muted small">${escapeHtml(t('officialGpaEmpty'))}</div>`;

    container.innerHTML = `
      <div class="card-header wrap-header" style="margin-bottom:6px;">
        <div>
          <h3 style="margin:0;">${escapeHtml(t('officialGpaTitle'))}</h3>
          <div class="muted small">${escapeHtml(t('officialGpaSub'))}</div>
        </div>
        <div class="subtab-bar">
          <button type="button" class="subtab-btn ${mode === 'semester' ? 'active' : ''}" data-gpa-mode="semester">${escapeHtml(t('gpaBySemester'))}</button>
          <button type="button" class="subtab-btn ${mode === 'season' ? 'active' : ''}" data-gpa-mode="season">${escapeHtml(t('gpaBySeason'))}</button>
        </div>
      </div>
      ${barsHtml}
    `;

    container.querySelectorAll('[data-gpa-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.portalCache.officialGpaMode = btn.dataset.gpaMode;
        renderOfficialGpaSection();
      });
    });
  }

  async function loadSubjectComments(book, epoch) {
    const { state, t, escapeHtml } = ctx();
    const target = document.getElementById('modal-lecturer-comments');
    if (!target || !book?.id) return;

    if (book.commentsEnabled === false) {
      target.innerHTML = `<div class="muted small">${escapeHtml(t('noLecturerComments'))}</div>`;
      return;
    }

    target.innerHTML = `<div class="muted small sonar">${escapeHtml(t('loadingDetails'))}</div>`;
    try {
      const res = await window.bsma.getSubjectComments({ resultId: book.id });
      if (epoch !== state.sessionEpoch) return;
      const list = Array.isArray(res?.data) ? res.data : [];
      target.innerHTML = `
        <div class="row-title" style="margin-bottom:6px;">${escapeHtml(t('lecturerCommentsTitle'))}</div>
        ${list.length === 0 ? `<div class="muted small">${escapeHtml(t('noLecturerComments'))}</div>` : list.map((cm) => `
          <div class="lecturer-comment-row">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <strong>${escapeHtml(pickText(cm.authorName, '—'))}</strong>
              <span class="badge badge-blue">${escapeHtml(pickText(cm.componentName, '—'))}${cm.score !== null && cm.score !== undefined ? ` • ${cm.score}` : ''}</span>
            </div>
            <div style="margin-top:6px;">${safeRichTextHtml(cm.comment || '')}</div>
          </div>
        `).join('')}
      `;
    } catch {
      if (epoch === state.sessionEpoch) {
        target.innerHTML = `<div class="muted small">${escapeHtml(t('noLecturerComments'))}</div>`;
      }
    }
  }

  // ============================================================================
  // H. BSMA LIBRARY (#tab-library) — Login Gate + Reading Now / Read Later Shelves
  // ============================================================================
  function getLibUserKey(suffix) {
    const uname = String(ctx().state.username || 'guest').trim().toLowerCase() || 'guest';
    return `bsma_lib_${suffix}_${uname}`;
  }

  function loadReadingShelves() {
    try {
      const raw = localStorage.getItem(getLibUserKey('shelves'));
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        readingNow: Array.isArray(parsed.readingNow) ? parsed.readingNow : [],
        readLater: Array.isArray(parsed.readLater) ? parsed.readLater : [],
      };
    } catch {
      return { readingNow: [], readLater: [] };
    }
  }

  function saveReadingShelves(shelves) {
    try {
      localStorage.setItem(getLibUserKey('shelves'), JSON.stringify(shelves));
    } catch {
      // ignore storage errors
    }
  }

  function makeShelfBookKey(book) {
    if (book?.id !== undefined && book?.id !== null && String(book.id).trim() !== '') {
      return `id:${String(book.id).trim()}`;
    }
    const title = String(book?.title || '').trim().toLowerCase();
    const author = String(book?.author || '').trim().toLowerCase();
    return `custom:${title}::${author}`;
  }

  function upsertShelfBook(shelfName, book) {
    const shelves = loadReadingShelves();
    const key = book.key || makeShelfBookKey(book);
    const otherName = shelfName === 'readingNow' ? 'readLater' : 'readingNow';
    const existing = shelves[shelfName].find((x) => x.key === key) || shelves[otherName].find((x) => x.key === key);

    shelves[otherName] = shelves[otherName].filter((x) => x.key !== key);
    shelves[shelfName] = shelves[shelfName].filter((x) => x.key !== key);

    shelves[shelfName].unshift({
      key,
      id: book.id ?? existing?.id ?? null,
      title: String(book.title || existing?.title || 'Book').trim(),
      author: String(book.author || existing?.author || '').trim(),
      year: String(book.year || book.publishedYear || existing?.year || '').trim(),
      category: String(book.category || existing?.category || '').trim(),
      coverUrl: String(book.coverUrl || existing?.coverUrl || '').trim(),
      url: String(book.url || existing?.url || '').trim(),
      progress: Number.isFinite(Number(book.progress)) ? Math.min(100, Math.max(0, Number(book.progress))) : (existing?.progress || 0),
      note: book.note !== undefined ? String(book.note) : (existing?.note || ''),
      addedAt: existing?.addedAt || new Date().toISOString().slice(0, 10),
    });

    saveReadingShelves(shelves);
    return shelves;
  }

  function removeShelfBook(shelfName, key) {
    const shelves = loadReadingShelves();
    shelves[shelfName] = shelves[shelfName].filter((x) => x.key !== key);
    saveReadingShelves(shelves);
    return shelves;
  }

  function updateReadingBookMeta(key, patch) {
    const shelves = loadReadingShelves();
    const target = shelves.readingNow.find((x) => x.key === key);
    if (!target) return shelves;
    if (patch.progress !== undefined) {
      target.progress = Math.min(100, Math.max(0, Number(patch.progress) || 0));
    }
    if (patch.note !== undefined) {
      target.note = String(patch.note);
    }
    saveReadingShelves(shelves);
    return shelves;
  }

  let libBound = false;
  function bindLibraryControls() {
    if (libBound) return;
    libBound = true;

    document.getElementById('library-content')?.addEventListener('error', (e) => {
      if (e.target && e.target.classList?.contains('lib-cover-img')) {
        e.target.remove();
      }
    }, true);

    document.getElementById('lib-login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const { state, t, showToast } = ctx();
      const pnEl = document.getElementById('lib-login-pn');
      const psEl = document.getElementById('lib-login-ps');
      const remEl = document.getElementById('lib-login-remember');
      const errEl = document.getElementById('lib-login-error');
      const btn = document.getElementById('lib-login-submit');

      const pn = pnEl?.value?.trim() || '';
      const ps = psEl?.value?.trim() || '';
      const remember = Boolean(remEl?.checked);
      if (errEl) errEl.classList.add('hidden');
      if (!pn || !ps) return;

      if (btn) btn.disabled = true;
      try {
        const res = await window.bsma.loginLibrary({ pn, ps, remember });
        state.portalCache.libAuth = {
          checked: true,
          connected: Boolean(res?.connected),
          pn: res?.pn || pn,
          categories: Array.isArray(res?.categories) ? res.categories : [],
        };
        if (psEl) psEl.value = '';
        if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('goalReached');
        showToast(t('libUnlockedToast'));
        renderLibrary();
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
        }
        if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('errorTone');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById('lib-lock-btn')?.addEventListener('click', async () => {
      const { state, t, showToast } = ctx();
      try {
        await window.bsma.logoutLibrarySession?.();
      } catch {
        // ignore
      }
      state.portalCache.libAuth = { checked: true, connected: false, pn: '', categories: [] };
      state.portalCache.libLoadedKey = null;
      state.portalCache.elibLoadedKey = null;
      state.portalCache.elibItems = null;
      state.portalCache.elibIndex = null;
      state.portalCache.elibCategory = 'ALL';
      showToast(t('libSignedOutToast'));
      renderLibrary();
    });

    document.getElementById('lib-search-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const { state } = ctx();
      state.portalCache.libPage = 1;
      state.portalCache.libLoadedKey = null;
      state.portalCache.elibLoadedKey = null;
      if ((state.portalCache.libMode || 'elib') === 'elib') {
        state.portalCache.elibCategory = '';
      }
      renderLibrary();
    });
  }

  async function ensureLibraryAuthState() {
    const { state } = ctx();
    if (state.portalCache.libAuth?.checked) {
      return state.portalCache.libAuth;
    }
    try {
      const res = await window.bsma.getLibrarySessionStatus?.();
      state.portalCache.libAuth = {
        checked: true,
        connected: Boolean(res?.connected),
        pn: res?.pn || '',
        categories: Array.isArray(res?.categories) ? res.categories : [],
      };
    } catch {
      state.portalCache.libAuth = { checked: true, connected: false, pn: '', categories: [] };
    }
    return state.portalCache.libAuth;
  }

  function pickBookCoverStyle(category = '', title = '') {
    const src = `${category} ${title}`.toLowerCase();
    if (/(ნავიგ|navig|imo|კონვენც|colreg|maritime|საზღვაო|გემ|ship|sea|port|ნავსადგურ)/.test(src)) {
      return { theme: 'navy', icon: 'compass' };
    }
    if (/(მექანიკ|საინჟინ|ფიზიკ|engine|mechan|phys|electr|ტექნ|ლაბორატ)/.test(src)) {
      return { theme: 'teal', icon: 'helm' };
    }
    if (/(მათემ|ინფორმ|math|comput|inform|program|it|code)/.test(src)) {
      return { theme: 'indigo', icon: 'grid' };
    }
    if (/(ეკონომ|ფინანს|ბიზნეს|მენეჯმ|მარკეტ|ლოგისტიკ|econ|financ|busin|manag|logist)/.test(src)) {
      return { theme: 'emerald', icon: 'chart' };
    }
    if (/(ინგლის|ფსიქოლ|ტურიზმ|english|lang|psych|tour)/.test(src)) {
      return { theme: 'burgundy', icon: 'book' };
    }
    // Deterministic hash fallback across maritime themes
    let h = 0;
    for (let i = 0; i < src.length; i++) h = ((h << 5) - h + src.charCodeAt(i)) | 0;
    const themes = ['navy', 'teal', 'indigo', 'emerald', 'burgundy'];
    return { theme: themes[Math.abs(h) % themes.length], icon: 'book' };
  }

  function getBookEmblemSvg(kind) {
    if (kind === 'compass') {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="8.5"/><polygon points="12,5.5 14.2,12 12,18.5 9.8,12" fill="currentColor" fill-opacity=".28"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>`;
    }
    if (kind === 'helm') {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.2 2.2m8.4 8.4 2.2 2.2m0-12.8-2.2 2.2m-8.4 8.4-2.2 2.2"/></svg>`;
    }
    if (kind === 'grid') {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M4 10h16M10 4v16"/></svg>`;
    }
    if (kind === 'chart') {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 19h16M6 16v-4m4 4V8m4 8v-6m4 6V6"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v18H7.5A2.5 2.5 0 0 0 5 22V4.5Z"/><path d="M5 18.5A2.5 2.5 0 0 1 7.5 16H19"/></svg>`;
  }

  function renderBookCoverFrame({ title = 'Book', category = '', year = '', coverUrl = '', url = '' }, escapeHtml) {
    const { theme, icon } = pickBookCoverStyle(category, title);
    const words = String(title || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    const monogram = words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : (words[0]?.slice(0, 2) || 'BS').toUpperCase();
    const extMatch = String(url || '').match(/\.(pdf|docx?|djvu|epub|zip)(?:\?|$)/i);
    const badge = year ? String(year).slice(0, 4) : (extMatch ? extMatch[1].toUpperCase() : 'BSMA');
    const safeCover = coverUrl && isSafeHttpUrl(coverUrl) ? coverUrl : '';

    return `
      <div class="lib-cover-frame" aria-hidden="true">
        <div class="lib-cover-book lib-cover-${theme}">
          <span class="lib-cover-spine"></span>
          <span class="lib-cover-border"></span>
          <span class="lib-cover-emblem">${getBookEmblemSvg(icon)}</span>
          <span class="lib-cover-monogram">${escapeHtml(monogram)}</span>
          <span class="lib-cover-tag">${escapeHtml(badge)}</span>
          ${safeCover ? `<img class="lib-cover-img" src="${escapeHtml(safeCover)}" alt="" loading="lazy" />` : ''}
        </div>
      </div>
    `;
  }

  function renderManualAddBar(shelfName, t, escapeHtml) {
    return `
      <form id="lib-manual-add-form" class="card glass-panel lib-manual-add" data-target-shelf="${escapeHtml(shelfName)}" style="margin-bottom:14px;">
        <div class="lib-manual-add-row">
          <input id="lib-manual-title" type="text" class="search-input" placeholder="${escapeHtml(t('libAddTitlePh'))}" required />
          <input id="lib-manual-author" type="text" class="search-input" placeholder="${escapeHtml(t('libSearchAuthorPh'))}" />
          <button type="submit" class="btn-primary btn-sm">${escapeHtml(shelfName === 'readingNow' ? t('libAddReadingBtn') : t('libAddLaterBtn'))}</button>
        </div>
      </form>
    `;
  }

  async function renderLibrary() {
    bindLibraryControls();
    const { state, t, escapeHtml, showToast, handleApiError } = ctx();
    const epoch = state.sessionEpoch;
    const lockGate = document.getElementById('library-lock-gate');
    const unlockedShell = document.getElementById('library-unlocked-shell');
    const subtabsEl = document.getElementById('library-subtabs');
    const searchForm = document.getElementById('lib-search-form');
    const contentEl = document.getElementById('library-content');
    const pagEl = document.getElementById('library-pagination');
    if (!subtabsEl || !contentEl) return;

    const auth = await ensureLibraryAuthState();
    if (epoch !== state.sessionEpoch) return;

    if (!auth.connected) {
      lockGate?.classList.remove('hidden');
      unlockedShell?.classList.add('hidden');
      const pnInput = document.getElementById('lib-login-pn');
      if (pnInput && !pnInput.value && state.username && /^\d+$/.test(String(state.username).trim())) {
        pnInput.value = String(state.username).trim();
      }
      return;
    }

    lockGate?.classList.add('hidden');
    unlockedShell?.classList.remove('hidden');

    const sessionBadge = document.getElementById('lib-session-badge');
    if (sessionBadge) {
      sessionBadge.textContent = t('libSessionConnected');
      sessionBadge.className = 'badge badge-green';
    }

    const shelves = loadReadingShelves();
    const mode = state.portalCache.libMode || 'elib';
    const page = Number(state.portalCache.libPage || 1);

    subtabsEl.innerHTML = [
      { id: 'elib', label: t('libTabElib') },
      { id: 'catalog', label: t('libTabCatalog') },
      { id: 'readingNow', label: `${t('libTabReadingNow')} (${shelves.readingNow.length})` },
      { id: 'readLater', label: `${t('libTabReadLater')} (${shelves.readLater.length})` },
      { id: 'borrowed', label: t('libTabBorrowed') },
    ].map((tb) => `
      <button type="button" class="subtab-btn ${mode === tb.id ? 'active' : ''}" data-lib-mode="${tb.id}">${escapeHtml(tb.label)}</button>
    `).join('');
    subtabsEl.querySelectorAll('[data-lib-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.portalCache.libMode = btn.dataset.libMode;
        state.portalCache.libPage = 1;
        state.portalCache.libLoadedKey = null;
        renderLibrary();
      });
    });

    const isShelfMode = mode === 'readingNow' || mode === 'readLater';
    if (searchForm) {
      searchForm.classList.toggle('hidden', mode === 'borrowed' || isShelfMode);
      const langSel = document.getElementById('lib-filter-lang');
      const typeSel = document.getElementById('lib-filter-type');
      const hidePortalFilters = mode === 'elib';
      langSel?.closest('.select-face')?.classList.toggle('hidden', hidePortalFilters);
      typeSel?.closest('.select-face')?.classList.toggle('hidden', hidePortalFilters);
    }

    const readingSet = new Set(shelves.readingNow.map((x) => x.key));
    const laterSet = new Set(shelves.readLater.map((x) => x.key));

    // PERSONAL SHELVES: READING NOW & READ LATER
    if (isShelfMode) {
      if (pagEl) pagEl.classList.add('hidden');
      const list = shelves[mode] || [];
      const addFormHtml = renderManualAddBar(mode, t, escapeHtml);

      if (mode === 'readingNow') {
        contentEl.innerHTML = `
          ${addFormHtml}
          ${!list.length
            ? `<div class="card glass-panel"><div class="muted">${escapeHtml(t('libReadingNowEmpty'))}</div></div>`
            : `<div class="library-grid">
                ${list.map((bk) => `
                  <div class="lib-book-card lib-shelf-card" data-shelf-key="${escapeHtml(bk.key)}">
                    <div class="lib-book-top">
                      ${renderBookCoverFrame(bk, escapeHtml)}
                      <div class="lib-book-info">
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                          <div class="row-title">${escapeHtml(bk.title)}</div>
                          <span class="badge badge-blue">${Math.round(bk.progress || 0)}%</span>
                        </div>
                        ${bk.author ? `<div class="row-sub" style="margin-top:4px;">${escapeHtml(bk.author)}</div>` : ''}
                        ${bk.year ? `<div class="muted small" style="margin-top:2px;">${escapeHtml(bk.year)}</div>` : ''}
                      </div>
                    </div>
                    <div class="lib-progress-wrap">
                      <div style="display:flex;justify-content:space-between;font-size:11.5px;" class="muted">
                        <span>${escapeHtml(t('libProgressLabel'))}</span>
                        <strong class="lib-progress-val">${Math.round(bk.progress || 0)}%</strong>
                      </div>
                      <input type="range" class="lib-progress-slider" min="0" max="100" value="${Math.round(bk.progress || 0)}" data-reading-progress="${escapeHtml(bk.key)}" />
                      <input type="text" class="search-input lib-note-input" value="${escapeHtml(bk.note || '')}" placeholder="${escapeHtml(t('libNotePh'))}" data-reading-note="${escapeHtml(bk.key)}" />
                    </div>
                    <div class="lib-card-actions">
                      ${bk.url && isSafeHttpUrl(bk.url) ? `<button type="button" class="btn-primary btn-xs" ${bk.url.startsWith('https://library.bsma.edu.ge') ? `data-elib-open-url="${escapeHtml(bk.url)}" data-elib-open-title="${escapeHtml(bk.title)}"` : `data-ext-url="${escapeHtml(bk.url)}"`}>↗ ${escapeHtml(t('openBtn'))}</button>` : ''}
                      <button type="button" class="btn-ghost btn-xs" data-shelf-move-later="${escapeHtml(bk.key)}">${escapeHtml(t('libMoveToLaterBtn'))}</button>
                      <button type="button" class="btn-ghost btn-xs btn-danger-ghost" data-shelf-remove="${escapeHtml(bk.key)}">${escapeHtml(t('libRemoveBook'))}</button>
                    </div>
                  </div>
                `).join('')}
              </div>`}
        `;
      } else {
        contentEl.innerHTML = `
          ${addFormHtml}
          ${!list.length
            ? `<div class="card glass-panel"><div class="muted">${escapeHtml(t('libReadLaterEmpty'))}</div></div>`
            : `<div class="library-grid">
                ${list.map((bk) => `
                  <div class="lib-book-card lib-shelf-card" data-shelf-key="${escapeHtml(bk.key)}">
                    <div class="lib-book-top">
                      ${renderBookCoverFrame(bk, escapeHtml)}
                      <div class="lib-book-info">
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                          <div class="row-title">${escapeHtml(bk.title)}</div>
                          <span class="badge badge-amber">${escapeHtml(t('libTabReadLater'))}</span>
                        </div>
                        ${bk.author ? `<div class="row-sub" style="margin-top:4px;">${escapeHtml(bk.author)}</div>` : ''}
                        ${bk.year ? `<div class="muted small" style="margin-top:2px;">${escapeHtml(bk.year)}</div>` : ''}
                        ${bk.addedAt ? `<div class="muted small" style="margin-top:4px;">${escapeHtml(bk.addedAt)}</div>` : ''}
                      </div>
                    </div>
                    <div class="lib-card-actions">
                      <button type="button" class="btn-primary btn-xs" data-shelf-start-reading="${escapeHtml(bk.key)}">${escapeHtml(t('libStartReadingBtn'))}</button>
                      ${bk.url && isSafeHttpUrl(bk.url) ? `<button type="button" class="btn-ghost btn-xs" ${bk.url.startsWith('https://library.bsma.edu.ge') ? `data-elib-open-url="${escapeHtml(bk.url)}" data-elib-open-title="${escapeHtml(bk.title)}"` : `data-ext-url="${escapeHtml(bk.url)}"`}>↗ ${escapeHtml(t('openBtn'))}</button>` : ''}
                      <button type="button" class="btn-ghost btn-xs btn-danger-ghost" data-shelf-remove="${escapeHtml(bk.key)}">${escapeHtml(t('libRemoveBook'))}</button>
                    </div>
                  </div>
                `).join('')}
              </div>`}
        `;
      }

      contentEl.querySelector('#lib-manual-add-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const title = contentEl.querySelector('#lib-manual-title')?.value?.trim() || '';
        const author = contentEl.querySelector('#lib-manual-author')?.value?.trim() || '';
        if (!title) return;
        upsertShelfBook(mode, { title, author });
        if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('libraryOpen');
        showToast(mode === 'readingNow' ? t('libAddedReadingToast') : t('libAddedLaterToast'));
        renderLibrary();
      });

      contentEl.querySelectorAll('[data-reading-progress]').forEach((slider) => {
        slider.addEventListener('input', () => {
          const val = Number(slider.value);
          const card = slider.closest('.lib-shelf-card');
          const lbl = card?.querySelector('.lib-progress-val');
          const badge = card?.querySelector('.badge');
          if (lbl) lbl.textContent = `${val}%`;
          if (badge) badge.textContent = `${val}%`;
          updateReadingBookMeta(slider.dataset.readingProgress, { progress: val });
          if (val === 100 && typeof bsmaAudio !== 'undefined') bsmaAudio.play('goalReached');
        });
      });

      contentEl.querySelectorAll('[data-reading-note]').forEach((input) => {
        input.addEventListener('change', () => {
          updateReadingBookMeta(input.dataset.readingNote, { note: input.value.trim() });
        });
      });

      contentEl.querySelectorAll('[data-shelf-move-later]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const bk = shelves.readingNow.find((x) => x.key === btn.dataset.shelfMoveLater);
          if (!bk) return;
          upsertShelfBook('readLater', bk);
          showToast(t('libAddedLaterToast'));
          renderLibrary();
        });
      });

      contentEl.querySelectorAll('[data-shelf-start-reading]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const bk = shelves.readLater.find((x) => x.key === btn.dataset.shelfStartReading);
          if (!bk) return;
          upsertShelfBook('readingNow', bk);
          if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('libraryOpen');
          showToast(t('libAddedReadingToast'));
          renderLibrary();
        });
      });

      contentEl.querySelectorAll('[data-shelf-remove]').forEach((btn) => {
        btn.addEventListener('click', () => {
          removeShelfBook(mode, btn.dataset.shelfRemove);
          showToast(t('libBookRemoved'));
          renderLibrary();
        });
      });
      return;
    }

    // BSMA E-LIBRARY (library.bsma.edu.ge/?action=el_baza&lang=ge — full local index across all categories)
    if (mode === 'elib') {
      if (pagEl) pagEl.classList.add('hidden');
      const categories = Array.isArray(auth.categories) ? auth.categories : [];
      const titleQ = document.getElementById('lib-search-title')?.value?.trim() || '';
      const authorQ = document.getElementById('lib-search-author')?.value?.trim() || '';
      const activeCat = state.portalCache.elibCategory || 'ALL';

      if (!state.portalCache.elibIndex) {
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('libIndexingAll'))}</div></div>`;
        try {
          const idxRes = await window.bsma.getAllElibBooks({ forceRefresh: false });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache.elibIndex = idxRes || { items: [], total: 0, categoryCounts: {} };
        } catch (err) {
          if (epoch !== state.sessionEpoch) return;
          if (/expired|sign in/i.test(err.message)) {
            state.portalCache.libAuth = { checked: true, connected: false, pn: '', categories: [] };
            renderLibrary();
            return;
          }
          contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
          return;
        }
      }

      const indexData = state.portalCache.elibIndex || { items: [], total: 0, categoryCounts: {} };
      const allIndexed = Array.isArray(indexData.items) ? indexData.items : [];
      const catCounts = indexData.categoryCounts || {};

      const titleTokens = titleQ.toLowerCase().split(/\s+/).filter(Boolean);
      const authorTokens = authorQ.toLowerCase().split(/\s+/).filter(Boolean);

      const filtered = allIndexed.filter((bk) => {
        if (activeCat !== 'ALL') {
          const catList = Array.isArray(bk.categories) ? bk.categories : [bk.category];
          if (!catList.includes(activeCat)) return false;
        }
        if (titleTokens.length) {
          const hay = `${bk.title || ''} ${bk.category || ''}`.toLowerCase();
          if (!titleTokens.every((tk) => hay.includes(tk))) return false;
        }
        if (authorTokens.length) {
          const hayA = `${bk.author || ''} ${bk.title || ''}`.toLowerCase();
          if (!authorTokens.every((tk) => hayA.includes(tk))) return false;
        }
        return true;
      });

      const catsHtml = `
        <div class="card glass-panel" style="margin-bottom:14px;">
          <div class="card-header wrap-header" style="margin-bottom:8px;">
            <span class="muted small">${escapeHtml(t('libCategoriesLabel'))} (${allIndexed.length})</span>
            <button id="elib-reindex-btn" type="button" class="btn-ghost btn-xs">${escapeHtml(t('refreshBtn'))}</button>
          </div>
          <div class="lib-cat-chips">
            <button type="button" class="btn-ghost btn-xs ${activeCat === 'ALL' ? 'lib-shelf-active-now' : ''}" data-elib-cat="ALL">
              ${escapeHtml(t('libAllCategories'))} (${allIndexed.length})
            </button>
            ${categories.map((c) => {
              const cnt = catCounts[c.type];
              const suffix = Number.isFinite(cnt) ? ` (${cnt})` : '';
              return `<button type="button" class="btn-ghost btn-xs ${activeCat === c.type ? 'lib-shelf-active-now' : ''}" data-elib-cat="${escapeHtml(c.type)}">${escapeHtml(c.label)}${suffix}</button>`;
            }).join('')}
          </div>
        </div>
      `;

      const shown = filtered.slice(0, 120);
      contentEl.innerHTML = `
        ${catsHtml}
        ${!shown.length
          ? `<div class="card glass-panel"><div class="muted">${escapeHtml(t('libElibEmpty'))}</div></div>`
          : `<div class="library-grid">
              ${shown.map((bk, idx) => {
                const key = makeShelfBookKey(bk);
                const isReading = readingSet.has(key);
                const isLater = laterSet.has(key);
                return `
                  <div class="lib-book-card">
                    <div class="lib-book-top">
                      ${renderBookCoverFrame(bk, escapeHtml)}
                      <div class="lib-book-info">
                        <div class="row-title">${escapeHtml(bk.title)}</div>
                        ${bk.author ? `<div class="row-sub" style="margin-top:4px;">${escapeHtml(bk.author)}</div>` : ''}
                        ${bk.category ? `<div class="muted small" style="margin-top:4px;">${escapeHtml(bk.category)}</div>` : ''}
                      </div>
                    </div>
                    <div class="lib-card-actions">
                      ${bk.url && isSafeHttpUrl(bk.url) ? `<button type="button" class="btn-primary btn-xs" data-elib-open-url="${escapeHtml(bk.url)}" data-elib-open-title="${escapeHtml(bk.title)}">↗ ${escapeHtml(t('openBtn'))}</button>` : ''}
                      <button type="button" class="btn-ghost btn-xs ${isReading ? 'lib-shelf-active-now' : ''}" data-elib-idx="${idx}" data-toggle-elib-shelf="readingNow">${escapeHtml(t('libTabReadingNow'))}</button>
                      <button type="button" class="btn-ghost btn-xs ${isLater ? 'lib-shelf-active-later' : ''}" data-elib-idx="${idx}" data-toggle-elib-shelf="readLater">${escapeHtml(t('libTabReadLater'))}</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>`}
      `;

      contentEl.querySelector('#elib-reindex-btn')?.addEventListener('click', async () => {
        delete state.portalCache.elibIndex;
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('libIndexingAll'))}</div></div>`;
        try {
          const idxRes = await window.bsma.getAllElibBooks({ forceRefresh: true });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache.elibIndex = idxRes || { items: [], total: 0, categoryCounts: {} };
          renderLibrary();
        } catch (err) {
          if (epoch !== state.sessionEpoch) return;
          contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
        }
      });

      contentEl.querySelectorAll('[data-elib-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.portalCache.elibCategory = btn.dataset.elibCat;
          renderLibrary();
        });
      });

      contentEl.querySelectorAll('[data-toggle-elib-shelf]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const shelfName = btn.dataset.toggleElibShelf;
          const bk = shown[Number(btn.dataset.elibIdx)];
          if (!bk) return;
          const key = makeShelfBookKey(bk);
          const already = shelfName === 'readingNow' ? readingSet.has(key) : laterSet.has(key);
          if (already) {
            removeShelfBook(shelfName, key);
            showToast(t('libBookRemoved'));
          } else {
            upsertShelfBook(shelfName, bk);
            if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('libraryOpen');
            showToast(shelfName === 'readingNow' ? t('libAddedReadingToast') : t('libAddedLaterToast'));
          }
          renderLibrary();
        });
      });
      return;
    }

    if (!state.portalCache.libMeta) {
      try {
        const meta = await window.bsma.getLibraryMeta();
        if (epoch !== state.sessionEpoch) return;
        state.portalCache.libMeta = meta || {};
        const langSel = document.getElementById('lib-filter-lang');
        const typeSel = document.getElementById('lib-filter-type');
        const langs = Array.isArray(meta?.languages) ? meta.languages : [];
        const types = Array.isArray(meta?.materialTypes || meta?.types) ? (meta.materialTypes || meta.types) : [];
        if (langSel) {
          langSel.innerHTML = `<option value="">${escapeHtml(t('libAllLanguages'))}</option>` +
            langs.map((l) => `<option value="${escapeHtml(l.id)}">${escapeHtml(pickText(l.name || l, l.id))}</option>`).join('');
        }
        if (typeSel) {
          typeSel.innerHTML = `<option value="">${escapeHtml(t('libAllTypes'))}</option>` +
            types.map((tp) => `<option value="${escapeHtml(tp.id)}">${escapeHtml(pickText(tp.name || tp, tp.id))}</option>`).join('');
        }
      } catch {
        state.portalCache.libMeta = {};
      }
    }

    const titleQ = document.getElementById('lib-search-title')?.value?.trim() || '';
    const authorQ = document.getElementById('lib-search-author')?.value?.trim() || '';
    const langVal = document.getElementById('lib-filter-lang')?.value || '';
    const typeVal = document.getElementById('lib-filter-type')?.value || '';
    const cacheKey = `${mode}:${page}:${titleQ}:${authorQ}:${langVal}:${typeVal}`;

    if (state.portalCache.libLoadedKey !== cacheKey) {
      contentEl.innerHTML = `<div class="card glass-panel"><div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div></div>`;
      if (pagEl) pagEl.classList.add('hidden');
      try {
        if (mode === 'borrowed') {
          const res = await window.bsma.getBorrowedBooks({ page, limit: 20 });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache.libData = res;
        } else {
          const res = await window.bsma.getLibraryItems({
            page,
            limit: 18,
            filter: {
              mode,
              title: titleQ,
              author: authorQ,
              language: langVal ? [Number(langVal)] : [],
              type: typeVal ? [Number(typeVal)] : [],
            },
          });
          if (epoch !== state.sessionEpoch) return;
          state.portalCache.libData = res;
        }
        state.portalCache.libLoadedKey = cacheKey;
      } catch (err) {
        if (epoch !== state.sessionEpoch) return;
        if (await handleApiError(err)) return;
        contentEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
        return;
      }
    }

    const ld = state.portalCache.libData || {};
    const items = Array.isArray(ld.data) ? ld.data : (Array.isArray(ld.items) ? ld.items : []);
    const total = Number(ld.total || items.length || 0);
    const limit = mode === 'borrowed' ? 20 : 18;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    if (mode === 'borrowed') {
      contentEl.innerHTML = !items.length
        ? `<div class="card glass-panel"><div class="muted">${escapeHtml(t('libBorrowedEmpty'))}</div></div>`
        : `<div class="library-grid">
            ${items.map((b, idx) => {
              const ex = b.exemplar || b;
              const returnDate = b.returnDate || '';
              const titleText = pickText(ex.title || b.title, 'Book');
              const key = makeShelfBookKey({ id: ex.id || b.id, title: titleText, author: ex.author });
              const isReading = readingSet.has(key);
              const isLater = laterSet.has(key);
              return `
                <div class="lib-book-card">
                  <div class="lib-book-top">
                    ${renderBookCoverFrame({ title: titleText, coverUrl: ex.image || ex.cover || b.image || '' }, escapeHtml)}
                    <div class="lib-book-info">
                      <div class="row-title">${escapeHtml(titleText)}</div>
                      ${ex.author ? `<div class="row-sub" style="margin-top:4px;">${escapeHtml(ex.author)}</div>` : ''}
                      <div class="muted small" style="margin-top:6px;">
                        ${b.outDate ? `<div>${escapeHtml(t('libOutDate'))}: ${escapeHtml(b.outDate)}</div>` : ''}
                        ${returnDate ? `<div><strong>${escapeHtml(t('libDueDate'))}:</strong> ${escapeHtml(returnDate)}</div>` : ''}
                      </div>
                    </div>
                  </div>
                  <div class="lib-card-actions">
                    ${b.status ? `<span class="badge badge-blue">${escapeHtml(pickText(b.status, ''))}</span>` : ''}
                    <button type="button" class="btn-ghost btn-xs ${isReading ? 'lib-shelf-active-now' : ''}" data-book-idx="${idx}" data-toggle-shelf="readingNow">${escapeHtml(t('libTabReadingNow'))}</button>
                    <button type="button" class="btn-ghost btn-xs ${isLater ? 'lib-shelf-active-later' : ''}" data-book-idx="${idx}" data-toggle-shelf="readLater">${escapeHtml(t('libTabReadLater'))}</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>`;
    } else {
      contentEl.innerHTML = !items.length
        ? `<div class="card glass-panel"><div class="muted">${escapeHtml(t('noSubjectsInSem'))}</div></div>`
        : `<div class="library-grid">
            ${items.map((bk, idx) => {
              const saved = mode === 'myCatalog' || Boolean(bk.saved || bk.isSaved);
              const titleText = pickText(bk.title || bk, 'Book');
              const key = makeShelfBookKey({ id: bk.id, title: titleText, author: bk.author });
              const isReading = readingSet.has(key);
              const isLater = laterSet.has(key);
              return `
                <div class="lib-book-card">
                  <div class="lib-book-top">
                    ${renderBookCoverFrame({ title: titleText, year: bk.publishedYear, coverUrl: bk.image || bk.cover || bk.coverUrl || '' }, escapeHtml)}
                    <div class="lib-book-info">
                      <div class="row-title">${escapeHtml(titleText)}</div>
                      ${bk.author ? `<div class="row-sub" style="margin-top:4px;">${escapeHtml(bk.author)}</div>` : ''}
                      ${bk.publishedYear ? `<div class="muted small" style="margin-top:2px;">${escapeHtml(bk.publishedYear)}</div>` : ''}
                    </div>
                  </div>
                  <div class="lib-card-actions">
                    <span class="badge ${bk.status === 1 ? 'badge-green' : 'badge-muted'}">${escapeHtml(pickText(bk.statusName || bk.status, 'Catalog'))}</span>
                    <button type="button" class="btn-ghost btn-xs ${isReading ? 'lib-shelf-active-now' : ''}" data-book-idx="${idx}" data-toggle-shelf="readingNow">${escapeHtml(t('libTabReadingNow'))}</button>
                    <button type="button" class="btn-ghost btn-xs ${isLater ? 'lib-shelf-active-later' : ''}" data-book-idx="${idx}" data-toggle-shelf="readLater">${escapeHtml(t('libTabReadLater'))}</button>
                    <button type="button" class="btn-ghost btn-xs" data-lib-bookmark="${escapeHtml(bk.id)}" data-lib-save="${saved ? '0' : '1'}">
                      ${escapeHtml(saved ? t('libRemoveBook') : t('libSaveBook'))}
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>`;

      contentEl.querySelectorAll('[data-lib-bookmark]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = Number(btn.dataset.libBookmark);
          const save = btn.dataset.libSave === '1';
          btn.disabled = true;
          try {
            await window.bsma.toggleLibraryBookmark({ id, save });
            showToast(save ? t('libBookSaved') : t('libBookRemoved'));
            state.portalCache.libLoadedKey = null;
            renderLibrary();
          } catch (err) {
            btn.disabled = false;
            if (!(await handleApiError(err))) showToast(err.message);
          }
        });
      });
    }

    contentEl.querySelectorAll('[data-toggle-shelf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const shelfName = btn.dataset.toggleShelf;
        const raw = items[Number(btn.dataset.bookIdx)];
        if (!raw) return;
        const ex = raw.exemplar || raw;
        const bookObj = {
          id: ex.id ?? raw.id ?? null,
          title: pickText(ex.title || raw.title || raw, 'Book'),
          author: ex.author || raw.author || '',
          year: ex.publishedYear || raw.publishedYear || '',
        };
        const key = makeShelfBookKey(bookObj);
        const alreadyOnShelf = shelfName === 'readingNow' ? readingSet.has(key) : laterSet.has(key);
        if (alreadyOnShelf) {
          removeShelfBook(shelfName, key);
          showToast(t('libBookRemoved'));
        } else {
          upsertShelfBook(shelfName, bookObj);
          if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('libraryOpen');
          showToast(shelfName === 'readingNow' ? t('libAddedReadingToast') : t('libAddedLaterToast'));
        }
        renderLibrary();
      });
    });

    if (pagEl) {
      if (total > limit) {
        pagEl.innerHTML = `
          <button id="lib-prev-btn" type="button" class="btn-ghost btn-sm" ${page <= 1 ? 'disabled' : ''}>${escapeHtml(t('libPrevPage'))}</button>
          <span class="muted small">${escapeHtml(t('libPageInfo', { page, pages: totalPages, total }))}</span>
          <button id="lib-next-btn" type="button" class="btn-ghost btn-sm" ${page >= totalPages ? 'disabled' : ''}>${escapeHtml(t('libNextPage'))}</button>
        `;
        pagEl.classList.remove('hidden');
        document.getElementById('lib-prev-btn')?.addEventListener('click', () => {
          state.portalCache.libPage = Math.max(1, page - 1);
          renderLibrary();
        });
        document.getElementById('lib-next-btn')?.addEventListener('click', () => {
          state.portalCache.libPage = Math.min(totalPages, page + 1);
          renderLibrary();
        });
      } else {
        pagEl.classList.add('hidden');
      }
    }
  }

  window.bsmaPortalModules = {
    renderOverviewExtras,
    renderSyncHealthChip,
    checkUnreadDeltaNotifications,
    checkUpcomingClassReminders,
    renderSchedule,
    renderInteractiveExams,
    renderLms,
    renderInbox,
    renderServices,
    renderOfficialGpaSection,
    loadSubjectComments,
    renderLibrary,
  };
})();
