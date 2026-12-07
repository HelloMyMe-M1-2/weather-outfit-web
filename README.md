# HMM · 오늘의 옷차림

날씨에 맞는 옷을 캐릭터로 보여주는 웹앱이다. 링크나 QR을 열면 외출 시간대의 체감온도와 오늘의 옷차림을 한 화면에서 볼 수 있다. 계정이나 앱스토어 설치 없이 이용할 수 있다.

[HMM 열기](https://hmm-weather-qa.bloomingglint4.chatgpt.site/)

## 지금 쓸 수 있는 기능

- **오늘의 옷차림** — 한 줄 추천, 옷을 입은 캐릭터, 겉옷·상의·소품, 외출 시간대별 체감온도를 보여준다. 추운 날 비가 예보되면 방한복과 우산을 함께 표시한다.
- **예보 지역** — 현재 위치로 보거나 지역을 직접 고를 수 있다. 처음에는 서울 예보를 보여주고, 사용자가 선택하면 위치 권한을 요청한다.
- **외출 시간과 체감 기준** — 출퇴근 시각이나 실제 외출 시간대를 설정하고, 더 가볍게 또는 더 따뜻하게 입는 기준을 미리 볼 수 있다. 전날 피드백은 다음 날 추천에 반영된다.
- **아침 옷차림 알림** — 알림을 받을 지역과 시간을 선택한다. 알림을 누르면 발송할 때 보여준 캐릭터와 추천이 열린다.

## 아침 알림 받기

1. **설정 → 아침 옷차림 알림**을 연다.
2. 지역과 시간을 선택하고 **아침 알림 켜기**를 누른다. 기본 시각은 한국 시간 07:30이다. 06:00부터 10:30까지 30분 간격으로 고를 수 있다.
3. **테스트 알림 보내기**를 눌러본다. 같은 화면에서 시간·지역을 바꾸거나 알림을 끌 수 있다.

iPhone과 iPad는 iOS·iPadOS 16.4 이상에서 Safari 공유 메뉴로 **홈 화면에 추가**한 다음 홈 화면의 HMM을 열어 알림을 켠다. Android에서는 푸시를 지원하는 Chrome에서 알림을 켤 수 있다. 예약 알림은 선택한 시각보다 늦게 도착할 수 있다. [WebKit 홈 화면 웹 푸시 안내](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## 개발과 검증

Node.js 24 이상을 사용한다.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

`npm run build`는 브라우저용 정적 파일과 서비스 워커를 만든다. 빌드 후 `npm run preview`에서 PWA 기본 흐름을 확인할 수 있다. 알림 API를 포함한 운영 배포에는 `npm run build:sites`와 서버 환경 설정이 필요하다.

2026년 12월 7일 기준 자동 테스트 14개가 통과했다. 공개 사이트의 알림 설정 저장·변경·끄기와 예약 작업의 수동 실행을 확인했다. iPhone·Android 실기기의 잠금 화면 수신과 첫 자동 예약 발송은 확인 대기 중이다. [예약 작업 검증 기록](https://github.com/HelloMyMe-M1-2/weather-outfit-web/actions/runs/47824059902)

- [구현 설계, 배포 설정과 실기기 검증 기준](docs/implementation.md)
- [HMM v0.7 캐릭터·배경 프리뷰](https://hmm-alarm-v07-preview.roamingthrush16.chatgpt.site/)
- [날씨 데이터 제공처 Open-Meteo](https://open-meteo.com/)
