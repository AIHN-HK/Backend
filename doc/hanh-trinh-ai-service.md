# Trắc nghiệm 5 mốc, một bài cho mỗi học sinh, chat và Hành trình qua AI-Service

Nhánh `feat/hanh-trinh-ai-service` (2026-12-17). Tài liệu này mô tả phần Backend đổi để nối với agent đồng hành mới của AI-Service: cái gì đổi, vì sao, mã lỗi trả về, cách chạy thử.

Đường dẫn code tính từ `src/modules/`.

## Tóm tắt

| Phần | Trước | Sau |
|---|---|---|
| Trả lời trắc nghiệm | Có / Không | 5 mốc 0–4, thêm "Không rõ" (`null`, không tính) |
| Điểm mỗi nhóm | Số câu chọn Có (0–6) | Phần trăm 0–100 |
| Số bài mỗi học sinh | Không giới hạn | **1 bài.** Muốn làm lại thì học sinh bấm "Làm lại từ đầu" để xóa sạch |
| Khách làm trắc nghiệm | Có (`/guest-assessment`) | **Bỏ**. Phải đăng nhập |
| Cuộc chat | Nhiều cuộc, mỗi cuộc gắn một bài test | **Một khung chat** cho mỗi học sinh |
| Tin nhắn | Lưu ở Postgres (`ChatMessage`), gửi lại `history` cho AI | AI-Service lưu (Mongo). Backend không lưu, không gửi `history` |
| Frame gửi AI | Không có `user_id`, có `career_context` | Có `user_id`, `profile_json: {}`, `test_json` thêm `max_score: 100` |
| Trang Hành trình | Chưa có | `/api/v1/journey/...` chuyển tiếp sang AI-Service |

## 1. Chấm điểm 5 mốc

`assessment/domain/score-calculator.service.ts`, `answer/answer.service.ts`.

| Lựa chọn | `value` |
|---|---|
| Rất không thích | `0` |
| Không thích | `1` |
| Bình thường | `2` |
| Thích | `3` |
| Rất thích | `4` |
| Không rõ | `null` |

- **Điểm nhóm** = `round(tổng điểm / (số câu đã trả lời × 4) × 100)`. Câu "Không rõ" không tính vào cả tử lẫn mẫu. Nhóm toàn "Không rõ" thì điểm là 0.
  - Ví dụ: nhóm S có 6 câu, 1 câu "Không rõ", 5 câu "Rất thích" → 20 / (5 × 4) × 100 = **100**.
- **Xếp hạng:** điểm giảm dần; hòa thì theo `priorityOrder` của bài (thứ tự admin cấu hình). Ba nhóm đầu là `topCode`.
- **Nộp bài:** `POST /api/v1/answer/submit`

  ```json
  { "attemptId": 12, "answers": [{ "questionId": 1, "value": 3 }, { "questionId": 2, "value": null }] }
  ```

  - Phải đủ số câu của bài, không trùng câu. `value` khác 0–4 và `null` thì 400 `Validation failed`.
  - Tất cả `null` → 400 `ALL_ANSWERS_UNKNOWN`.
  - Trả về `{attemptId, score: {R, I, A, S, E, C}, maxScore: 100, topCode}`.
  - Route cũ `submit-v2` (`check` true/false) **đã bỏ**.
- **Snapshot** của bài lưu `scale: "likert5"`, `maxScore: 100`, `answered` (số câu đã trả lời mỗi nhóm), và `questions[].answerValue` là 0–4 hoặc `null`.
- **Trường hợp đặc biệt** (`assessment/domain/analyze-riasec.ts`, theo phần trăm):
  - `ALL_HIGH`: mọi nhóm ≥ 2/3 (≥ 67);
  - `ALL_LOW`: mọi nhóm ≤ 1/3 (≤ 33);
  - `OPPOSITE`: 2 nhóm đầu của `topCode` là cặp đối lập (R–S, I–E, A–C);
  - còn lại `NORMAL`.

  Ngưỡng khớp `special_case` bên AI-Service (`app/services/knowledge/holland.py`, đọc `max_score`).
