<p align="center">
  <img src="public/icons/hmm-192.png" width="64" height="64" alt="">
</p>

<h1 align="center">HMM · 오늘의 옷차림</h1>

<p align="center">
  <strong>오늘 뭐 입지?</strong><br>
  외출할 때 얼마나 춥거나 더울지, 무슨 옷을 챙기면 좋을지 캐릭터로 보여줘요.
</p>

<p align="center">
  <a href="https://hmm-weather-qa.bloomingglint4.chatgpt.site/"><strong>HMM 바로 열기 ↗</strong></a>
  · <a href="#아침-알림-받기">아침 알림 받기</a>
  · <a href="docs/implementation.md">구현·운영 문서</a>
</p>

<p align="center">
  <img src="docs/images/hmm-mobile.png" width="360" alt="서울 예보를 보여주는 HMM. 캐릭터가 패딩과 목도리를 착용하고 우산을 든 모습과 출근·퇴근 시간의 체감온도가 표시된다."><br>
  <sub>서울에 출근길 비가 예보된 날의 화면 예시</sub>
</p>

## 이렇게 써요

1. **링크를 열고 옷차림을 봐요.** 가입 없이 바로 볼 수 있어요. 첫 화면은 서울 예보로 시작하고, **내 위치로 보기**를 누르거나 지역을 직접 고를 수 있어요.
2. **밖에 있는 시간을 맞춰요.** 출퇴근 시각이나 외출 시간대를 정하면 그때의 체감온도와 비 예보를 보여줘요. 추운 날 비가 오면 패딩과 우산을 함께 추천해요.
3. **평소 느끼는 추위와 더위에 맞춰요.** 설정에서 더 가볍거나 따뜻한 옷차림을 미리 볼 수 있어요. 어제 얼마나 추웠는지 알려주면 다음 날 추천에 반영해요.

## 아침 알림 받기

**설정 → 아침 옷차림 알림**에서 지역과 시간을 고르고 **아침 알림 켜기**를 눌러요. **테스트 알림 보내기**로 먼저 확인할 수 있어요. 알림을 누르면 발송 당시의 캐릭터와 옷차림이 열려요.

- **iPhone·iPad** — iOS·iPadOS 16.4 이상에서 Safari의 공유 메뉴로 HMM을 **홈 화면에 추가**한 뒤, 홈 화면에서 앱을 열어 알림을 켜요. [WebKit 안내](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- **Android** — Chrome에서 HMM을 열고 알림을 허용해요.

알림 시간은 한국 시간 **06:00~10:30** 사이에서 30분 간격으로 고를 수 있어요. 기본값은 **07:30**이고, 같은 화면에서 시간이나 지역을 바꾸거나 끌 수 있어요. 알림은 선택 시각보다 늦게 도착할 수 있어요.

## 개발

Node.js 24 이상이 필요해요.

```sh
npm ci
npm run dev
```

| 명령 | 용도 |
| --- | --- |
| `npm test` | 추천, 위치 복구, 푸시 발송·링크 검증 |
| `npm run build` → `npm run preview` | 정적 빌드와 서비스 워커 확인 |
| `npm run build:sites` | 알림 API를 포함한 ChatGPT Sites 배포 빌드 |

자동 테스트 14개, 공개 사이트의 알림 설정 API, 예약 작업의 수동 실행을 확인했어요. iPhone·Android 잠금 화면 수신과 첫 자동 예약 발송은 확인 대기 중이에요. [구현 설계·배포 설정·검증 현황](docs/implementation.md)

날씨 데이터는 Open-Meteo에서 가져와요. [Open-Meteo](https://open-meteo.com/)
