# gas-ics-sync

외부 캘린더(iCal/ICS) ↔ 구글캘린더 양방향 동기화. ICS 피드 가져오기, 구글캘린더 ICS 내보내기, 자동 동기화 지원.

## 주요 기능

- **ICS → 구글캘린더** — 외부 ICS 피드를 구글캘린더로 자동 가져오기
- **구글캘린더 → ICS** — 구글캘린더 이벤트를 ICS 형식으로 내보내기
- **양방향 동기화** — 가져오기 + 내보내기 동시 실행
- **중복 방지** — UID 기반 이벤트 추적, 중복 생성 차단
- **삭제 동기화** — 원본에서 삭제된 이벤트 자동 제거
- **다중 피드** — 여러 ICS 피드를 각각 다른 캘린더에 동기화
- **종일 이벤트** — 종일/시간 이벤트 모두 지원

## 설치법

1. [Google Apps Script](https://script.google.com)에서 새 프로젝트 생성
2. `Code.gs`, `Config.gs` 파일을 복사하여 붙여넣기
3. `appsscript.json` 매니페스트 교체 (Calendar API 활성화 포함)
4. Config.gs에서 `ICS_FEEDS` 배열에 ICS 피드 URL 추가
5. `syncAll()` 수동 실행으로 테스트
6. `installSyncTrigger()` 실행하여 자동 동기화 시작

## 사용법

### ICS 피드 추가

Config.gs의 `ICS_FEEDS` 배열에 추가:

```javascript
ICS_FEEDS: [
  {
    name: 'Airbnb 예약',
    url: 'https://www.airbnb.com/calendar/ical/xxxxx.ics',
    calendarId: 'primary',
    color: CalendarApp.EventColor.RED,
    enabled: true
  },
  {
    name: '팀 캘린더',
    url: 'https://outlook.office365.com/owa/calendar/xxx/calendar.ics',
    calendarId: 'team@group.calendar.google.com',
    color: CalendarApp.EventColor.GREEN,
    enabled: true
  }
]
```

### 동기화 방향 설정

```javascript
DIRECTION: 'import'  // ICS → 구글캘린더만
DIRECTION: 'export'  // 구글캘린더 → ICS만
DIRECTION: 'both'    // 양방향
```

### 상태 확인

```javascript
getSyncStatus();  // 마지막 동기화 시각, 결과, 피드 목록
```

## 이커머스 활용 예시

### 물류/배송 스케줄 동기화

이커머스 운영에서 다양한 외부 캘린더를 구글캘린더로 통합 관리:

1. **택배사 픽업 스케줄**: 택배사가 제공하는 ICS 피드 → 구글캘린더로 픽업 일정 자동 동기화
2. **쿠팡/네이버 프로모션 캘린더**: 플랫폼 세일 일정을 ICS로 구독, 팀 캘린더에 자동 표시
3. **해외 직구 배송 추적**: 해외 물류사 배송 스케줄 ICS → 입고 예정일 자동 캘린더 등록
4. **시즌별 행사 관리**: 블랙프라이데이, 11.11, 빼빼로데이 등 이커머스 주요 행사를 ICS로 관리
5. **팀 교대 근무표**: 물류센터/CS팀 교대 일정을 ICS로 공유, 구글캘린더에서 한눈에 확인

### 실전 예시: 다채널 셀러

```javascript
ICS_FEEDS: [
  { name: '쿠팡 프로모션', url: 'https://promo.coupang.com/cal.ics', calendarId: 'promo-cal', enabled: true },
  { name: 'CJ대한통운 픽업', url: 'https://cj.example.com/pickup.ics', calendarId: 'logistics-cal', enabled: true },
  { name: '팀 휴가', url: 'https://company.com/vacation.ics', calendarId: 'primary', enabled: true }
]
```

## 라이선스

MIT License