- Bộ đề giữ **36 câu** (6 câu mỗi nhóm). Cả 36 câu đều nằm trong file 50 câu của nghiệp vụ (`Câu hỏi.xlsx`).
- Migration `20261217000000_likert_chat_per_student`: `Answer.answerValue` cho phép `null`. Cột `Result.score*` vẫn là `Int`, nay lưu phần trăm.

## 2. Mỗi học sinh một bài, nút "Làm lại từ đầu"

`test-session/`, `answer/answer.repository.ts`, `attempt/attempt.repository.ts`.

- `POST /api/v1/test-session` (transaction `Serializable`):
  - đã có bài hoàn thành → **409 `ASSESSMENT_ALREADY_COMPLETED`**;
  - đang có bài nháp → trả lại bài nháp đó (làm tiếp);
  - chưa có gì → tạo bài mới.
- Nộp bài cũng kiểm luật này trong transaction: học sinh đã có bài hoàn thành khác thì 409 (chặn hai bài nháp nộp cùng lúc). Xung đột transaction (Prisma `P2034`) cũng trả 409.
- `attempts.latestCompleted(userId)`: bài hoàn thành gần nhất (có `finishAt` và `Result`). Chat, Hành trình và context gửi AI đều dùng hàm này.
- **`DELETE /api/v1/test-session/mine`**, học sinh tự gọi:
  1. Nếu đã cấu hình `AI_HTTP_URL`: gọi AI `DELETE /api/v1/journey/user-{id}` để xóa hành trình và toàn bộ tin nhắn **trước**.
     - AI trả 423 (đang có lượt chat) → **423 `CHAT_IN_PROGRESS`**;
     - AI lỗi hoặc không phản hồi → **503 `AI_UNAVAILABLE`**;
     - cả hai trường hợp: **chưa xóa gì** ở Postgres, học sinh bấm lại được.
  2. Một transaction xóa của học sinh: `ChatSession` (tin nhắn cũ xóa theo cascade), `RecommendationRun`, `GuestAssessmentClaim`, `Answer`, `Result`, `SnapShot`, `Attempt`.
  - Trả `{attemptsRemoved: n}`. Dữ liệu module Career (hồ sơ kỹ năng, mục tiêu) không đụng tới.
  - Route khai báo trước `DELETE /test-session/:id` của admin.
- **Xóa tài khoản** (`users/users.service.ts`): cũng xóa dữ liệu ở AI-Service trước; AI lỗi thì 503, chưa xóa gì.
- **Bỏ luồng khách:** xóa module `guest-assessment/`, `test/guest-assessment-live-smoke.ts`, script `test:guest:browser`. Bảng `GuestAssessmentClaim` giữ nguyên.

## 3. Chat

`chat/`.

### Frame gửi AI-Service
Mỗi lượt vẫn mở một WebSocket mới tới `{AI_WS_URL}/ws/chat/{sessionId}` (contract cũ giữ nguyên: chỉ nhận `start`, `token`, `end`, `error`; 30 s im lặng, 120 s cả lượt).

```json
{
  "sessionId": 5,
  "user_id": 42,
  "message": "…",
  "profile_json": {},
  "test_json": {
    "ranked": [{ "type": "S", "score": 100, "rank": 1 }, "…"],
    "scores": { "R": 0, "I": 50, "A": 75, "S": 100, "E": 75, "C": 25 },
    "top3": ["S", "A", "E"],
    "top_code": "SAE",
    "max_score": 100
  }
}
```

- `user_id` để AI-Service gom hành trình và lịch sử theo học sinh (`user-{id}`), không theo cuộc chat.
- Bỏ `history` (AI tự đọc lịch sử trong Mongo) và `career_context` (agent không dùng).
- `test_json` lấy từ bài hoàn thành của học sinh (`chat-context.builder.ts`). Chưa có bài → 403 `ASSESSMENT_REQUIRED`.

### Một khung chat cho mỗi học sinh
- `chat.gateway.ts` `handleConnection`:
  - chưa có bài hoàn thành → gửi `error` `{code: "ASSESSMENT_REQUIRED"}` rồi ngắt;
  - có bài → `openStudentSession`: dùng lại `ChatSession` mới nhất của học sinh (đặt `ACTIVE`, cập nhật `socketId`), chưa có thì tạo mới với `attemptId = null`. Mọi lần kết nối nhận cùng `sessionId`.
