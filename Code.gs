/**
 * gas-ics-sync v1.0.0
 * 외부 캘린더(iCal/ICS) ↔ 구글캘린더 양방향 동기화
 */

// ─── 메인 동기화 ───

function syncAll() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    log_('WARN', '다른 동기화가 실행 중');
    return;
  }

  try {
    const state = loadState_();
    let totalImported = 0, totalExported = 0, errors = [];

    // ICS → 구글캘린더 (import)
    if (ICS_CONFIG.DIRECTION !== 'export') {
      ICS_CONFIG.ICS_FEEDS.filter(f => f.enabled).forEach(feed => {
        try {
          const count = importFromIcs_(feed, state);
          totalImported += count;
          log_('INFO', '[가져오기] ' + feed.name + ': ' + count + '건');
        } catch (err) {
          errors.push(feed.name + ': ' + err.message);
          log_('ERROR', '[가져오기 실패] ' + feed.name + ': ' + err.message);
        }
      });
    }

    // 구글캘린더 → ICS (export)
    if (ICS_CONFIG.DIRECTION !== 'import' && ICS_CONFIG.EXPORT_WEBHOOK_URL) {
      try {
        totalExported = exportToIcs_(state);
        log_('INFO', '[내보내기] ' + totalExported + '건');
      } catch (err) {
        errors.push('내보내기: ' + err.message);
        log_('ERROR', '[내보내기 실패] ' + err.message);
      }
    }

    state.lastSync = new Date().toISOString();
    state.lastResult = { imported: totalImported, exported: totalExported, errors };
    saveState_(state);

    if (errors.length > 0 && ICS_CONFIG.NOTIFY_ON_ERROR) {
      notifyError_(errors);
    }

    log_('INFO', '동기화 완료 — 가져오기: ' + totalImported + ', 내보내기: ' + totalExported + ', 에러: ' + errors.length);
  } finally {
    lock.releaseLock();
  }
}

// ─── ICS 가져오기 ───

