/**
 * gas-ics-sync - 설정값
 */
const ICS_CONFIG = {
  // 동기화할 ICS 피드 목록
  ICS_FEEDS: [
    {
      name: '외부 캘린더 1',
      url: 'https://example.com/calendar.ics',
      calendarId: 'primary',       // 구글 캘린더 ID ('primary' 또는 캘린더 ID)
      color: CalendarApp.EventColor.BLUE,
      enabled: true
    }
    // 추가 피드는 여기에
  ],

  // 동기화 범위 (일)
  SYNC_DAYS_PAST: 30,
  SYNC_DAYS_FUTURE: 90,

  // 동기화 방향
  DIRECTION: 'both',  // 'import' | 'export' | 'both'

  // 구글 → ICS 내보내기 설정 (DIRECTION이 'export' 또는 'both'일 때)
  EXPORT_CALENDAR_ID: 'primary',
  EXPORT_WEBHOOK_URL: '',  // ICS를 POST할 URL (비워두면 내보내기 비활성화)

  // 중복 방지 태그 (이벤트 설명에 추가)
  SYNC_TAG_PREFIX: '[ICS-SYNC]',

  // 삭제된 이벤트 처리
  DELETE_REMOVED_EVENTS: true,

  // 자동 트리거 간격 (분)
  AUTO_SYNC_INTERVAL_MIN: 60,

  // 동기화 상태 저장 (PropertiesService)
  STATE_PROPERTY_KEY: 'ics_sync_state',

  // 알림
  NOTIFY_ON_ERROR: true,
  NOTIFY_EMAIL: '',

  // 로깅
  ENABLE_LOGGING: true
};
