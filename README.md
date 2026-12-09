# 🌱 말씨앗
> **"다시 말을 건넬 힘이 생길 때까지"**  
> 고립·은둔 청년의 연락 부담을 덜어 주는 AI 소통 지원 안드로이드 앱

![Status](https://img.shields.io/badge/status-In%20Development-8BC34A.svg)

**[🎯 Tech Stack]**
![React Native](https://img.shields.io/badge/App-React%20Native%20%7C%20TypeScript-61DAFB?logo=react&logoColor=white)
![Kotlin](https://img.shields.io/badge/Native-Kotlin-7F52FF?logo=kotlin&logoColor=white)
![OpenRouter](https://img.shields.io/badge/AI-OpenRouter%20(ZDR)-6467F2)
![NestJS](https://img.shields.io/badge/Backend-NestJS%20%7C%20TypeScript-E0234E?logo=nestjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Azure](https://img.shields.io/badge/Infra-Azure%20%7C%20Docker-0078D4?logo=microsoftazure&logoColor=white)

<br>

## 📖 프로젝트 개요
**말씨앗**은 자신의 상황을 설명하거나 상대의 반응을 마주하는 부담 때문에 연락을 미루다 관계가 끊어지기 쉬운 고립·은둔 청년을 위한 **안드로이드 기반 AI 소통 지원 서비스**입니다.

카카오톡, 인스타그램 DM, 문자 알림으로 쌓인 메시지를 요약하고, 상대와의 관계와 대화 상황에 맞는 **답장 후보**를 제안합니다. 적극적인 대인관계를 요구하기보다 일상적인 소통의 부담을 낮춰, 사용자가 자신의 속도에 맞춰 기존 관계를 이어갈 수 있도록 돕습니다.

개인적인 대화를 다루기 때문에 메시지 원문은 **기기 안의 암호화 DB에만 저장**합니다. AI에 보내기 전에 기기에서 이름·전화번호 같은 개인정보를 먼저 가리고, **가린 내용만 서버를 거쳐 데이터를 보관하지 않는(ZDR) 외부 AI 모델**로 보냅니다. 서버는 메시지를 저장하거나 기록하지 않습니다.

<br>

## ✨ 핵심 기능 (Key Features)

### 1. 💬 메시지 요약 및 답장 제안
- 알림으로 받은 메시지를 메신저·대화방 단위로 묶고, 새 메시지가 오면 **1시간 단위로 자동 요약**해 둡니다. 1:1과 단톡을 구분하고, 단톡에서는 나를 부른 멘션과 나에게 온 질문을 강조합니다.
- 상황에 따라 **수락 / 보류 / 거절** 입장과 **짧게 / 다정하게 / 공손하게** 말투를 조합한 답장 후보를 제안합니다. 관계(친구·직장·기관 등)와 대화 말투에 맞춰 존댓말·반말을 고릅니다.
- 사용자는 후보를 고르거나 고쳐서 **복사 후 메신저로 이동**하거나, 알림에서 바로 답장할 수 있는 대화는 앱에서 바로 보냅니다.
- 알림에서 잘린 긴 메시지는 붙여넣기로 받아 요약합니다.

### 2. 📌 꼭 챙길 연락 관리
- 홈의 **오늘 챙길 연락**에 별·하트 친구, 직장, 경조사, 중요한 기관 문자 중 **최대 3개까지만** 골라 보여줍니다.
- 경조사·기관 연락에서 찾은 일정과 친구 생일을 캘린더에서 함께 봅니다.
- 당장 답하기 어려운 연락은 **나중에 답하기**로 미뤄 두면 정한 시각에 다시 알려주고, 미뤄둔 답장·장문 목록은 밀어서 정리합니다.

### 3. 🌱 관계 재연결 도우미
- 기기 연락처에서 친구를 불러오고, 앱별 계정을 같은 사람으로 합쳐 친구 단위로 관리합니다.
- 오랫동안 연락하지 못한 친구에게 보낼 **부담 적은 첫 마디**를 제안합니다.

### 4. 🔒 개인정보 보호
- 원문은 SQLCipher로 암호화된 기기 안 DB에만 저장하고, **30일마다 전체 삭제**합니다. 설정에서 바로 지울 수도 있습니다.
- AI 요청 전에 기기에서 **규칙 기반 마스킹**(정규식 + 사용자·친구 이름 목록)으로 이름·전화번호·주소·계좌번호 등을 가립니다.
- 목록 분석(질문·멘션·경조사·마감·기관 발신자)은 기기 안 규칙으로만 처리하고, 요약·답장 생성만 외부 AI에 맡깁니다.
- 외부 AI 전송은 회원가입 때 **별도 약관 동의**를 받고, 분석을 끈 친구의 대화는 보내지 않습니다.
- AI는 후보만 제안하고 **전송 여부와 시점은 사용자가 결정**합니다. 자동 전송은 없습니다.

<br>

## 📁 레포 구조

```
2026-2-OSSProj-PING-02/
├── Doc/              # 수행계획서, 발표자료, 회의록, 다이어그램, API·약관 문서
├── UI/               # 디자인 시스템 문서와 앱 에셋 (캐릭터, 일러스트, 아이콘)
├── Src/
│   ├── Front/        # 안드로이드 앱 (React Native + Kotlin)
│   └── Back/         # 백엔드 API 서버 (NestJS + PostgreSQL)
└── CONTRIBUTING.md   # 이슈·브랜치·커밋·PR 규칙
```

| 폴더 | 설명 | 안내 문서 |
|---|---|---|
| `Src/Front` | 안드로이드 앱 프론트엔드 | [Src/Front/README.md](./Src/Front/README.md) |
| `Src/Back` | 회원·인증·약관·AI 답장 중계 API 서버 | [Src/Back/README.md](./Src/Back/README.md) |
| `UI` | Figma 기준 디자인 토큰과 확정 에셋 | [UI/README.md](./UI/README.md) |

<br>

## 📄 산출물 및 관리 문서 (Documentation)
강의 요구사항 및 프로젝트 진행 간 작성된 핵심 문서들은 `Doc` 폴더 내에서 확인할 수 있습니다.

| 문서명 | 링크 | 설명 |
|---|---|---|
| **수행계획서** | [📄 오픈소스프로젝트 수행계획서](./Doc/1_1_OSSProj_02_PING_수행계획서.pdf) | 기획 배경, 전체 아키텍처 및 핵심 개발 목표 명세 |
| **중간보고서** | [📄 중간보고서](./Doc/2_1_OSSProj_02_PING_중간보고서.pdf) | 중간 개발 현황과 설계·구현 진행 내용 정리 |
| **최종보고서** | [📄 최종보고서](./Doc/3_1_OSSProj_02_PING_최종보고서.pdf) | 최종 설계·구현 결과와 성과 정리 |
| **제품구성배포운영자료** | [📦 제품구성배포운영자료](./Doc/3_4_OSSProj_02_PING_제품구성배포운영자료.pdf) | 제품 구성, 시스템 구성도, 배포·운영 방법 정리 |
| **주간 회의록** | [📝 회의록 폴더](./Doc/회의록) | 아이디어 도출, 주간 진행 상황 및 피드백 반영 사항 아카이빙 |
| **회의록 합본** | [📝 제안 제출 (1–4차)](./Doc/1_3_OSSProj_02_PING_회의록.pdf)<br>[📝 중간 제출 (5–12차)](./Doc/2_3_OSSProj_02_PING_회의록.pdf)<br>[📝 최종 제출 (13–15차)](./Doc/3_3_OSSProj_02_PING_회의록.pdf) | 제출용으로 기간별 회의록을 한 파일로 묶은 문서 |
| **발표 자료** | [📎 제안발표 자료](./Doc/1_2_OSSProj_02_PING_제안발표자료.pdf)<br>[📎 중간발표 자료](./Doc/2_2_OSSProj_02_PING_중간발표자료.pdf)<br>[📎 최종발표 자료](./Doc/3_2_OSSProj_02_PING_최종발표자료.pdf) | 제안발표·중간발표·최종발표용 핵심 요약 PT 자료 |
| **다이어그램** | [🧩 서버 AI 구조 (현재)](./Doc/다이어그램/서버AI_구조)<br>[🗂 온디바이스 구조 (구버전)](./Doc/다이어그램/온디바이스_구버전) | 유스케이스, 시스템 아키텍처, 시퀀스, 플로우차트, 데이터 모델, ERD, 추진 일정 |
| **API 문서** | [🔌 API 목록](./Doc/API_목록.md)<br>[🤖 AI 답장 API 명세](./Doc/AI_답장_API_명세.md)<br>[🧪 연동 가이드 (curl)](./Doc/연동_가이드_curl.md)<br>[🔍 명세·구현 대조](./Doc/명세_구현_대조.md) | 엔드포인트, 요청·응답 형식, 오류 코드, 명세와 구현의 차이 |
| **약관** | [📜 서비스 이용약관](./Doc/terms/service.md)<br>[📜 개인정보 처리방침](./Doc/terms/privacy.md)<br>[📜 외부 AI 전송 동의](./Doc/terms/ai-transfer.md) | 앱 회원가입·설정에서 보여주는 약관 원문 |
| **질의응답** | `업로드 예정` | 제안발표 이후 Q&A 및 피드백 정리 문서 |
| **디자인** | [🎨 Figma – OSSP-PING](https://www.figma.com/design/MGVPVLr17JxvhsA6TDXf2N/OSSP-PING) | 화면 시안과 디자인 시스템 원본 |
| **시연 동영상** | [🎬 최종 시연 동영상](./Doc/3_5_OSSProj_02_PING_시연동영상.mpeg) | 서비스 소개(2분)와 실제 앱 시연(4분)을 담은 최종 시연 영상 |

<br>

## 🛠 기술 스택 (Tech Stack)

### App (Android)
- **UI:** React Native 0.88, TypeScript, styled-components, React Navigation
- **Native Module:** Kotlin (NotificationListenerService 알림 수집, RemoteInput 바로 답장, AlarmManager 나중에 답하기 알림, Headless JS 백그라운드 자동 요약, 연락처)
- **Local Storage:** Room + SQLCipher (암호화 키는 Android Keystore로 보호), react-native-keychain
- **Privacy:** 기기 안 규칙 기반 개인정보 마스킹 (정규식 + 이름 사전)

### Backend
- **Framework:** NestJS 11, TypeScript
- **Database:** PostgreSQL 16, TypeORM (마이그레이션)
- **Auth:** JWT (액세스·리프레시 토큰 회전), 메일 발송(아이디·비밀번호 찾기)
- **역할:** 회원 인증, 약관 동의 내역, AI 답장 중계, 앱 버전 확인

### AI
- **모델:** OpenRouter의 데이터 미보관(ZDR) 모델 (한국어 성능과 가격 기준으로 선정)
- **흐름:** 기기에서 마스킹 → 서버 `POST /ai/reply`에서 입력 검사 → 외부 AI 호출 → 결과를 저장하지 않고 그대로 앱에 전달

### Infra & Collaboration
- **Infrastructure:** Azure VM (Korea Central), Docker Compose (PostgreSQL · NestJS · Caddy 자동 HTTPS)
- **Collaboration:** GitHub, Notion, Figma, Postman

<br>

## 👨‍💻 팀원 소개 (Team PING)

| 이름 | 전공 | 역할 | GitHub |
|:---:|:---|:---|:---|
| **권민재** | 정보통신공학과 | `팀장` `기획` `Backend` | [@mjkwon314](https://github.com/mjkwon314) |
| **어수빈** | 경영정보학과 | `기획` `UI/UX Design` | [@EoSubeen](https://github.com/EoSubeen) |
| **홍선빈** | 정보통신공학과 | `기획` `Frontend` | [@sunbinn](https://github.com/sunbinn) |
| **김연비** | 정치외교학전공 | `기획` `Frontend` | [@KimYeonBee](https://github.com/KimYeonBee) |
