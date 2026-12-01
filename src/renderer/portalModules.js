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

  function formatSlotProfessors(prof) {
    if (!prof) return '';
    const arr = Array.isArray(prof) ? prof : [prof];
    return arr
      .map((p) => {
        if (typeof p === 'string') return p;
        if (p?.firstName || p?.lastName) return `${p.firstName || ''} ${p.lastName || ''}`.trim();
        return pickText(p, '');
      })
      .filter(Boolean)
      .join(', ');
  }

  function extractCountVal(obj) {
    if (typeof obj === 'number') return obj;
    if (!obj || typeof obj !== 'object') return 0;
    const raw = obj.count ?? obj.unread ?? obj.data ?? obj.total ?? 0;
    return Number(raw) || 0;
  }

  function extractLmsUnread(lmsNotifObj) {
    if (!lmsNotifObj) return 0;
    if (typeof lmsNotifObj === 'number') return lmsNotifObj;
    if (Array.isArray(lmsNotifObj.data)) {
      return lmsNotifObj.data.reduce((s, x) => s + (Number(x?.notifications || x?.count || 0) || (x?.id ? 1 : 0)), 0);
    }
    return extractCountVal(lmsNotifObj);
  }

  // Global delegated click handler for safe external links (CSP compliant)
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ext-url]');
    if (!btn) return;
    const url = btn.getAttribute('data-ext-url');
    if (isSafeHttpUrl(url)) {
      window.bsma.openExternalUrl(url).catch((err) => ctx().showToast(err.message));
    }
  });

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
            📅 ${escapeHtml(t('mandatoryEventWarn', { n: mandatoryNotSeen.length }))}
          </button>
        `);
      }
      if (pulse.stipendiaInfo?.result === true) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-warn" data-jump-tab="services" data-jump-sub="finances">
            🎓 ${escapeHtml(t('stipendiaAlertWarn'))}
          </button>
        `);
      }
      if (notifCount > 0) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-info" data-jump-tab="inbox" data-jump-sub="notifications">
            🔔 ${escapeHtml(t('unreadNotifChip', { n: notifCount }))}
          </button>
        `);
      }
      if (taskCount > 0) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-info" data-jump-tab="inbox" data-jump-sub="tasks">
            📝 ${escapeHtml(t('unreadTaskChip', { n: taskCount }))}
          </button>
        `);
      }
      if (lmsCount > 0) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-info" data-jump-tab="lms">
            📚 ${escapeHtml(t('unreadLmsChip', { n: lmsCount }))}
          </button>
        `);
      }
      if (elCount > 0) {
        pills.push(`
          <button type="button" class="portal-alert-pill is-info" data-jump-tab="schedule">
            💻 E-Learning: ${elCount}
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
              const prof = formatSlotProfessors(slot?.prof);
              const typeBadge = getSlotTypeLabel(slot?.type);
              return `
                <div class="today-class-row ${isLive ? 'today-class-live' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <strong>${pad2(slot?.data?.h)}:${pad2(slot?.data?.m)}</strong>
                    <span class="badge ${isLive ? 'badge-green' : 'badge-blue'}">${escapeHtml(isLive ? t('happeningNow') : typeBadge)}</span>
                  </div>
                  <div class="row-title" style="margin-top:4px;font-size:13px;">${escapeHtml(subject)}</div>
                  <div class="row-sub" style="margin-top:2px;">${escapeHtml(t('roomLabel'))}: ${escapeHtml(room)}${prof ? ` • ${escapeHtml(prof)}` : ''}</div>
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
                ? `<button type="button" class="zoom-link-chip" data-ext-url="${escapeHtml(url)}">🎥 ${escapeHtml(label)}</button>`
                : `<span class="badge badge-blue">🎥 ${escapeHtml(label)}</span>`;
            }).join('')}
          </div>`
        : '';

      todayCard.innerHTML = `
        <div class="card-header wrap-header" style="margin-bottom:4px;">
          <div>
            <h3 style="margin:0;">${escapeHtml(t('todayClassesTitle'))}</h3>
          </div>
          <button id="overview-open-schedule-btn" type="button" class="btn-ghost btn-sm">${escapeHtml(t('navSchedule'))} →</button>
        </div>
        ${classesHtml}
        ${zoomHtml}
      `;
      todayCard.classList.remove('hidden');
      document.getElementById('overview-open-schedule-btn')?.addEventListener('click', () => switchTab('schedule'));
    }
  }

  function checkUnreadDeltaNotifications(data) {
    const { state, t } = ctx();
    const pulse = data?.portalPulse;
    if (!pulse) return;
    const notif = extractCountVal(pulse.unreadNotifications) + extractCountVal(pulse.unreadUserNotifications);
    const tasks = extractCountVal(pulse.unreadTasks);
    const prev = state.prevUnreadCounts;
    state.prevUnreadCounts = { notif, tasks };
    if (!prev) return;

    const lines = [];
    if (notif > prev.notif) lines.push(t('unreadNotifChip', { n: notif }));
    if (tasks > prev.tasks) lines.push(t('unreadTaskChip', { n: tasks }));
    if (lines.length > 0) {
      window.bsma.notify('BSMA Portal', lines.join(' • '));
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
      grid.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('loadingDetails'))}</div></div>`;
      try {
        const [ttRes, zoomRes] = await Promise.all([
          state.portalCache.scheduleLoadedKey === cacheKey
            ? Promise.resolve(state.portalCache.timetableData)
            : window.bsma.getTimetable({
                studentId,
                eduId: state.portalCache.schedEduId || null,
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
              ? `<button type="button" class="zoom-link-chip" data-ext-url="${escapeHtml(url)}">🎥 ${escapeHtml(label)}${meta ? ` (${escapeHtml(meta)})` : ''}</button>`
              : `<span class="badge badge-blue">🎥 ${escapeHtml(label)}</span>`;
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
    const todayIso = new Date().toISOString().slice(0, 10);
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

      const slotsHtml = slots.length
        ? slots.map((slot) => {
            const typeCls = slot?.type === 'seminar' ? 'type-seminar' : (slot?.type === 'laboratory' || slot?.type === 'lab') ? 'type-lab' : '';
            const subjName = pickText(slot?.item?.book, t('navSchedule'));
            const prof = formatSlotProfessors(slot?.prof);
            const room = pickText(slot?.data?.auditorium?.name, '—');
            const dur = formatDurationHours(slot?.data?.duration);
            const bookUrl = slot?.item?.book?.link;
            return `
              <div class="class-slot-card ${typeCls}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong>${pad2(slot?.data?.h)}:${pad2(slot?.data?.m)}</strong>
                  <span class="badge badge-blue">${escapeHtml(getSlotTypeLabel(slot?.type))}</span>
                </div>
                <div class="row-title" style="font-size:13px;">${escapeHtml(subjName)}</div>
                <div class="row-sub">${escapeHtml(t('roomLabel'))}: ${escapeHtml(room)}${dur ? ` • ${escapeHtml(dur)}` : ''}</div>
                ${prof ? `<div class="muted small">${escapeHtml(prof)}</div>` : ''}
                ${isSafeHttpUrl(bookUrl) ? `<button type="button" class="inline-ext-link" style="text-align:left;font-size:11.5px;margin-top:2px;" data-ext-url="${escapeHtml(bookUrl)}">🔗 ${escapeHtml(t('openZoomBtn'))}</button>` : ''}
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
    if (listEl) listEl.innerHTML = `<div class="muted">${ctx().escapeHtml(ctx().t('loadingDetails'))}</div>`;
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
                <div class="exam-slot-pill">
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
        <div class="card">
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
      coursesGrid.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('loadingDetails'))}</div></div>`;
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
          state.portalCache.lmsLearningYear = res.selectedGroup.learningYear;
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
        const label = pickText(g.name || g, `${g.learningYear || ''} #${g.id}`);
        return `<option value="${escapeHtml(g.id)}" data-year="${escapeHtml(g.learningYear || '')}" ${isSel ? 'selected' : ''}>${escapeHtml(label)}</option>`;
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
      bodyEl.innerHTML = `<div class="muted">${escapeHtml(t('loadingDetails'))}</div>`;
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

    bodyEl.querySelectorAll('[data-file-url]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const url = btn.dataset.fileUrl;
        const suggestedName = btn.dataset.fileName;
        const openAfter = btn.dataset.fileOpen === '1';
        btn.disabled = true;
        try {
          const res = await window.bsma.downloadExternalFile({ url, suggestedName, openAfter });
          if (res?.saved) showToast(`✓ ${suggestedName}`);
        } catch (err) {
          if (!(await handleApiError(err))) showToast(err.message);
        } finally {
          btn.disabled = false;
        }
      });
    });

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
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('loadingDetails'))}</div></div>`;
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
                state.data.portalPulse.unreadNotifications = { count: Math.max(0, cur - 1) };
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
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('loadingDetails'))}</div></div>`;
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

      const items = Array.isArray(state.portalCache.tasksData?.data) ? state.portalCache.tasksData.data : [];
      contentEl.innerHTML = `
        <div class="card glass-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h3 style="margin:0;">${escapeHtml(t('subTasks'))}</h3>
            <button id="tasks-mark-read-btn" type="button" class="btn-ghost btn-sm">${escapeHtml(t('markTasksReadBtn'))}</button>
          </div>
          ${items.length === 0 ? `<div class="muted">${escapeHtml(t('noTasks'))}</div>` : items.map((tk) => `
            <div class="lms-assignment-row">
              <div style="display:flex;justify-content:space-between;gap:8px;">
                <strong>${escapeHtml(pickText(tk.title || tk.listName || tk, 'Task'))}</strong>
                <span class="muted small">${escapeHtml(tk.created_at || '')}</span>
              </div>
              <div class="muted small" style="margin-top:6px;">${safeRichTextHtml(tk.text || tk.description || '')}</div>
            </div>
          `).join('')}
        </div>
      `;
      document.getElementById('tasks-mark-read-btn')?.addEventListener('click', async () => {
        try {
          await window.bsma.markTasksRead();
          if (state.data?.portalPulse) state.data.portalPulse.unreadTasks = { count: 0 };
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
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('loadingDetails'))}</div></div>`;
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
          ${nativeList.length === 0 ? `<div class="muted small">${escapeHtml(t('noCalendarEvents'))}</div>` : nativeList.map((ev) => `
            <div class="lms-assignment-row">
              <div style="display:flex;justify-content:space-between;gap:8px;">
                <strong>${escapeHtml(pickText(ev.title || ev.name || ev, 'Event'))}</strong>
                <span class="muted small">${escapeHtml(ev.startDate || ev.date || ev.created_at || '')}</span>
              </div>
              ${ev.description || ev.text ? `<div class="muted small" style="margin-top:6px;">${safeRichTextHtml(ev.description || ev.text)}</div>` : ''}
            </div>
          `).join('')}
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
      if (!state.portalCache.finData) {
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('loadingDetails'))}</div></div>`;
        try {
          const res = await window.bsma.getFinancesAndFellowship({ learningSeasonId: seasonId, page: 1, limit: 25 });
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
      const cur = CURRENCY_MAP[acc.currency] || acc.currencySymbol || '₾';
      const verified = fd.verifyStatus?.verified || fd.verifyStatus?.result === 'yes' || fd.verifyStatus?.status === 1;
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
            <div style="display:flex;align-items:center;gap:10px;">
              <h3 style="margin:0;">${escapeHtml(t('subFinances'))}</h3>
              <span class="badge ${verified ? 'badge-green' : 'badge-amber'}">${escapeHtml(verified ? t('finVerified') : t('finNotVerified'))}</span>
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
              <div class="kpi-value" style="color:var(--green);">${escapeHtml(acc.balance ?? 0)} ${escapeHtml(cur)}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">${escapeHtml(t('finDebt'))}</div>
              <div class="kpi-value" style="color:${Number(acc.debt || 0) > 0 ? 'var(--red)' : 'var(--text)'};">${escapeHtml(acc.debt ?? 0)} ${escapeHtml(cur)}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">${escapeHtml(t('finUntapped'))}</div>
              <div class="kpi-value">${escapeHtml(acc.untapped ?? 0)} ${escapeHtml(cur)}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">${escapeHtml(t('finStartBalance'))}</div>
              <div class="kpi-value">${escapeHtml(fd.meta?.startBalance ?? 0)} ${escapeHtml(cur)}</div>
            </div>
          </div>
        </div>

        <div class="card glass-panel" style="margin-bottom:14px;">
          <h3>${escapeHtml(t('fellowshipTitle'))}</h3>
          ${fd.stipendiaInfo?.result === true ? `<div class="info-banner" style="margin-bottom:10px;">🎓 ${escapeHtml(t('stipendiaAlertWarn'))}</div>` : ''}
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

        <div class="card glass-panel">
          <h3>${escapeHtml(t('finPaymentsHistory'))}</h3>
          ${Array.isArray(fd.events) && fd.events.length ? `
            <table class="portal-data-table">
              <thead><tr><th>ID</th><th>Action</th><th>Amount</th><th>Date</th></tr></thead>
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
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('loadingDetails'))}</div></div>`;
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
              <thead><tr><th>ID</th><th>Type</th><th>Start Date</th><th>Description</th></tr></thead>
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
        contentEl.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('loadingDetails'))}</div></div>`;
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
          target.innerHTML = `<div class="muted small">${escapeHtml(t('loadingDetails'))}</div>`;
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

    const eduId = state.data?.card?.edu?.id || state.data?.student?.educationInfo?.id;
    if (!eduId) {
      container.innerHTML = `<div class="muted small">${escapeHtml(t('officialGpaEmpty'))}</div>`;
      return;
    }

    if (!state.portalCache.officialGpa) {
      container.innerHTML = `<div class="muted small">${escapeHtml(t('loadingDetails'))}</div>`;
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
    const colors = Array.isArray(ds?.colors) ? ds.colors : [];

    const barsHtml = labels.length && values.length
      ? `<div class="gpa-bar-chart">
          ${labels.map((lbl, idx) => {
            const val = Number(values[idx] || 0);
            const hPct = Math.max(8, Math.min(100, Math.round((val / 4.0) * 100)));
            const col = colors[idx] || '#38bdf8';
            return `
              <div class="gpa-bar-col">
                <strong style="font-size:12px;">${val.toFixed(2)}</strong>
                <div class="gpa-bar-fill" style="height:${hPct}%;background:${escapeHtml(col)};"></div>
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

    target.innerHTML = `<div class="muted small">${escapeHtml(t('loadingDetails'))}</div>`;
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
  // H. BSMA LIBRARY (#tab-library)
  // ============================================================================
  let libBound = false;
  function bindLibraryControls() {
    if (libBound) return;
    libBound = true;
    document.getElementById('lib-search-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const { state } = ctx();
      state.portalCache.libPage = 1;
      state.portalCache.libLoadedKey = null;
      renderLibrary();
    });
  }

  async function renderLibrary() {
    bindLibraryControls();
    const { state, t, escapeHtml, showToast, handleApiError } = ctx();
    const epoch = state.sessionEpoch;
    const subtabsEl = document.getElementById('library-subtabs');
    const searchForm = document.getElementById('lib-search-form');
    const contentEl = document.getElementById('library-content');
    const pagEl = document.getElementById('library-pagination');
    if (!subtabsEl || !contentEl) return;

    const mode = state.portalCache.libMode || 'catalog';
    const page = Number(state.portalCache.libPage || 1);

    subtabsEl.innerHTML = [
      { id: 'catalog', label: t('libTabCatalog') },
      { id: 'myCatalog', label: t('libTabSaved') },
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

    if (searchForm) {
      searchForm.classList.toggle('hidden', mode === 'borrowed');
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
      contentEl.innerHTML = `<div class="card glass-panel"><div class="muted">${escapeHtml(t('loadingDetails'))}</div></div>`;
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
            ${items.map((b) => {
              const ex = b.exemplar || b;
              const returnDate = b.returnDate || '';
              return `
                <div class="lib-book-card">
                  <div>
                    <div class="row-title">${escapeHtml(pickText(ex.title || b.title, 'Book'))}</div>
                    ${ex.author ? `<div class="row-sub" style="margin-top:4px;">${escapeHtml(ex.author)}</div>` : ''}
                  </div>
                  <div class="muted small">
                    ${b.outDate ? `<div>${escapeHtml(t('libOutDate'))}: ${escapeHtml(b.outDate)}</div>` : ''}
                    ${returnDate ? `<div><strong>${escapeHtml(t('libDueDate'))}:</strong> ${escapeHtml(returnDate)}</div>` : ''}
                  </div>
                  ${b.status ? `<span class="badge badge-blue">${escapeHtml(pickText(b.status, ''))}</span>` : ''}
                </div>
              `;
            }).join('')}
          </div>`;
    } else {
      contentEl.innerHTML = !items.length
        ? `<div class="card glass-panel"><div class="muted">${escapeHtml(t('noSubjectsInSem'))}</div></div>`
        : `<div class="library-grid">
            ${items.map((bk) => {
              const saved = mode === 'myCatalog' || Boolean(bk.saved || bk.isSaved);
              return `
                <div class="lib-book-card">
                  <div>
                    <div class="row-title">${escapeHtml(pickText(bk.title || bk, 'Book'))}</div>
                    ${bk.author ? `<div class="row-sub" style="margin-top:4px;">${escapeHtml(bk.author)}</div>` : ''}
                    ${bk.publishedYear ? `<div class="muted small" style="margin-top:2px;">${escapeHtml(bk.publishedYear)}</div>` : ''}
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <span class="badge ${bk.status === 1 ? 'badge-green' : 'badge-muted'}">${escapeHtml(pickText(bk.statusName || bk.status, 'Catalog'))}</span>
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
    checkUnreadDeltaNotifications,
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
