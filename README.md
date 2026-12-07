# HMM · 오늘의 옷차림

링크나 리플렛 QR을 열면 지역과 외출 시간에 맞는 옷차림을 캐릭터로 바로 보여준다. 첫 화면은 계정, 앱스토어, 기기 권한 없이 작동한다. 홈 화면 추가는 선택 사항이다.

## 로컬 실행

Node.js 24 이상이 필요하다.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

`npm run build` 결과인 `dist/`를 HTTPS 도메인의 루트로 배포한다. 서비스 워커는 프로덕션 빌드에서만 등록된다. 앱 셸은 오프라인에서도 열리며, 같은 지역에서 받은 오늘 예보가 있을 때만 확인 시각과 함께 보여준다.

기본값은 기기의 현재 위치, 08:00·18:00, 보통 체감이다. 권한이 없으면 먼저 서울 또는 사용자가 설정한 지역의 예보를 보여준다. 위치를 허용하면 예보 요청에 소수 둘째 자리로 반올림한 좌표를 사용한다. 설정과 피드백은 브라우저에 저장하며 기기 좌표는 앱 저장소에 보관하지 않는다. 날씨는 비상업적 팀 실험으로 가정해 [Open-Meteo](https://open-meteo.com/)에서 조회한다. 상용 사용 시 [API 조건](https://open-meteo.com/en/terms)에 맞는 계약 또는 다른 공급자가 필요하다.

- [구현 설계와 배포 검증 기준](docs/implementation.md)
- [HMM v0.7 캐릭터·배경 자산 출처](https://hmm-alarm-v07-preview.roamingthrush16.chatgpt.site/)

## 아침 옷차림 알림 배포

`npm run build:sites`로 ChatGPT Sites용 Worker와 D1 마이그레이션을 빌드한다. Site의 서버 환경에 `PUSH_PUBLIC_KEY`, `PUSH_PRIVATE_KEY`, `PUSH_SUBJECT`, `PUSH_DISPATCH_KEY`를 설정한다. 같은 발송 키를 GitHub 저장소의 `HMM_PUSH_DISPATCH_KEY`로 등록한다. `PUSH_SUBJECT`는 연락 가능한 HTTPS 주소 또는 메일 주소다. 키는 커밋하지 않고 기존 구독을 유지하는 동안 VAPID 키 쌍을 보존한다.

설정에서 알림을 허용한 기기만 등록된다. 알림은 한국 시간 06:00–10:30 중 30분 간격으로 선택할 수 있고, 선택한 지역과 앱의 외출 시간·체감 기준으로 옷차림을 계산한다. 서버에 기기 GPS는 보내지 않는다. GitHub Actions가 06:07–10:52에 15분 간격으로 대상 지역의 Open-Meteo 예보를 가져와 발송을 요청한다. 테스트 알림용 예보는 사용자의 브라우저에서 조회한다. 선택 시각부터 45분이 지나면 해당 발송을 건너뛰고, 하루 한 번만 보낸다. 알림으로 받은 옷차림은 48시간 동안 다시 볼 수 있다. 테스트 발송과 실제 잠금 화면 수신은 iOS 홈 화면 웹 앱과 Android Chrome에서 각각 확인한다.
