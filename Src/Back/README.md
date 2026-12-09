# 🌱 말씨앗 Back

> 말씨앗 앱의 **API 서버**입니다.
> 회원 인증, 약관 동의 기록, AI 모델 배포 정보, 앱 버전 확인, 마스킹된 메시지의 AI 답장 중계를 맡습니다.

대화 원문은 기기 안에서만 처리합니다. 서버는 **메시지를 저장하지 않고**, AI 답장 요청도 앱에서 마스킹을 마친 텍스트만 받아 외부 AI로 넘긴 뒤 결과를 돌려줍니다. 기획·설계 문서는 [Doc 폴더](../../Doc)에 있습니다.

| 구분 | 사용 기술 |
|---|---|
| 프레임워크 | NestJS 11 · TypeScript |
| 데이터베이스 | PostgreSQL 16 · TypeORM (마이그레이션) |
| 인증 | JWT 액세스 토큰 + 회전형 리프레시 토큰, bcrypt |
| AI 중계 | OpenRouter (주 통로, ZDR) · Claude API (보조, 테스트용) |
| 메일 | Nodemailer (SMTP) |
| API 문서 | Swagger (개발 환경에서만 `/docs`) |
| 배포 | Docker Compose (postgres · backend · caddy), Azure VM |
| 테스트 | Jest + Supertest |

<br>

## 🚀 처음 세팅하기

처음 한 번만 하면 됩니다.

### 1. 필요한 프로그램 설치

- **Node.js 22.11 이상**: `node -v`로 확인
- **Docker Desktop**: 개발용 PostgreSQL을 컨테이너로 띄웁니다. `docker compose version`이 동작하면 됩니다.

### 2. 의존성 설치

```bash
cd Src/Back
npm install
```

### 3. 환경변수 파일 만들기

```bash
cp .env.example .env
```

로컬 개발은 기본값 그대로 서버가 뜹니다. 필요한 것만 채우세요.

| 변수 | 로컬 개발에서 | 설명 |
|---|---|---|
| `PORT` | `5010` | API 포트 |
| `DB_*` | 기본값 그대로 | `docker-compose.yml`의 postgres와 같은 값 |
| `DB_SYNCHRONIZE` | `true` | 엔티티에 맞춰 스키마 자동 반영. **운영에서는 `false`** |
| `JWT_SECRET` | 아무 값 (32자 이상) | 운영에서는 랜덤 값으로 교체 |
| `MAIL_*` | 비워도 됨 | 비우면 아이디·비밀번호 찾기 메일만 안 갑니다 |
| `OPENROUTER_API_KEY`, `AI_MODEL` | 비워도 됨 | 비우면 `/v1/ai/reply`만 503을 응답합니다 |

> ⚠️ `.env`는 커밋하지 않습니다(`.gitignore`에 포함). 실제 API 키는 운영 서버 `.env`에만 둡니다.

