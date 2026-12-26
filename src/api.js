const BASE_URL = 'https://study.bsma.edu.ge/student';
const REQUEST_TIMEOUT_MS = 15000;
const PROGRAM_CACHE_TTL_MS = 60 * 60 * 1000;
const programCache = new Map();

function clearCaches() {
  programCache.clear();
}

async function request(path, { method = 'GET', token = null, body = null } = {}) {
  const headers = {
    Accept: 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (fetchErr) {
    const isTimeout = fetchErr?.name === 'TimeoutError' || fetchErr?.name === 'AbortError';
    const err = new Error(
      isTimeout
        ? 'Connection to study.bsma.edu.ge timed out. Please try again.'
        : 'Cannot connect to study.bsma.edu.ge. Please check your internet connection.'
    );
    err.code = 'NETWORK_ERROR';
    throw err;
  }

  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    if (!res.ok) {
      const err = new Error(`BSMA server returned HTTP ${res.status} on ${path}`);
      err.status = res.status;
      err.isNotFound = res.status === 404;
      throw err;
    }
    throw new Error(`Unexpected response (${res.status}) from ${path}`);
  }

  if (path !== '/login' && (res.status === 401 || data?.error === 'token_expired')) {
    const err = new Error('Session expired. Please sign in again.');
    err.code = 'TOKEN_EXPIRED';
    err.status = res.status;
    throw err;
  }

  if (!res.ok) {
    const fallback = path === '/login' ? 'Invalid student ID or password.' : `HTTP ${res.status} on ${path}`;
    const err = new Error(data?.message || fallback);
    err.status = res.status;
    err.isNotFound = res.status === 404;
    throw err;
  }

  return data;
}

const KA_WEEKDAYS = ['კვირა', 'ორშაბათი', 'სამშაბათი', 'ოთხშაბათი', 'ხუთშაბათი', 'პარასკევი', 'შაბათი'];
const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/**
 * Builds the 7-day Monday..Sunday date array expected by BSMA timetable & calendar endpoints.
 */
function buildWeekDaysPayload(anchorDate = new Date()) {
  const d = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate());
  const jsDay = d.getDay(); // 0=Sun..6=Sat
  const diffToMon = (jsDay + 6) % 7;
  d.setDate(d.getDate() - diffToMon);

  const days = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
    const wd = cur.getDay();
    const yyyy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    days.push({
      d: wd,
      day: KA_WEEKDAYS[wd],
      number: String(cur.getDate()),
      date: `${yyyy}-${mm}-${dd}`,
      month: EN_MONTHS[cur.getMonth()],
    });
  }
  return days;
}

function getOffsetWeekDate(weekOffset = 0) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(weekOffset || 0) * 7);
}

