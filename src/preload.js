const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bsma', {
  getSession: () => ipcRenderer.invoke('auth:getSession'),
  login: (credentials) => ipcRenderer.invoke('auth:login', credentials),
  switchAccount: (username) => ipcRenderer.invoke('auth:switchAccount', { username }),
  prefillAccount: (username) => ipcRenderer.invoke('auth:prefillAccount', { username }),
  logout: (mode = 'signout') => ipcRenderer.invoke('auth:logout', { mode }),
  forgetAccount: (username) => ipcRenderer.invoke('auth:forgetAccount', { username }),
  getLicenseStatus: () => ipcRenderer.invoke('license:getStatus'),
  activateLicense: (key) => ipcRenderer.invoke('license:activate', { key }),
  deactivateLicense: () => ipcRenderer.invoke('license:deactivate'),
  fetchAll: () => ipcRenderer.invoke('portal:fetchAll'),
  getOfflineSnapshot: () => ipcRenderer.invoke('portal:getOfflineSnapshot'),
  fetchSubjectDetails: (resultId) => ipcRenderer.invoke('portal:fetchSubjectDetails', resultId),
  getSyllabus: (bookId, forceRefresh = false) =>
    ipcRenderer.invoke('syllabus:getParsed', { bookId, forceRefresh }),
  scanSyllabuses: (bookIds) => ipcRenderer.invoke('syllabus:scanMany', bookIds),
  downloadSyllabus: (bookId, suggestedName) =>
    ipcRenderer.invoke('syllabus:download', { bookId, suggestedName }),
  openSyllabusPdf: (bookId) => ipcRenderer.invoke('syllabus:openPdf', bookId),
  pickBackgroundImage: () => ipcRenderer.invoke('theme:pickBackgroundImage'),
  notify: (title, body) => ipcRenderer.invoke('notify:show', { title, body }),
  notifyClassReminder: (params) => ipcRenderer.invoke('notify:classReminder', params),
  getAppSettings: () => ipcRenderer.invoke('app:getSettings'),
  setAppSettings: (patch) => ipcRenderer.invoke('app:setSettings', patch),
  onTriggerSync: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('app:triggerSync', listener);
    return () => ipcRenderer.removeListener('app:triggerSync', listener);
  },
  getVersion: () => ipcRenderer.invoke('app:getVersion'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: (info) => ipcRenderer.invoke('update:install', info),
  openReleasePage: (url) => ipcRenderer.invoke('update:openReleasePage', url),
  onUpdateProgress: (cb) => {
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on('update:progress', listener);
    return () => ipcRenderer.removeListener('update:progress', listener);
  },

  // Portal modules (Timetable, Zoom, Interactive Exams, LMS, Inbox/Calendar, Finances/Fellowship, E-Docs/Commands/Chancellery, GPA/Comments, Library)
  openExternalUrl: (url) => ipcRenderer.invoke('portal:openExternalUrl', url),
  getTimetable: (params) => ipcRenderer.invoke('portal:getTimetable', params),
  getZoomAndElLearning: (params) => ipcRenderer.invoke('portal:getZoomAndElLearning', params),
  markElLearningRead: () => ipcRenderer.invoke('portal:markElLearningRead'),
  getExams: (params) => ipcRenderer.invoke('portal:getExams', params),
  pickExamSlot: (params) => ipcRenderer.invoke('portal:pickExamSlot', params),
  cancelExamSlot: (params) => ipcRenderer.invoke('portal:cancelExamSlot', params),
  getLmsGroupsAndCourses: (params) => ipcRenderer.invoke('portal:getLmsGroupsAndCourses', params),
  getLmsCourseContent: (params) => ipcRenderer.invoke('portal:getLmsCourseContent', params),
  addLmsComment: (params) => ipcRenderer.invoke('portal:addLmsComment', params),
  downloadExternalFile: (params) => ipcRenderer.invoke('portal:downloadExternalFile', params),
  getNotifications: (params) => ipcRenderer.invoke('portal:getNotifications', params),
  markNotificationRead: (params) => ipcRenderer.invoke('portal:markNotificationRead', params),
  getTasks: (params) => ipcRenderer.invoke('portal:getTasks', params),
  markTasksRead: () => ipcRenderer.invoke('portal:markTasksRead'),
  getCalendar: (params) => ipcRenderer.invoke('portal:getCalendar', params),
  markCalendarSeen: (params) => ipcRenderer.invoke('portal:markCalendarSeen', params),
  getFinancesAndFellowship: (params) => ipcRenderer.invoke('portal:getFinancesAndFellowship', params),
  reserveFellowshipDate: (params) => ipcRenderer.invoke('portal:reserveFellowshipDate', params),
  cancelFellowshipDate: (params) => ipcRenderer.invoke('portal:cancelFellowshipDate', params),
  getDocsAndCommands: (params) => ipcRenderer.invoke('portal:getDocsAndCommands', params),
  downloadElDocument: (params) => ipcRenderer.invoke('portal:downloadElDocument', params),
  getChancellery: (params) => ipcRenderer.invoke('portal:getChancellery', params),
  getAppealComments: (params) => ipcRenderer.invoke('portal:getAppealComments', params),
  getOfficialGpa: (params) => ipcRenderer.invoke('portal:getOfficialGpa', params),
  getSubjectComments: (params) => ipcRenderer.invoke('portal:getSubjectComments', params),
  getLibraryMeta: () => ipcRenderer.invoke('portal:getLibraryMeta'),
  getLibraryItems: (params) => ipcRenderer.invoke('portal:getLibraryItems', params),
  getBorrowedBooks: (params) => ipcRenderer.invoke('portal:getBorrowedBooks', params),
  toggleLibraryBookmark: (params) => ipcRenderer.invoke('portal:toggleLibraryBookmark', params),
  getAcademyNews: (params) => ipcRenderer.invoke('portal:getAcademyNews', params),
  getLibrarySessionStatus: () => ipcRenderer.invoke('library:getSessionStatus'),
  loginLibrary: (params) => ipcRenderer.invoke('library:login', params),
  getAllElibBooks: (params) => ipcRenderer.invoke('library:getAllElibBooks', params),
  openElibBook: (params) => ipcRenderer.invoke('library:openElibBook', params),
  logoutLibrarySession: () => ipcRenderer.invoke('library:logout'),
});
