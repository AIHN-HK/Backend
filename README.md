# AIHN Backend API

API NestJS phục vụ Web tư vấn hướng nghiệp AIHN. PostgreSQL lưu tài khoản, bài Holland, danh mục nghề, lượt gợi ý, lộ trình và phiên chat. Redis phục vụ khóa phân tán và Bull dùng cho hàng đợi chat. Socket.IO truyền trạng thái xử lý và token phản hồi tới Frontend.

Backend là client duy nhất của AI-Service: mỗi lượt chat mở WebSocket sang AI, còn trang **Hành trình hướng nghiệp** và lịch sử chat được đọc, sửa qua REST nội bộ của AI (AI-Service lưu trong MongoDB). Chi tiết: [Trắc nghiệm 5 mốc, chat và Hành trình qua AI-Service](doc/hanh-trinh-ai-service.md).

## Yêu cầu

- Node.js 24, pnpm 10.33.2.
- PostgreSQL 16 và Redis 7 cho môi trường cục bộ.
- Docker và Docker Compose nếu dùng bộ dịch vụ đi kèm.
- SMTP hoặc Mailpit để thử OTP. AI-Service chỉ cần cho chat và trang Hành trình (xem [Chạy cùng AI-Service](#chạy-cùng-ai-service)).

## Chạy với Docker Compose

Chạy từ thư mục Backend. Nếu chưa có `.env`, tạo từ cấu hình mẫu.

```sh
cp -n .env.example .env
```

Đặt `JWT_ACCESS_SECRET` và `JWT_REFRESH_SECRET` thành hai chuỗi ngẫu nhiên khác nhau. Cấu hình mẫu đã dùng Mailpit và `NODE_ENV=development`. Nếu dùng `.env` có sẵn, để thử OTP qua Mailpit hãy đặt `MAIL_HOST=mailpit`, `MAIL_PORT=1025`, `MAIL_FROM=no-reply@aihn.test` và để trống `MAIL_USER`, `MAIL_PASS`.

```sh
docker compose --profile local-mail up -d --build --wait
curl -fsS http://127.0.0.1:3000/api/v1/health/ready
```

Container `setup` chạy migration và khởi tạo bộ đề, dữ liệu nghề nếu các bảng tương ứng còn trống. API chỉ khởi động sau khi setup thành công. `--wait` chờ API qua readiness. API mặc định ở <http://127.0.0.1:3000>, hộp thư Mailpit ở <http://127.0.0.1:8025>. Nếu khởi động lỗi, xem `docker compose logs setup app`.

Có thể đổi các cổng máy chủ qua `API_HOST_PORT`, `POSTGRES_HOST_PORT`, `MAILPIT_SMTP_PORT` và `MAILPIT_UI_PORT`. Khi đổi cổng API, cập nhật `VITE_API_ORIGIN` trong Frontend. API mặc định bind loopback để dùng cục bộ hoặc qua Quick Tunnel. `API_BIND_ADDRESS` đổi địa chỉ bind khi cần. Dừng stack cùng Mailpit bằng `docker compose --profile local-mail down`. PostgreSQL và ảnh nằm trong các volume được giữ lại.

Để thêm tài khoản và dữ liệu demo vào DB thử riêng, đặt `SEED_DEMO_PASSWORD` trong `.env` rồi chạy `docker compose run --rm setup pnpm exec prisma db seed -- --demo` sau khi setup xong. Nếu chủ động cần bổ sung bản ghi tham chiếu cho DB đã có dữ liệu, chạy `docker compose run --rm setup pnpm exec prisma db seed`.

## Chạy trực tiếp trên máy

Khởi động PostgreSQL và Redis trên máy rồi tạo cơ sở dữ liệu dev riêng. Sửa `DATABASE_URL`, `REDIS_HOST`, `REDIS_PORT` và các secret trong `.env` theo dịch vụ thực tế. `.env.example` dùng DB `aihn_dev`. Nếu dùng PostgreSQL từ Compose, DB do Compose tạo tên `backend_api`. Redis trong Compose không publish cổng ra máy chủ.

```sh
pnpm install --frozen-lockfile
cp -n .env.example .env
pnpm run setup:dev
pnpm run start:dev
```

`setup:dev` sinh Prisma Client, áp migration và seed dữ liệu tham chiếu. Nếu dùng Mailpit trên máy, thay lệnh chạy API bằng `pnpm run start:dev:mailpit` sau khi khởi động hộp thư. Có thể mở riêng hộp thư bằng `docker compose up -d mailpit`.

## Chạy cùng AI-Service

Đặt trong `.env`:

- `AI_WS_URL`: origin WebSocket của AI-Service nhìn từ Backend, ví dụ `ws://127.0.0.1:8000`;
- `AI_HTTP_URL`: origin REST của cùng service, ví dụ `http://127.0.0.1:8000`;
- `INTERNAL_API_KEY`: trùng khóa bên AI-Service. Bắt buộc khi `NODE_ENV=production`.

Nếu AI-Service chạy bằng compose riêng (container `chatbot_api`), nối service `app` của Backend vào mạng của nó bằng file override `docker-compose.ai.yml` (tự tạo, nội dung dưới đây), rồi đặt `AI_WS_URL=ws://chatbot_api:8000`, `AI_HTTP_URL=http://chatbot_api:8000`:

```yaml
services:
  app:
    networks: [default, ai]
networks:
  ai:
    name: chatbot-service_chatbot_network
    external: true
```

```sh
docker compose -f docker-compose.yml -f docker-compose.ai.yml up -d --build --wait
```

Thiếu `AI_HTTP_URL` thì các API `/journey` trả 503 `AI_NOT_CONFIGURED`, và "Làm lại từ đầu" chỉ xóa dữ liệu ở Postgres.

## Dữ liệu và tài khoản thử

- Seed tham chiếu dùng dữ liệu trong repo. Bộ Holland có 36 câu, mỗi nhóm RIASEC có 6 câu. Mỗi câu trả lời theo 5 mốc (0 Rất không thích … 4 Rất thích) hoặc "Không rõ"; điểm mỗi nhóm là phần trăm 0–100. Danh mục O\*NET 31.0 gồm 923 nghề và 35 kỹ năng. Nghề được tạo mới dùng tên và mô tả tiếng Việt đối chiếu từ DB AIHN theo mã O\*NET. [Manifest](data/career-manifest.json) · [Bản dịch của seed](data/career-localization.vi.json)
- Với DB demo riêng, đặt `SEED_DEMO_PASSWORD` trong `.env` rồi chạy `pnpm run setup:demo`. Tài khoản là `student.demo@aihn.test` và `admin.demo@aihn.test`. Dữ liệu mẫu gồm kết quả Holland (thang 5 mốc), gợi ý và lộ trình gắn nhãn demo. Hội thoại mẫu còn ghi vào bảng `ChatMessage` cũ nên không hiện trong chat (lịch sử chat nay đọc từ AI-Service). Seed demo bị chặn khi `NODE_ENV=production`.
- Để cấp tài khoản quản trị riêng ở môi trường đã migrate, đặt `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_FULLNAME`, `BOOTSTRAP_ADMIN_YOB` rồi chạy `pnpm run admin:bootstrap`.
- Với DB đã migrate, dùng `pnpm run seed:dev` hoặc `pnpm run seed:demo` để chạy lại seed tương ứng. Seed tham chiếu bổ sung bản ghi thiếu và giữ nội dung quản trị viên đã chỉnh sửa.

## Dùng API

```sh
curl -fsS http://127.0.0.1:3000/api/v1/health
curl -fsS http://127.0.0.1:3000/api/v1/health/ready
curl -fsS http://127.0.0.1:3000/api/v1/careers
```

Swagger tại <http://127.0.0.1:3000/api/docs> và Scalar tại <http://127.0.0.1:3000/api/reference>. Các API được bảo vệ nhận `Authorization: Bearer <access_token>`. Khi làm mới phiên, gửi refresh token tới `POST /api/v1/auth/refresh`.

| Nghiệp vụ | API hoặc kênh chính |
|---|---|
| Tài khoản và hồ sơ | `/api/v1/auth/*`, `/api/v1/users/me`, `/api/v1/users/me/avatar` |
| Trắc nghiệm (phải đăng nhập, mỗi học sinh 1 bài) | `POST /api/v1/test-session` (409 nếu đã có kết quả), `POST /api/v1/answer/submit` (`{attemptId, answers: [{questionId, value: 0..4 \| null}]}`), `/api/v1/result/:attemptId` |
| Làm lại từ đầu | `DELETE /api/v1/test-session/mine`: xóa bài làm, Hành trình và lịch sử chat |
| Hành trình hướng nghiệp | `/api/v1/journey/*`, chuyển tiếp sang AI-Service. Phải có kết quả trắc nghiệm |
| Nghề và lộ trình | `/api/v1/careers`, `/api/v1/career/recommendations`, `/api/v1/career/goals` |
| Chat | Socket.IO cho hỏi, dừng và stream; mỗi học sinh một khung chat. Lịch sử: `GET /api/v1/journey/messages` (phân trang bằng `before`). `/api/v1/chat/sessions*` giữ tạm cho Frontend cũ |
| Quản trị | `/api/v1/admin/*` và các thao tác Holland yêu cầu vai trò `ADMIN` |

Lượt gợi ý mới xếp tối đa 10 nghề theo độ tương đồng RIASEC. Khoảng cách kỹ năng dùng để giải thích và lập nhiệm vụ. Tên và mô tả tiếng Việt trong seed dựa trên dữ liệu tham chiếu nghề O\*NET của Hoa Kỳ.

## Cấu hình thường dùng

| Biến | Mục đích |
|---|---|
| `DATABASE_URL` | PostgreSQL của đúng môi trường |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Secret ký JWT. Production cần mỗi chuỗi ít nhất 32 ký tự và hai chuỗi khác nhau |
| `OTP_HASH_SECRET` | Secret riêng để băm OTP. Nếu bỏ trống, dùng access secret |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` | Redis cho API, khóa và hàng đợi Bull |
| `MAIL_*`, `SENDGRID_API_KEY` | SMTP khi chạy dev, SendGrid trong production |
| `AI_WS_URL` | Origin WebSocket của AI-Service nhìn từ Backend, ví dụ `ws://127.0.0.1:8000` khi cả hai chạy trên máy |
| `AI_HTTP_URL`, `AI_HTTP_TIMEOUT_MS` | Origin REST của AI-Service cho Hành trình và lịch sử chat; thời gian chờ (mặc định 10 000 ms) |
| `INTERNAL_API_KEY` | Khóa gửi kèm header `X-Internal-Key`, trùng khóa bên AI-Service. Bắt buộc ở production khi có `AI_HTTP_URL` |
| `CORS_ORIGINS`, `TRUST_PROXY_HOPS` | Origin Frontend được phép và số proxy tin cậy |
| `CAREER_IMAGE_DIRECTORY` | Thư mục ảnh nghề. Mặc định `storage/career-images` |

Ứng dụng lưu ảnh đại diện trong `storage/avatars`. Khi chạy container, mount `/app/storage` bền vững và cấp quyền ghi cho UID 1001. Sao lưu ảnh nghề cùng PostgreSQL để giữ liên kết tới ảnh đã lưu. Xem [cấu hình mẫu](.env.example) và [schema kiểm tra cấu hình](src/core/config/config.validation.ts).

## Kiểm thử và triển khai

```sh
pnpm run check
pnpm run test:e2e
bash test/deploy-vps.test.sh
```

`check` chạy typecheck, lint, kiểm tra kiến trúc, unit test và build. `test:e2e` cần PostgreSQL local với quyền `CREATEDB` và `redis-server`. Fixture tạo database UUID và Redis riêng. Lệnh kiểm tra deploy dùng Docker giả lập.

Script triển khai Docker trên VPS (`.github/scripts/deploy-vps.sh`) dùng digest của image, chạy migrate kèm `--init` cho DB mới, xác minh revision qua `/health/ready` và kiểm tra dữ liệu bộ đề/nghề. Đặt `PUBLIC_API_ORIGIN` để kiểm tra thêm qua proxy HTTPS. Sau khi đã thử migration, kiểm tra tương thích DB trước khi khởi động image cũ. Key nhà cung cấp AI được cấu hình tại bridge.

Mã nguồn tổ chức trong `src/core/` và `src/modules/`. Schema và migration nằm ở `prisma/`. Dữ liệu tham chiếu nằm ở `data/`.

Tài liệu: [Trắc nghiệm 5 mốc, chat và Hành trình qua AI-Service](doc/hanh-trinh-ai-service.md) · [Schema DB](doc/docx.md)