- Migration: `ChatSession.attemptId` cho phép `null`, khóa ngoại đổi sang `ON DELETE SET NULL`.
- Bỏ event `send_message`, `DELETE /chat/sessions/:id`, job xóa phiên chat sau 180 ngày (`CHAT_RETENTION_DAYS`).
- Token rỗng (AI gửi mỗi 10 s khi agent gọi tool) **vẫn chuyển lên Frontend**: Frontend dùng nó để đặt lại bộ đếm 35 giây, và không vẽ token rỗng.

### Lịch sử
- Backend **không ghi** `ChatMessage` nữa. Bảng còn đó, chưa xóa.
- Trang mới đọc `GET /api/v1/journey/messages` (mục 4).
- **Lớp tương thích tạm** cho Frontend hiện tại:
  - `GET /api/v1/chat/sessions`: đúng 1 phiên;
  - `GET /api/v1/chat/sessions/:id/messages`: 200 tin mới nhất lấy từ AI, đổi về hình dạng cũ `{id (số thứ tự), sessionId, role: user | assistant, content, createdAt (ISO, có Z)}`, không có cursor.

  Frontend chuyển xong thì bỏ hai route này.

## 4. Trung chuyển Hành trình `/api/v1/journey`

`journey/`.

- `JourneyClient` gọi `{AI_HTTP_URL}/api/v1/journey/user-{userId}{path}` bằng `fetch`, header `x-internal-key: INTERNAL_API_KEY`, quá `AI_HTTP_TIMEOUT_MS` (mặc định 10 s) thì hủy.
- `userId` lấy từ JWT. Client không bao giờ gửi khóa học sinh.
- Chưa có bài hoàn thành → 403 `ASSESSMENT_REQUIRED` (`JourneyService.forStudent`).
- Dữ liệu trả về bọc như mọi API Backend (`{status, data, message}`).

| Method | Đường dẫn (sau `/api/v1/journey`) | Body |
|---|---|---|
| GET | `/` | — |
| GET | `/sessions` | — |
| GET | `/messages?limit=&before=&session_no=` | — (`limit` 1–200, `before` ISO) |
| POST | `/slots/:slot` | `{revision, text}` |
| PATCH | `/slots/:slot/:itemId` | `{revision, text}` |
| DELETE | `/slots/:slot/:itemId?revision=` | — |
| POST | `/basket` | `{revision, name}` |
| DELETE | `/basket/:name?revision=` | — |
| PUT | `/basket/:name/form` hoặc `/basket/:name/reason` | `{revision, …}` |
| PUT | `/forms/schools`, `/forms/experience`, `/forms/plan` | `{revision, form}` |
| PUT | `/decision` | `{revision, nghe, truong, ly_do}` |
| PATCH | `/appointments/:id` | `{revision, done}` |

Body phải là object JSON; Backend không đọc nội dung, AI-Service kiểm. Schema đầy đủ ở AI-Service (`app/schemas/journey.py`, Swagger `/docs`).

**Mã lỗi:**

| AI-Service trả | Backend trả | `code` |
|---|---|---|
| 404 | 404 | `JOURNEY_NOT_FOUND` |
| 409 (revision cũ) | 409 | `JOURNEY_CONFLICT` |
| 422 | 422 | `JOURNEY_INVALID`. `detail` dạng chuỗi vào `message`, dạng khác vào `errors` |
| 423 (đang có lượt chat) | 423 | `CHAT_IN_PROGRESS` |
| 401, 5xx, lỗi mạng, quá giờ | 503 | `AI_UNAVAILABLE` |
| (chưa đặt `AI_HTTP_URL`) | 503 | `AI_NOT_CONFIGURED` |

## 5. Cấu hình

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `AI_WS_URL` | — | Như cũ |
| `AI_HTTP_URL` | trống | Origin REST của AI-Service, ví dụ `http://chatbot_api:8000`. Trống thì Hành trình trả 503 và nút "Làm lại từ đầu" chỉ xóa Postgres |
| `AI_HTTP_TIMEOUT_MS` | 10000 | |
| `INTERNAL_API_KEY` | trống | Phải trùng `INTERNAL_API_KEY` của AI-Service. **Bắt buộc** khi `NODE_ENV=production` và có `AI_HTTP_URL` |