function importFromIcs_(feed, state) {
  const response = UrlFetchApp.fetch(feed.url, { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) {
    throw new Error('HTTP ' + response.getResponseCode());
  }

  const icsText = response.getContentText();
  const events = parseIcs_(icsText);
  const calendar = CalendarApp.getCalendarById(feed.calendarId) || CalendarApp.getDefaultCalendar();

  const now = new Date();
  const startRange = new Date(now.getTime() - ICS_CONFIG.SYNC_DAYS_PAST * 86400000);
  const endRange = new Date(now.getTime() + ICS_CONFIG.SYNC_DAYS_FUTURE * 86400000);

  // 기존 동기화 이벤트 맵 (UID → 이벤트)
  const existingMap = getExistingSyncEvents_(calendar, startRange, endRange, feed.name);

  let count = 0;
  const processedUids = new Set();

  events.forEach(ev => {
    if (!ev.dtstart) return;
    const start = parseIcsDate_(ev.dtstart);
    const end = ev.dtend ? parseIcsDate_(ev.dtend) : new Date(start.getTime() + 3600000);
    if (start < startRange || start > endRange) return;

    const uid = ev.uid || Utilities.getUuid();
    processedUids.add(uid);
    const syncTag = ICS_CONFIG.SYNC_TAG_PREFIX + ' [' + feed.name + '] UID:' + uid;

    const existing = existingMap.get(uid);
    if (existing) {
      // 업데이트
      existing.setTitle(ev.summary || '(제목 없음)');
      if (ev.dtstart.indexOf('T') === -1) {
        // 종일 이벤트는 시간 수정 불가, 설명만 업데이트
      } else {
        existing.setTime(start, end);
      }
      existing.setDescription((ev.description || '') + '\n' + syncTag);
      if (ev.location) existing.setLocation(ev.location);
    } else {
      // 새 이벤트 생성
      let newEvent;
      if (ev.dtstart.indexOf('T') === -1) {
        // 종일 이벤트
        const endDate = ev.dtend ? parseIcsDate_(ev.dtend) : new Date(start.getTime() + 86400000);
        newEvent = calendar.createAllDayEvent(ev.summary || '(제목 없음)', start, endDate);
      } else {
        newEvent = calendar.createEvent(ev.summary || '(제목 없음)', start, end);
      }
      newEvent.setDescription((ev.description || '') + '\n' + syncTag);
      if (ev.location) newEvent.setLocation(ev.location);
      if (feed.color) newEvent.setColor(feed.color);
      count++;
    }
  });

  // 삭제된 이벤트 처리
  if (ICS_CONFIG.DELETE_REMOVED_EVENTS) {
    existingMap.forEach((event, uid) => {
      if (!processedUids.has(uid)) {
        event.deleteEvent();
        log_('INFO', '삭제: ' + event.getTitle() + ' (UID: ' + uid + ')');
      }
    });
  }

  return count;
}

// ─── ICS 내보내기 ───

function exportToIcs_(state) {
  const calendar = CalendarApp.getCalendarById(ICS_CONFIG.EXPORT_CALENDAR_ID) || CalendarApp.getDefaultCalendar();
  const now = new Date();
  const start = new Date(now.getTime() - ICS_CONFIG.SYNC_DAYS_PAST * 86400000);
  const end = new Date(now.getTime() + ICS_CONFIG.SYNC_DAYS_FUTURE * 86400000);

  const events = calendar.getEvents(start, end);
  // 동기화 태그가 있는 이벤트는 제외 (무한 루프 방지)
  const filtered = events.filter(e => !(e.getDescription() || '').includes(ICS_CONFIG.SYNC_TAG_PREFIX));

  const icsContent = generateIcs_(filtered, calendar.getName());

  const response = UrlFetchApp.fetch(ICS_CONFIG.EXPORT_WEBHOOK_URL, {
    method: 'post',
    contentType: 'text/calendar',
    payload: icsContent,
    muteHttpExceptions: true
  });

  if (response.getResponseCode() >= 400) {
    throw new Error('Export HTTP ' + response.getResponseCode());
  }

  return filtered.length;
}

// ─── ICS 파서 ───

function parseIcs_(text) {
  const events = [];
  const lines = unfoldIcs_(text).split('\n');
  let current = null;

  lines.forEach(line => {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT') {
      current = {};
    } else if (trimmed === 'END:VEVENT' && current) {
      events.push(current);
      current = null;
    } else if (current) {
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx === -1) return;
      let key = trimmed.substring(0, colonIdx).toLowerCase();
      const value = trimmed.substring(colonIdx + 1);

      // 파라미터 제거 (예: DTSTART;TZID=Asia/Seoul)
      const semiIdx = key.indexOf(';');
      if (semiIdx !== -1) key = key.substring(0, semiIdx);

      if (key === 'summary') current.summary = unescapeIcs_(value);
      else if (key === 'description') current.description = unescapeIcs_(value);
      else if (key === 'dtstart') current.dtstart = value;
      else if (key === 'dtend') current.dtend = value;
      else if (key === 'location') current.location = unescapeIcs_(value);
      else if (key === 'uid') current.uid = value;
    }
  });

  return events;
}

function unfoldIcs_(text) {
  return text.replace(/\r\n[ \t]/g, '').replace(/\r/g, '');
}

function unescapeIcs_(text) {
  return text.replace(/\\n/g, '\n').replace(/\\,/g, ',').replace(/\\\\/g, '\\');
}

function parseIcsDate_(str) {
  // 20260218T090000Z or 20260218T090000 or 20260218
  str = str.replace(/[^0-9TZ]/g, '');
  if (str.length === 8) {
    return new Date(parseInt(str.substr(0, 4)), parseInt(str.substr(4, 2)) - 1, parseInt(str.substr(6, 2)));
  }
  const year = parseInt(str.substr(0, 4));
  const month = parseInt(str.substr(4, 2)) - 1;
  const day = parseInt(str.substr(6, 2));
  const hour = parseInt(str.substr(9, 2)) || 0;
  const min = parseInt(str.substr(11, 2)) || 0;
  const sec = parseInt(str.substr(13, 2)) || 0;

  if (str.endsWith('Z')) return new Date(Date.UTC(year, month, day, hour, min, sec));
  return new Date(year, month, day, hour, min, sec);
}

// ─── ICS 생성 ───

