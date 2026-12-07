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