Bỏ `CHAT_RETENTION_DAYS`.

## 6. Kiểm thử

- `pnpm run check`: 41 suite, **331 test** pass (trước thay đổi 310), build thành công.
- Spec mới hoặc viết lại: `assessment/domain/assessment.spec.ts`, `answer/answer.spec.ts`, `test-session/test-session.service.spec.ts`, `journey/journey.spec.ts`, các spec của `chat/`, `users/users.service.spec.ts`.
- `test/backend-fixes-live-smoke.ts`, `test/app.e2e-spec.ts`, `test/career.e2e-spec.ts`, `scripts/create-student-and-take-test.ts` đã dùng body 5 mốc.

### Chạy thật với AI-Service (2026-12-17)
AI-Service chạy bằng compose trong WSL (`chatbot_api`, mạng `chatbot-service_chatbot_network`). Backend chạy bằng `docker-compose.yml` của repo, thêm một file override nối service `app` vào mạng đó, đặt `AI_WS_URL=ws://chatbot_api:8000`, `AI_HTTP_URL=http://chatbot_api:8000`:

```yaml
services:
  app:
    networks: [default, ai]
networks:
  ai:
    name: chatbot-service_chatbot_network
    external: true
```

Các bước đã kiểm và đều đạt:
1. Chưa làm test: `GET /journey` 403, socket chat bị từ chối với `ASSESSMENT_REQUIRED`.
2. Bấm tạo bài 2 lần: cùng một bài nháp. Nộp 5 mốc: điểm % đúng như tính tay. Tạo bài lần 3: 409.
3. `GET /journey` qua Backend trả hành trình của `user-{id}`.
4. Hai lần kết nối socket: cùng `sessionId`. Một lượt chat thật hoàn tất; AI lưu tin nhắn dưới `user-{id}`; route chat cũ trả đúng 2 tin với `role` user/assistant.
5. Sửa ô hồ sơ qua Backend: 201; gửi lại với `revision` cũ: 409 `JOURNEY_CONFLICT`.
6. `DELETE /test-session/mine`: Postgres sạch, Mongo không còn tin nhắn, `revision` về 0; `/journey` lại khóa; tạo bài mới được.

### Độ trễ (cùng máy, Docker trong WSL)

| Việc | Thẳng AI-Service | Qua Backend |
|---|---|---|
| `GET /journey` (30 lần, trung vị) | 5 ms | 11 ms |
| `GET /journey/messages?limit=30` | 4 ms | 10 ms |
| Tải 36 câu / nộp bài | — | 21 ms / 42 ms |
| Chat: kết nối | 9 ms | 21 ms |
| Chat: tới chữ đầu tiên | 2,4–4,9 s | 2,4–4,7 s |
| Chat: cả lượt | 3,9–6,0 s | 3,6–5,9 s |

Backend cộng thêm khoảng 6 ms mỗi request REST và vài chục ms mỗi lượt chat. Thời gian chờ chữ đầu do AI-Service gọi OpenAI. Chưa đo tải đồng thời và lượt có gọi tool tra cứu.

## 7. Còn lại

- **Frontend phải đổi** trước hoặc cùng lúc merge: màn làm bài 6 lựa chọn, body `value`; `result.model.ts` đang báo lỗi khi `answerValue` khác 0/1; nút "Làm lại từ đầu"; một khung chat đọc `/journey/messages`. Chi tiết cho bạn FE: `Workspace/FE-HANDOFF.md`.
- DB đã có bài theo thang Có/Không: điểm cũ không theo %. Môi trường dev thì xóa rồi seed lại.
- `prisma/seed-demo.ts` vẫn tạo hội thoại mẫu trong `ChatMessage`; route chat cũ giờ đọc từ AI nên không thấy các tin này.
- Bỏ lớp tương thích chat và bảng `ChatMessage` khi Frontend đã chuyển.
- Gỡ các phần bị trang Hành trình thay (gợi ý nghề, hồ sơ kỹ năng, lộ trình) khi Frontend gỡ trang.