전체 항목과 운영 값은 [`.env.example`](./.env.example)의 주석과 [배포 체크리스트 2장](../../Doc/배포_체크리스트.md#2-운영-환경변수)을 참고하세요.

<br>

## ▶️ 실행하기

1. **DB를 띄웁니다.** `Src/Back/`에서 실행합니다.
   ```bash
   docker compose up -d
   ```
   PostgreSQL만 뜹니다. 포트는 내 PC(`127.0.0.1:5432`)에만 열립니다.
2. **기본 데이터를 넣습니다.** 처음 한 번만 하면 됩니다(여러 번 실행해도 안전합니다).
   ```bash
   npm run seed
   ```
   약관 3종(서비스·개인정보·AI 전송)과 앱 버전 정보가 들어갑니다.
3. **서버를 켭니다.**
   ```bash
   npm run start:dev
   ```
   `말씨앗 API listening on http://localhost:5010/v1`이 나오면 성공입니다. 코드를 저장하면 자동으로 다시 켜집니다.

API 문서는 `http://localhost:5010/docs`(Swagger)에서 보고 바로 호출해 볼 수 있습니다.

> 📱 **실기기에서 로컬 서버에 붙을 때:** 폰과 PC를 같은 Wi-Fi에 두고 `localhost` 대신 PC의 IP를 씁니다. PC 방화벽에서 5010 포트를 열어야 합니다. 자세한 내용은 [API 목록 1장](../../Doc/API_목록.md#1-접속-정보)에 있습니다.

<br>

## 🧰 명령어

`Src/Back/` 폴더에서 실행합니다.

| 명령어 | 설명 |
|---|---|
| `npm run start:dev` | 개발 서버 실행 (저장하면 자동 재시작) |
| `npm run build` | `dist/`로 빌드 |
| `npm run start:prod` | 빌드 결과(`dist/main`) 실행 |
| `npm run seed` | 약관·앱 버전 기본 데이터 넣기 |
| `npm run typecheck` | TypeScript 타입 검사 |
| `npm test` | 단위 테스트 (`src/**/*.spec.ts`) |
| `npm run test:e2e` | e2e 테스트 (`test/*.e2e-spec.ts`, DB 필요) |
| `npm run migration:generate -- src/database/migrations/<이름>` | 엔티티 변경으로 마이그레이션 파일 만들기 |
| `npm run migration:run` | 아직 적용 안 된 마이그레이션 적용 |
| `npm run migration:revert` | 마지막 마이그레이션 되돌리기 |
| `npm run migration:show` | 마이그레이션 적용 상태 보기 |

> PR을 올리기 전에 `npm run typecheck && npm test && npm run test:e2e`를 한 번 돌려 주세요.

### e2e 테스트

e2e는 개발 DB(`malssiat`)를 건드리지 않도록 **별도 DB `malssiat_test`**를 씁니다. 처음 한 번 만들어 둡니다.

```bash
docker exec malssiat-postgres createdb -U malssiat malssiat_test
```

- 로컬 `.env`에 진짜 AI 키가 있어도 e2e는 외부 AI를 부르지 않습니다. 가짜 서버로만 검증합니다.
- 마이그레이션 경로까지 검증하려면 `TEST_DB_SYNCHRONIZE=false TEST_MIGRATIONS_RUN=true npm run test:e2e`로 실행합니다.

### DB 스키마를 바꿀 때

1. `src/database/entities/`의 엔티티를 고칩니다.
2. `npm run migration:generate -- src/database/migrations/<변경이름>`으로 마이그레이션을 만듭니다.
3. 만들어진 파일을 열어 의도한 변경만 들어 있는지 확인하고, 엔티티와 같이 커밋합니다.

> 운영 서버는 `DB_SYNCHRONIZE=false`, `DB_MIGRATIONS_RUN=true`라서 **마이그레이션 파일이 없으면 스키마가 바뀌지 않습니다.**

### 의존성을 바꿀 때

`package.json`을 바꾸면 lockfile을 Docker의 npm으로 다시 만듭니다. PC마다 npm 버전이 달라 서버 빌드가 깨진 적이 있어서입니다(#64).

```bash
bash Src/Back/scripts/update-lockfile.sh   # Docker 필요. Windows는 Git Bash에서 실행
```

<br>

## 📁 폴더 구조

```
Src/Back/
├── src/
│   ├── main.ts                 # 서버 시작점 (개발 환경에서만 Swagger)
│   ├── app.module.ts           # 모듈 조립
│   ├── app.setup.ts            # /v1 접두사, 검증 파이프, 보안 헤더, 에러 필터 (e2e와 공용)
│   ├── config/                 # 환경변수 읽기
│   ├── common/                 # 공용 가드·데코레이터·에러 코드·로그 마스킹·유틸
│   ├── database/
│   │   ├── entities/           # TypeORM 엔티티 (users, terms, refresh_tokens, model_releases ...)
│   │   ├── migrations/         # 스키마 변경 이력
│   │   ├── seeds/seed.ts       # 기본 데이터
│   │   └── data-source.ts      # 마이그레이션 CLI용 연결 설정
│   └── modules/
│       ├── auth/               # 가입, 로그인, 토큰 갱신, 아이디·비밀번호 찾기
│       ├── users/              # 내 정보 조회·수정, 비밀번호 변경, 탈퇴
│       ├── terms/              # 약관 목록, 재동의
│       ├── models/             # 최신 온디바이스 모델 정보와 다운로드 URL
│       ├── app-version/        # 앱 버전 확인, 강제 업데이트 여부
│       ├── ai/                 # 마스킹된 메시지 → 요약·답장 후보 (OpenRouter / Claude)
│       └── mail/               # SMTP 메일 발송
├── test/                       # e2e 테스트
├── scripts/
│   ├── deploy.sh               # 운영 서버 배포
│   └── update-lockfile.sh      # lockfile 다시 만들기
├── docker-compose.yml          # postgres (기본) + backend·caddy (--profile app)
├── Dockerfile                  # 운영 이미지 (Node 22 alpine, 멀티스테이지)
├── Caddyfile                   # HTTPS 리버스 프록시
└── .env.example                # 환경변수 예시
```

<br>

## 🔌 API

모든 경로는 `/v1` 아래에 있고, 인증이 필요한 요청에는 `Authorization: Bearer <accessToken>`을 붙입니다.

| 영역 | 주요 경로 |
|---|---|
| 앱 버전 | `GET /app/version` |
| 약관 | `GET /terms`, `POST /users/me/terms-agreements` |
| 인증 | `POST /auth/signup`, `/auth/login`, `/auth/refresh`, `/auth/logout` |
| 계정 찾기 | `POST /auth/username/find`, `/auth/password/forgot`, `/auth/password/reset` |
| 내 정보 | `GET·PATCH·DELETE /users/me`, `PATCH /users/me/password` |
| 모델 | `GET /models/latest` |
| AI 답장 | `POST /ai/reply` |

요청·응답 형식, 에러 코드, 프론트 연동 방법은 아래 문서에 있습니다.

| 문서 | 내용 |
|---|---|
| [API 목록](../../Doc/API_목록.md) | 전체 엔드포인트, 인증 방식, 공통 에러 형식 |
| [AI 답장 API 명세](../../Doc/AI_답장_API_명세.md) | `/ai/reply` 요청·응답과 마스킹 규칙 |
| [연동 가이드 (curl)](../../Doc/연동_가이드_curl.md) | curl로 직접 호출해 보는 예시 |
| [명세·구현 대조](../../Doc/명세_구현_대조.md) | 명세서와 실제 구현의 차이 |

<br>

## 🚢 배포

운영 서버(Azure VM)에서는 `postgres`, `backend`, `caddy`(HTTPS) 세 컨테이너로 돌아갑니다. 백엔드(5010)와 DB(5432)는 외부에 열지 않고, 외부 요청은 caddy(80/443)로만 들어옵니다.

```bash
bash Src/Back/scripts/deploy.sh
```

사전 점검 → 팀 레포 `main` 받기 → 이미지 빌드 → 컨테이너 교체 → 상태 확인 순서로 진행합니다. 빌드가 실패하면 그 자리에서 멈추고, 돌고 있는 서비스는 이전 버전 그대로 유지됩니다.

처음 서버를 세팅할 때 할 일, 운영 환경변수, 배포 전 확인 목록은 [배포 체크리스트](../../Doc/배포_체크리스트.md)에 있습니다.

<br>

## 🔒 개인정보 원칙

- 요청 본문에 DTO에 없는 필드(예: 메시지 원문)가 오면 **400으로 거부하고 저장하지 않습니다.**
- `/ai/reply`는 받은 텍스트를 DB에도 로그에도 남기지 않습니다. 로그는 마스킹 유틸을 거칩니다.
- 주 AI 통로(OpenRouter)는 데이터를 보관하지 않는(ZDR) 엔드포인트만 씁니다. 보조 통로(Claude API)는 팀 내부 테스트용입니다.
- 사용자별 AI 호출 한도(분당·하루)와 IP 기준 요청 제한이 걸려 있습니다.

<br>

## 🤝 협업 규칙

[CONTRIBUTING.md](../../CONTRIBUTING.md)를 따릅니다.

- **커밋:** `[feat] #12 로그인 API 구현`
- **브랜치:** `feat/#12-login-api`
- **Type:** `feat` · `fix` · `docs` · `style` · `refactor` · `chore`
- PR은 [템플릿](../../.github/PULL_REQUEST_TEMPLATE.md)에 맞춰 작성하고, 스키마를 바꿨다면 마이그레이션 파일을 같이 올려 주세요.

<br>

## 🛠 문제 해결

<details>
<summary><code>ECONNREFUSED 127.0.0.1:5432</code></summary>

DB가 꺼져 있습니다. `docker compose up -d`로 켜고 `docker compose ps`에서 `malssiat-postgres`가 `healthy`인지 확인하세요. Docker Desktop이 실행 중이어야 합니다.
</details>

<details>
<summary><code>password authentication failed for user "malssiat"</code></summary>

DB 볼륨을 처음 만들 때의 비밀번호가 그대로 남아 있습니다. `.env`의 `DB_PASSWORD`를 나중에 바꿔도 기존 볼륨에는 반영되지 않습니다. 로컬 데이터를 지워도 된다면 `docker compose down -v`로 볼륨을 지우고 다시 `docker compose up -d`를 실행하세요.
</details>

<details>
<summary><code>/v1/ai/reply</code>가 503을 응답해요</summary>

AI 통로 설정이 비어 있습니다. `AI_PROVIDER`가 비어 있거나 `openrouter`면 `OPENROUTER_API_KEY`와 `AI_MODEL`을, `anthropic`이면 `ANTHROPIC_API_KEY`와 `ANTHROPIC_MODEL`을 채워야 합니다. 그 밖의 값(오타)이어도 503입니다.
</details>

<details>
<summary>e2e 테스트가 <code>database "malssiat_test" does not exist</code>로 실패해요</summary>

테스트용 DB를 아직 만들지 않았습니다. [e2e 테스트](#e2e-테스트)의 `createdb` 명령을 실행하세요.
</details>

<details>
<summary>서버 빌드에서 <code>npm ci</code>가 lockfile 오류로 실패해요</summary>

PC의 npm 버전으로 `package-lock.json`을 만들면 서버와 형식이 달라질 수 있습니다. [의존성을 바꿀 때](#의존성을-바꿀-때)의 `update-lockfile.sh`로 다시 만드세요.
</details>