function generateIcs_(events, calendarName) {
  let ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//gas-ics-sync//v1.0//KO\r\nX-WR-CALNAME:' + calendarName + '\r\n';

  events.forEach(event => {
    const uid = event.getId() + '@google.com';
    ics += 'BEGIN:VEVENT\r\n';
    ics += 'UID:' + uid + '\r\n';
    ics += 'SUMMARY:' + escapeIcs_(event.getTitle()) + '\r\n';

    if (event.isAllDayEvent()) {
      ics += 'DTSTART;VALUE=DATE:' + formatIcsDate_(event.getAllDayStartDate(), true) + '\r\n';
      ics += 'DTEND;VALUE=DATE:' + formatIcsDate_(event.getAllDayEndDate(), true) + '\r\n';
    } else {
      ics += 'DTSTART:' + formatIcsDate_(event.getStartTime(), false) + '\r\n';
      ics += 'DTEND:' + formatIcsDate_(event.getEndTime(), false) + '\r\n';
    }

    if (event.getDescription()) ics += 'DESCRIPTION:' + escapeIcs_(event.getDescription()) + '\r\n';
    if (event.getLocation()) ics += 'LOCATION:' + escapeIcs_(event.getLocation()) + '\r\n';
    ics += 'END:VEVENT\r\n';
  });

  ics += 'END:VCALENDAR\r\n';
  return ics;
}

function escapeIcs_(text) {
  return (text || '').replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function formatIcsDate_(date, dateOnly) {
  const pad = n => String(n).padStart(2, '0');
  const y = date.getUTCFullYear();
  const m = pad(date.getUTCMonth() + 1);
  const d = pad(date.getUTCDate());
  if (dateOnly) return '' + y + m + d;
  return y + m + d + 'T' + pad(date.getUTCHours()) + pad(date.getUTCMinutes()) + pad(date.getUTCSeconds()) + 'Z';
}

// ─── 동기화 상태 관리 ───

function getExistingSyncEvents_(calendar, start, end, feedName) {
  const events = calendar.getEvents(start, end);
  const map = new Map();
  const pattern = ICS_CONFIG.SYNC_TAG_PREFIX + ' [' + feedName + '] UID:';

  events.forEach(event => {
    const desc = event.getDescription() || '';
    const idx = desc.indexOf(pattern);
    if (idx !== -1) {
      const uid = desc.substring(idx + pattern.length).split('\n')[0].trim();
      if (uid) map.set(uid, event);
    }
  });

  return map;
}

function loadState_() {
  try {
    const json = PropertiesService.getScriptProperties().getProperty(ICS_CONFIG.STATE_PROPERTY_KEY);
    return json ? JSON.parse(json) : {};
  } catch (e) { return {}; }
}

function saveState_(state) {
  PropertiesService.getScriptProperties().setProperty(ICS_CONFIG.STATE_PROPERTY_KEY, JSON.stringify(state));
}

// ─── 트리거 설정 ───

function installSyncTrigger() {
  removeSyncTriggers();
  const minutes = ICS_CONFIG.AUTO_SYNC_INTERVAL_MIN;
  const interval = minutes <= 5 ? 5 : minutes <= 10 ? 10 : minutes <= 15 ? 15 : 30;
  ScriptApp.newTrigger('syncAll').timeBased().everyMinutes(interval).create();
  log_('INFO', '자동 동기화 트리거 설치: ' + interval + '분 간격');
}

function removeSyncTriggers() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'syncAll') ScriptApp.deleteTrigger(t);
  });
}

// ─── 수동 실행 ───

function getSyncStatus() {
  const state = loadState_();
  return {
    lastSync: state.lastSync || '없음',
    lastResult: state.lastResult || {},
    feeds: ICS_CONFIG.ICS_FEEDS.map(f => ({ name: f.name, enabled: f.enabled })),
    direction: ICS_CONFIG.DIRECTION
  };
}

function testImport() {
  const feed = ICS_CONFIG.ICS_FEEDS.find(f => f.enabled);
  if (!feed) { Logger.log('활성화된 피드 없음'); return; }
  const state = loadState_();
  const count = importFromIcs_(feed, state);
  Logger.log('테스트 가져오기 완료: ' + count + '건');
}

// ─── 유틸리티 ───

function notifyError_(errors) {
  try {
    const email = ICS_CONFIG.NOTIFY_EMAIL || Session.getActiveUser().getEmail();
    if (!email) return;
    MailApp.sendEmail({
      to: email,
      subject: '[ICS Sync] 동기화 오류',
      body: '오류 목록:\n' + errors.join('\n')
    });
  } catch (e) { /* 무시 */ }
}

function log_(level, message) {
  if (!ICS_CONFIG.ENABLE_LOGGING) return;
  console.log('[' + level + '] ' + new Date().toISOString() + ' ' + message);
}