function parseContentDispositionFileName(header) {
  if (!header) return null;
  const starMatch = header.match(/filename\*=UTF-8''([^;\s]+)/i);
  if (starMatch) {
    try {
      return decodeURIComponent(starMatch[1]).replace(/["']/g, '');
    } catch {
      // fall through
    }
  }
  const plainMatch = header.match(/filename="?([^";\n]+)"?/i);
  return plainMatch ? plainMatch[1].trim() : null;
}

async function requestBinary(path, { method = 'GET', token = null, timeoutMs = 30000 } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (fetchErr) {
    const isTimeout = fetchErr?.name === 'TimeoutError' || fetchErr?.name === 'AbortError';
    const err = new Error(
      isTimeout
        ? 'Connection to study.bsma.edu.ge timed out. Please try again.'
        : 'Cannot connect to study.bsma.edu.ge. Please check your internet connection.'
    );
    err.code = 'NETWORK_ERROR';
    throw err;
  }

  if (res.status === 401) {
    const err = new Error('Session expired. Please sign in again.');
    err.code = 'TOKEN_EXPIRED';
    throw err;
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${path}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const fileName = parseContentDispositionFileName(res.headers.get('content-disposition'));
  return { buffer, contentType, fileName };
}

async function login(username, password, smsCode = null) {
  const payload = { username: String(username).trim(), password: String(password) };
  if (smsCode) {
    payload.smsCode = String(smsCode).trim();
  }
  return request('/login', { method: 'POST', body: payload });
}

async function getStudentData(token) {
  return request('/registration/getStudentData', { token });
}

async function getCard(token) {
  return request('/card', { token });
}

async function getCardDetails(token, resultId) {
  return request('/getCardDetails', {
    method: 'POST',
    token,
    body: { resultId },
  });
}

async function getExamSubjects(token, examType = null) {
  const body = examType !== null && examType !== undefined ? { examType: Number(examType) } : {};
  return request('/exams/subjects', {
    method: 'POST',
    token,
    body,
  });
}

async function getExamSlots(token, listId, examType = null) {
  const body = examType !== null && examType !== undefined
    ? { listId, examType: Number(examType) }
    : { listId };
  return request('/exams/slots', {
    method: 'POST',
    token,
    body,
  });
}

async function pickExamSlot(token, listId, scheduleId, examType = 3) {
  return request('/exams/pick', {
    method: 'POST',
    token,
    body: { listId, scheduleId, examType: Number(examType) },
  });
}

async function cancelExamSlot(token, listId, examType = 3) {
  return request('/exams/cancel', {
    method: 'POST',
    token,
    body: { listId, examType: Number(examType) },
  });
}

async function getEducations(token, studentId) {
  return request('/registration/getEducations', {
    method: 'POST',
    token,
    body: { id: studentId },
  });
}

async function getStudentTables(token, { studentId, eduId, groupId, dates }) {
  return request('/registration/getStudentTables', {
    method: 'POST',
    token,
    body: {
      studentId,
      eduId,
      groupId,
      dates: dates || buildWeekDaysPayload(),
    },
  });
}

async function getTimetableWeek(token, { studentId, eduId = null, groupId = null, weekOffset = 0 } = {}) {
  let educations = [];
  let registrationGroups = [];
  let resolvedEduId = eduId;
  let resolvedGroupId = groupId;

  if (!resolvedEduId || !resolvedGroupId) {
    const eduRes = await getEducations(token, studentId).catch(() => null);
    if (eduRes?.result === 'yes') {
      educations = Array.isArray(eduRes.data) ? eduRes.data : [];
      registrationGroups = Array.isArray(eduRes.groups) ? eduRes.groups : [];
      if (!resolvedEduId && educations.length > 0) {
        resolvedEduId = educations[educations.length - 1].id;
      }
      if (!resolvedGroupId && registrationGroups.length > 0) {
        resolvedGroupId = registrationGroups[registrationGroups.length - 1].id;
      }
    }
  }

  const dates = buildWeekDaysPayload(getOffsetWeekDate(weekOffset));
  let tableRes = null;
  if (studentId && resolvedEduId && resolvedGroupId) {
    tableRes = await getStudentTables(token, {
      studentId,
      eduId: resolvedEduId,
      groupId: resolvedGroupId,
      dates,
    }).catch(() => null);
  }

  return {
    dates,
    weekOffset: Number(weekOffset || 0),
    eduId: resolvedEduId,
    groupId: resolvedGroupId,
    educations,
    registrationGroups,
    serverTime: tableRes?.time || null,
    items: Array.isArray(tableRes?.data) ? tableRes.data : [],
  };
}

// Zoom Links & E-Learning
async function getZoomLinks(token) {
  return request('/el-learning/getZoomLinks', { method: 'POST', token, body: {} });
}

async function getElLearningEvents(token, page = 1, limit = 20) {
  return request(`/el-learning/getStudentEventList/?page=${page}&limit=${limit}`, {
    method: 'POST',
    token,
    body: {},
  });
}

async function markElLearningRead(token) {
  return request('/el-learning/readAllEvent/', { method: 'POST', token, body: {} });
}

async function getUnreadElLearningCount(token) {
  return request('/el-learning/getUnreadElLearningCount', { token });
}

// LMS Hub
async function getRegistrationGroups(token) {
  return request('/registration/group/getGroupForRegistration', { method: 'POST', token, body: {} });
}

async function getLmsCourses(token, { learning_year, registrationGroupId }) {
  return request('/lms/learningCourses/list', {
    method: 'POST',
    token,
    body: { learning_year, registrationGroupId },
  });
}

async function getLmsNotifications(token, body = {}) {
  return request('/lms/learningCourses/getLmsStudentNotifications', {
    method: 'POST',
    token,
    body,
  });
}

async function getLmsAnnouncements(token, { courseId, groupId }) {
  return request('/lms/learningCourses/group/announcementList', {
    method: 'POST',
    token,
    body: { group_id: groupId, id: courseId },
  });
}

async function addLmsAnnouncementComment(token, { announcementId, comment }) {
  return request('/lms/learningCourses/group/addAnnouncementComment', {
    method: 'POST',
    token,
    body: { announcement_id: announcementId, comment },
  });
}

async function getLmsAssignments(token, { courseId, groupId }) {
  return request('/lms/learningCourses/group/getAssignmentList', {
    method: 'POST',
    token,
    body: { group_id: groupId, user_type: 'student', id: courseId },
  });
}

async function getLmsMaterials(token, { courseId, groupId }) {
  return request('/lms/learningCourses/group/getMaterialList', {
    method: 'POST',
    token,
    body: { group_id: groupId, id: courseId },
  });
}

async function markLmsAssignmentsSeen(token, body = {}) {
  return request('/lms/learningCourses/group/setAssignmentsSeenForStudent', {
    method: 'POST',
    token,
    body,
  });
}

// Finances & Fellowship / Stipend
async function getStudentFinances(token) {
  return request('/finances/getStudentFinances', { method: 'POST', token, body: {} });
}

async function getFinanceLearningYears(token) {
  return request('/finances/getLearningYearNew', { method: 'POST', token, body: {} });
}

async function getFinanceMeta(token, learningSeasonId) {
  return request('/finances/getMetaNew', {
    method: 'POST',
    token,
    body: { learningSeasonId },
  });
}

async function getFinanceEvents(token, page = 1, limit = 25) {
  try {
    const res = await request(`/finances/getEventsNew/?page=${page}&limit=${limit}`, {
      method: 'POST',
      token,
      body: {},
    });
    if (res && (Array.isArray(res.data) && res.data.length > 0 || Number(res.total || 0) > 0)) {
      return res;
    }
    const legacy = await request(`/finances/getStudentEvents/?page=${page}&limit=${limit}`, {
      method: 'POST',
      token,
      body: {},
    }).catch(() => null);
    return legacy && Array.isArray(legacy.data) && legacy.data.length > 0 ? legacy : res;
  } catch {
    return request(`/finances/getStudentEvents/?page=${page}&limit=${limit}`, {
      method: 'POST',
      token,
      body: {},
    });
  }
}

async function getFinanceVerifyStatus(token) {
  return request('/finances/getVerifyStatus', { token });
}

async function checkStipendiaInfo(token) {
  return request('/quickAlert/checkStipendiaInfo', { method: 'POST', token, body: {} });
}

async function getFellowshipMenu(token) {
  return request('/fellowship/showFellowshipMenu', { method: 'POST', token, body: {} });
}

async function getFellowshipDates(token, page = 1, limit = 20) {
  return request(`/fellowship/availableDates/?page=${page}&limit=${limit}`, {
    method: 'POST',
    token,
    body: {},
  });
}

async function getFellowshipStudentDates(token, page = 1, limit = 20) {
  return request(`/fellowship/getStudentDates/?page=${page}&limit=${limit}`, {
    method: 'POST',
    token,
    body: {},
  });
}

async function reserveFellowshipDate(token, payload) {
  return request('/fellowship/reserveDate', { method: 'POST', token, body: payload });
}

async function cancelFellowshipDate(token, payload) {
  return request('/fellowship/cancelDate', { method: 'POST', token, body: payload });
}

// Official Calendar & Mandatory Events
async function getCalendarItems(token, { weekOffset = 0, filter = {} } = {}) {
  const dates = buildWeekDaysPayload(getOffsetWeekDate(weekOffset));
  const items = await request('/hr/calendar/getItems', {
    method: 'POST',
    token,
    body: { dates, filter },
  });
  return { dates, items };
}

async function getCalendarNativeList(token, page = 1, limit = 20, filter = {}) {
  return request(`/hr/calendar/getNativeList/?page=${page}&limit=${limit}`, {
    method: 'POST',
    token,
    body: filter,
  });
}

async function getMandatoryCalendarEvents(token) {
  return request('/hr/calendar/getMandatoryEvents', { token });
}

async function markCalendarEventSeen(token, id) {
  return request('/hr/calendar/seen', { method: 'POST', token, body: { id } });
}

// Notifications, Tasks & Blocking Polls
async function getUnreadNotificationCount(token) {
  return request('/notification/getUnreadNotificationCount', { token });
}

async function getUnreadUserNotificationCount(token) {
  return request('/userNotification/getUnreadUserNotificationCount', { token });
}

async function getUnreadTaskCount(token) {
  return request('/task/getUnreadTaskCount', { token });
}

async function getNotifications(token, { page = 1, limit = 20, text = '', date = '' } = {}) {
  return request(`/notification/get/?page=${page}&limit=${limit}`, {
    method: 'POST',
    token,
    body: { text, date },
  });
}

async function markNotificationRead(token, notificationObj) {
  return request('/notification/read', {
    method: 'POST',
    token,
    body: notificationObj,
  });
}

async function getMiniTasks(token, { page = 1, limit = 20, filter = {} } = {}) {
  return request(`/tasks/?page=${page}&limit=${limit}`, {
    method: 'POST',
    token,
    body: filter,
  });
}

async function markTasksRead(token) {
  return request('/task/markAsReadTasks', { token });
}

async function getPollForAlert(token, authAction = false) {
  return request('/poll/getPollForAlert', {
    method: 'POST',
    token,
    body: { authAction },
  });
}

// E-Documents, Chancellery Appeals & Rector Commands
async function getElDocumentsList(token) {
  return request('/el-documents/list', { method: 'POST', token, body: {} });
}

async function downloadElDocumentBinary(token, docId, fileIndex = 0) {
  return requestBinary(
    `/el-documents/${encodeURIComponent(docId)}/${encodeURIComponent(fileIndex)}`,
    { token }
  );
}

async function getCommands(token, page = 1, limit = 20, filter = {}) {
  return request(`/commands/?page=${page}&limit=${limit}`, {
    method: 'POST',
    token,
    body: filter,
  });
}

async function getChancelleryJournals(token, page = 1, limit = 20) {
  return request(`/chancellery/getStudentSentJournals/?page=${page}&limit=${limit}`, {
    method: 'POST',
    token,
    body: {},
  });
}

async function getReappealSubjects(token) {
  return request('/chancellery/getStudentActiveEstListsForReappeal', {
    method: 'POST',
    token,
    body: {},
  });
}

async function getAppelationData(token, payload = {}) {
  return request('/chancellery/getAppelationData', {
    method: 'POST',
    token,
    body: payload,
  });
}

async function getAppealComments(token, id) {
  return request('/chancellery/appeal/comments', {
    method: 'POST',
    token,
    body: { id },
  });
}

// Official Portal GPA History & Lecturer Card Comments
async function getGpaBySemester(token, eduId) {
  return request('/stat/gpaBySemester', { method: 'POST', token, body: { eduId } });
}

async function getGpaBySeason(token, eduId) {
  return request('/stat/gpaBySeason', { method: 'POST', token, body: { eduId } });
}

async function getCardStudentComments(token, resultId) {
  return request('/card/studentComments', { method: 'POST', token, body: { resultId } });
}

// BSMA Library
async function getLibraryMeta(token) {
  return request('/bib/getMeta', { token });
}

async function getLibraryItems(token, { filter = {}, page = 1, limit = 20 } = {}) {
  const fullFilter = {
    author: '',
    id: '',
    inventorNumber: '',
    mode: 'catalog',
    status: '',
    subTitle: '',
    title: '',
    type: [],
    udc: '',
    userId: '',
    userLevel: '',
    language: [],
    subjectRubric: [],
    ...filter,
  };
  return request(`/bib/getItems/?page=${page}&limit=${limit}`, {
    method: 'POST',
    token,
    body: fullFilter,
  });
}

async function getBorrowedBooks(token, page = 1, limit = 20) {
  return request(`/bib/getOutedStudentExemplarBooks/?page=${page}&limit=${limit}`, {
    method: 'POST',
    token,
    body: {},
  });
}

async function saveMyLibraryBook(token, id) {
  return request('/bib/saveMyBook', { method: 'POST', token, body: { id } });
}

async function removeMyLibraryBook(token, id) {
  return request('/bib/removeMyBook', { method: 'POST', token, body: { id } });
}

async function getLibraryBookingInfo(token, payload = {}) {
  return request('/bib/getBookingInfo', { method: 'POST', token, body: payload });
}

// Dashboard Overview & Registration Account Summary (Live Verified Endpoints)
async function getDashboardInfo(token, eduId) {
  return request(`/dashboardInfo/?id=${encodeURIComponent(eduId)}`, { token });
}

async function getRegistrationStudentInfo(token) {
  return request('/registration/getStudentInfo', { method: 'POST', token, body: {} });
}

async function getRegistrationHistory(token) {
  return request('/registration/getStudentHistory', { token });
}

async function getChancelleryUserInfoExtra(token) {
  return request('/chancellery/getUserInfoExtra', { token });
}

async function getProgram(token, programId, includeMinorProgram = true) {
  return request('/program/get', {
    method: 'POST',
    token,
    body: { id: programId, includeMinorProgram },
  });
}

async function getProgramCached(token, studentId, programId, includeMinorProgram = true) {
  const cacheKey = `${studentId || 'anon'}:${programId}:${includeMinorProgram ? 1 : 0}`;
  const hit = programCache.get(cacheKey);
  if (hit && Date.now() - hit.at < PROGRAM_CACHE_TTL_MS && hit.data) {
    return { data: hit.data, cached: true };
  }
  const data = await getProgram(token, programId, includeMinorProgram);
  if (data) {
    programCache.set(cacheKey, { data, at: Date.now() });
  }
  return { data, cached: false };
}

async function runTracked(health, key, fn, fallback = null) {
  const started = Date.now();
  try {
    const value = await fn();
    health[key] = { ok: true, status: 200, ms: Date.now() - started };
    return value;
  } catch (err) {
    const status = err?.status || null;
    const isNotFound = Boolean(err?.isNotFound || status === 404);
    health[key] = {
      ok: false,
      unavailable: isNotFound,
      status,
      ms: Date.now() - started,
      error: err?.message || 'Unknown error',
    };
    return fallback;
  }
}

async function getAllDashboardData(token) {
  const syncStarted = Date.now();
  const health = {};

  const [studentRes, cardRes, examsRes] = await Promise.all([
    (async () => {
      const s = Date.now();
      const r = await getStudentData(token);
      health.student = { ok: true, status: 200, ms: Date.now() - s };
      return r;
    })(),
    (async () => {
      const s = Date.now();
      const r = await getCard(token);
      health.card = { ok: true, status: 200, ms: Date.now() - s };
      return r;
    })(),
    runTracked(health, 'exams', () => getExamSubjects(token), { result: 'no', subjects: [], selectionOpen: false }),
  ]);

  const studentId = studentRes?.data?.student?.id || cardRes?.card?.student?.id || cardRes?.card?.view?.id || null;
  let eduId =
    studentRes?.data?.educationInfo?.id ||
    cardRes?.card?.view?.eduId ||
    cardRes?.card?.edu?.id ||
    null;

  const programId =
    studentRes?.data?.program?.id ||
    studentRes?.data?.educationInfo?.programId ||
    cardRes?.card?.view?.programId ||
    cardRes?.card?.edu?.programId;

  const programStarted = Date.now();
  let programRes = null;
  if (programId) {
    try {
      const cachedRes = await getProgramCached(token, studentId, programId);
      programRes = cachedRes.data;
      health.program = { ok: true, status: 200, ms: Date.now() - programStarted, cached: cachedRes.cached };
    } catch (err) {
      health.program = {
        ok: false,
        unavailable: Boolean(err?.isNotFound),
        status: err?.status || null,
        ms: Date.now() - programStarted,
        error: err?.message || 'Program fetch failed',
      };
    }
  }

  const books = cardRes?.card?.books || [];
  const semesters = cardRes?.card?.semesters || [];
  const numericSemesters = semesters.filter((s) => typeof s === 'number');
  const latestSemester = numericSemesters.length > 0 ? Math.max(...numericSemesters) : null;

  // Fetch component details for current semester books (or all if no numeric semester)
  const targetBooks = latestSemester !== null
    ? books.filter((b) => b.semester === latestSemester)
    : books;

  const detailsStarted = Date.now();
  let detailsFailed = 0;
  const detailsEntries = await Promise.all(
    targetBooks.map(async (book) => {
      try {
        const res = await getCardDetails(token, book.id);
        return [book.id, res?.data || []];
      } catch {
        detailsFailed++;
        return [book.id, []];
      }
    })
  );
  health.cardDetails = {
    ok: detailsFailed === 0,
    status: detailsFailed === 0 ? 200 : 'partial',
    ms: Date.now() - detailsStarted,
    count: targetBooks.length,
    failed: detailsFailed,
  };

  const detailsByBookId = Object.fromEntries(detailsEntries);

  // Build name -> programBookId map as fallback for books whose details weren't fetched
  const progBookIdByName = new Map();
  if (programRes?.modules) {
    for (const mod of programRes.modules) {
      for (const grp of mod.groups || []) {
        for (const pb of grp.books || []) {
          const name = (pb?.book?.name || '').trim().toLowerCase();
          if (name && pb.bookId) progBookIdByName.set(name, pb.bookId);
        }
      }
    }
  }

  for (const book of books) {
    const det = detailsByBookId[book.id] || [];
    const compWithId = det.find((c) => c?.data?.bookId);
    if (compWithId?.data?.bookId) {
      book.catalogBookId = compWithId.data.bookId;
    } else {
      const key = (book.name || '').trim().toLowerCase();
      if (progBookIdByName.has(key)) {
        book.catalogBookId = progBookIdByName.get(key);
      }
    }
  }

  // Fetch exam slots if selection is open
  const examSubjects = examsRes?.subjects || [];
  const slotsByListId = {};
  if (examsRes?.selectionOpen && examSubjects.length > 0) {
    await Promise.all(
      examSubjects.map(async (subj) => {
        try {
          const sRes = await getExamSlots(token, subj.listId, 3);
          slotsByListId[subj.listId] = sRes?.data || [];
        } catch {
          slotsByListId[subj.listId] = [];
        }
      })
    );
  }

  // Lightweight portalPulse summary (skip dead 404 userNotification endpoint)
  const [
    unreadNotifications,
    unreadTasks,
    unreadElLearning,
    lmsNotifications,
    pollAlert,
    mandatoryEvents,
    stipendiaInfo,
    zoomLinks,
    timetable,
    registrationInfo,
    dashboardInfo,
  ] = await Promise.all([
    runTracked(health, 'unreadNotifications', () => getUnreadNotificationCount(token), null),
    runTracked(health, 'unreadTasks', () => getUnreadTaskCount(token), null),
    runTracked(health, 'unreadElLearning', () => getUnreadElLearningCount(token), null),
    runTracked(health, 'lmsNotifications', () => getLmsNotifications(token, {}), null),
    runTracked(health, 'pollAlert', () => getPollForAlert(token, false), null),
    runTracked(health, 'mandatoryEvents', () => getMandatoryCalendarEvents(token), null),
    runTracked(health, 'stipendiaInfo', () => checkStipendiaInfo(token), null),
    runTracked(health, 'zoomLinks', () => getZoomLinks(token), null),
    studentId
      ? runTracked(health, 'timetable', () => getTimetableWeek(token, { studentId, eduId, weekOffset: 0 }), null)
      : Promise.resolve(null),
    runTracked(health, 'registrationInfo', () => getRegistrationStudentInfo(token), null),
    eduId
      ? runTracked(health, 'dashboardInfo', () => getDashboardInfo(token, eduId), null)
      : Promise.resolve(null),
  ]);

  if (!eduId && timetable?.eduId) {
    eduId = timetable.eduId;
  }

  // Merge fresher signed profile photo URL from dashboardInfo if missing on student
  const studentPayload = studentRes?.data ? { ...studentRes.data } : null;
  if (studentPayload?.student && dashboardInfo?.student?.photo_code && !studentPayload.student.photo_code) {
    studentPayload.student = { ...studentPayload.student, photo_code: dashboardInfo.student.photo_code };
  }

  const syncDurationMs = Date.now() - syncStarted;

  return {
    fetchedAt: new Date().toISOString(),
    syncDurationMs,
    eduId,
    student: studentPayload,
    card: cardRes?.card || null,
    program: programRes,
    dashboardInfo: dashboardInfo?.result === 'yes' ? {
      student: {
        photo_code: dashboardInfo.student?.photo_code || null,
        financeVerified: dashboardInfo.student?.financeVerified ?? null,
        commandVerified: dashboardInfo.student?.commandVerified ?? null,
        verified: dashboardInfo.student?.verified ?? null,
        defaultCurrency: dashboardInfo.student?.defaultCurrency ?? 1,
        ban: dashboardInfo.student?.ban || 'no',
        banReason: dashboardInfo.student?.banReason || null,
      },
      view: dashboardInfo.view || null,
      programView: Array.isArray(dashboardInfo.programView) ? dashboardInfo.programView[0] || null : null,
    } : null,
    registrationInfo: registrationInfo ? {
      balance: registrationInfo.balance ?? null,
      calcCredits: registrationInfo.calcCredits || null,
    } : null,
    latestSemester,
    detailsByBookId,
    exams: {
      examType: 3,
      selectionOpen: Boolean(examsRes?.selectionOpen),
      subjects: examSubjects,
      slotsByListId,
    },
    portalPulse: {
      unreadNotifications,
      unreadUserNotifications: null,
      unreadTasks,
      unreadElLearning,
      lmsNotifications,
      pollAlert,
      mandatoryEvents,
      stipendiaInfo,
      zoomLinks: Array.isArray(zoomLinks?.data) ? zoomLinks.data : [],
      timetable,
    },
    syncHealth: health,
  };
}

module.exports = {
  buildWeekDaysPayload,
  clearCaches,
  login,
  getStudentData,
  getDashboardInfo,
  getRegistrationStudentInfo,
  getRegistrationHistory,
  getChancelleryUserInfoExtra,
  getCard,
  getCardDetails,
  getExamSubjects,
  getExamSlots,
  pickExamSlot,
  cancelExamSlot,
  getProgram,
  getEducations,
  getStudentTables,
  getTimetableWeek,
  getZoomLinks,
  getElLearningEvents,
  markElLearningRead,
  getUnreadElLearningCount,
  getRegistrationGroups,
  getLmsCourses,
  getLmsNotifications,
  getLmsAnnouncements,
  addLmsAnnouncementComment,
  getLmsAssignments,
  getLmsMaterials,
  markLmsAssignmentsSeen,
  getStudentFinances,
  getFinanceLearningYears,
  getFinanceMeta,
  getFinanceEvents,
  getFinanceVerifyStatus,
  checkStipendiaInfo,
  getFellowshipMenu,
  getFellowshipDates,
  getFellowshipStudentDates,
  reserveFellowshipDate,
  cancelFellowshipDate,
  getCalendarItems,
  getCalendarNativeList,
  getMandatoryCalendarEvents,
  markCalendarEventSeen,
  getUnreadNotificationCount,
  getUnreadUserNotificationCount,
  getUnreadTaskCount,
  getNotifications,
  markNotificationRead,
  getMiniTasks,
  markTasksRead,
  getPollForAlert,
  getElDocumentsList,
  downloadElDocumentBinary,
  getCommands,
  getChancelleryJournals,
  getReappealSubjects,
  getAppelationData,
  getAppealComments,
  getGpaBySemester,
  getGpaBySeason,
  getCardStudentComments,
  getLibraryMeta,
  getLibraryItems,
  getBorrowedBooks,
  saveMyLibraryBook,
  removeMyLibraryBook,
  getLibraryBookingInfo,
  getAllDashboardData,
};
