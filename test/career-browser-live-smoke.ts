/** Real React -> NestJS -> PostgreSQL/Redis/Bull; only provider text is a local protocol fixture. */
import 'dotenv/config';
import assert = require('node:assert/strict');
import { spawn, spawnSync, ChildProcess } from 'node:child_process';
import { createWriteStream, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import bcrypt = require('bcrypt');
import WebSocket = require('ws');
import { LocalBackendFixture } from './support/local-backend-fixture';
import { importCareerData } from '../scripts/import-career-data';
import { codes } from '../src/modules/career/domain/scoring';

async function freePort() {
  const server = createServer();
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  await new Promise<void>((r) => server.close(() => r()));
  return port;
}
let stage = 'startup';
async function main() {
  const webOnly = process.argv.includes('--web-only');
  const frontend = resolve('../Frontend');
  const frontendRequire = createRequire(join(frontend, 'package.json'));
  const { chromium, expect } = frontendRequire('@playwright/test');
  const ai = webOnly
    ? undefined
    : new WebSocket.Server({ host: '127.0.0.1', port: 0 });
  if (ai) await new Promise<void>((r) => ai.once('listening', r));
  const wire: any[] = [];
  ai?.on('connection', (c) =>
    c.once('message', (raw) => {
      wire.push(JSON.parse(raw.toString()));
      c.send(JSON.stringify({ type: 'start' }));
      c.send(
        JSON.stringify({
          type: 'token',
          content: 'Local integrated browser protocol fixture answer.',
        }),
      );
      c.send(JSON.stringify({ type: 'end' }));
    }),
  );
  const port = await freePort(),
    origin = `http://127.0.0.1:${port}`;
  const fixture = new LocalBackendFixture(undefined, {
    CORS_ORIGINS: origin,
    ...(ai
      ? {
          AI_WS_URL: `ws://127.0.0.1:${(ai.address() as { port: number }).port}`,
        }
      : {}),
  });
  let preview: ChildProcess, browser: any;
  try {
    await fixture.start();
    await importCareerData(fixture.prisma);
    const owner = await fixture.prisma.user.create({
      data: {
        email: 'browser-career@example.test',
        fullname: 'Integrated browser fixture',
        password: await bcrypt.hash('Fixture-password-123', 10),
        yob: new Date('2009-11-30'),
      },
    });
    const adminAccount = await fixture.prisma.user.create({
      data: {
        email: 'browser-career-admin@example.test',
        fullname: 'Career editor fixture',
        role: 'ADMIN',
        password: owner.password,
        yob: new Date('2000-01-01'),
      },
    });
    await fixture.prisma.priority.createMany({
      data: codes.map((type, i) => ({ type, priority: i + 1 })),
    });
    for (const code of codes)
      await fixture.prisma.topCode.create({
        data: {
          code,
          title: `Fixture ${code}`,
          personality: [],
          strengths: [],
          weaknesses: [],
          careers: [],
        },
      });
    await fixture.prisma.question.createMany({
      data: codes.flatMap((type) =>
        Array.from({ length: 18 }, (_, i) => ({
          content: `Browser fixture ${type} ${i}`,
          type,
          dimension: 'INTEREST' as const,
        })),
      ),
    });
    const questions = await fixture.prisma.question.findMany({
      orderBy: { id: 'asc' },
    });
    const output = join(fixture.directory, 'web-dist');
    const built = spawnSync(
      'pnpm',
      ['exec', 'vite', 'build', '--outDir', output],
      {
        cwd: frontend,
        env: {
          ...process.env,
          VITE_API_ORIGIN: fixture.origin,
          VITE_SOCKET_ORIGIN: fixture.origin,
        },
        encoding: 'utf8',
        timeout: 90000,
      },
    );
    assert.equal(built.status, 0, 'Isolated React production build failed');
    const log = createWriteStream(join(fixture.directory, 'preview.log'));
    preview = spawn(
      'pnpm',
      [
        'exec',
        'vite',
        'preview',
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--outDir',
        output,
      ],
      { cwd: frontend, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    preview.stdout.pipe(log);
    preview.stderr.pipe(log);
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(origin)).status === 200) break;
      } catch {
        /* Starting preview. */
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    browser = await chromium.launch({ headless: true });
    const login = async (client: any, email: string) => {
      await client.goto(origin + '/login');
      await client.getByLabel('Email', { exact: true }).fill(email);
      await client
        .getByLabel('Mật khẩu', { exact: true })
        .fill('Fixture-password-123');
      await client
        .getByRole('button', { name: 'Đăng nhập', exact: true })
        .click();
      await expect(client).not.toHaveURL(/\/login(?:\?|$)/);
    };
    const admin = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    stage = 'admin-career-editor';
    await login(admin, adminAccount.email);
    await admin.goto(origin + '/admin/careers');
    await admin.getByRole('button', { name: 'Thêm nghề', exact: true }).click();
    await expect(
      admin.getByRole('heading', { name: 'Tạo nghề nháp' }),
    ).toBeFocused();
    await admin.keyboard.press('Tab');
    await expect(admin.getByLabel('Tên nghề', { exact: true })).toBeFocused();
    const title = 'Chuyên viên phân tích thử nghiệm';
    await admin.getByLabel('Tên nghề', { exact: true }).fill(title);
    await admin
      .getByLabel('Mô tả công việc', { exact: true })
      .fill('Phân tích dữ liệu để giải thích kết quả nghiên cứu.');
    await admin
      .getByLabel(/Công việc thường gặp/)
      .fill('Kiểm tra dữ liệu đầu vào\nTrình bày kết quả');
    await admin
      .getByLabel('Đào tạo và bằng cấp')
      .fill('Học theo dự án phân tích.');
    await admin
      .getByLabel('Tên và phiên bản nguồn')
      .fill('Biên tập nội bộ thử nghiệm');
    const isYes = (type: string, index: number) =>
      type === 'I' || index % 5 === 0;
    for (const code of codes) {
      const yes = questions.filter(
        (question, index) => question.type === code && isYes(code, index),
      ).length;
      await admin
        .getByLabel(new RegExp(`^${code} ·`))
        .fill(((yes / 18) * 7).toFixed(2));
    }
    await admin.getByLabel('Thêm kỹ năng').selectOption('2.B.3.e');
    await admin.getByLabel('Mức yêu cầu /5').fill('3');
    await admin.getByLabel('Tầm quan trọng /5').fill('4');
    for (const width of [390, 1440]) {
      await admin.setViewportSize({ width, height: 900 });
      assert.equal(
        await admin.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      await admin.evaluate(() => window.scrollTo(0, 0));
      await admin.screenshot({
        path: join(fixture.directory, `career-editor-${width}.png`),
        fullPage: true,
      });
    }
    await admin.getByRole('button', { name: 'Lưu nghề nháp' }).click();
    await expect(
      admin.getByRole('status').filter({ hasText: 'Đã tạo nghề nháp' }),
    ).toBeVisible();
    const created = await fixture.prisma.career.findFirstOrThrow({
      where: { title },
    });
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAYAAAAECAIAAAAiZtkUAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWOQKKhEQwzkCgEAivEYGZwMFxgAAAAASUVORK5CYII=',
      'base64',
    );
    await admin.locator('input[type=file]').setInputFiles({
      name: 'fixture.png',
      mimeType: 'image/png',
      buffer: png,
    });
    await admin
      .getByLabel('Mô tả ảnh', { exact: true })
      .fill('Hình minh họa thử nghiệm');
    await admin.getByRole('button', { name: 'Lưu ảnh', exact: true }).click();
    await expect(
      admin.getByRole('img', { name: 'Hình minh họa thử nghiệm' }),
    ).toBeVisible();
    await admin.getByRole('button', { name: 'Về danh sách nghề' }).click();
    await admin.getByLabel('Tìm nghề để quản lý').fill(title);
    await admin.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
    const adminCard = admin.getByRole('article').filter({ hasText: title });
    await adminCard.getByRole('button', { name: 'Xuất bản nghề' }).click();
    await expect(
      adminCard.getByRole('button', { name: 'Ẩn nghề' }),
    ).toBeVisible();
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    await login(page, owner.email);
    await expect(page).toHaveURL(/\/dashboard$/);
    stage = 'assessment-108';
    await page.goto(origin + '/assessment');
    await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
    for (let index = 0; index < questions.length; index++) {
      const yes = isYes(questions[index].type, index);
      await page
        .getByRole('radio', {
          name: yes ? 'Có, mình thích' : 'Không, mình không thích',
          exact: true,
        })
        .check();
      await page
        .getByRole('button', {
          name: index < questions.length - 1 ? 'Tiếp theo' : 'Nộp bài',
          exact: true,
        })
        .click();
    }
    await expect(page).toHaveURL(/\/assessment\/results\/\d+$/);
    assert.equal(
      await fixture.prisma.attempt.count({
        where: { userId: owner.id, finishAt: { not: null } },
      }),
      1,
    );

    stage = 'profile-and-catalog';
    await page.goto(origin + `/careers/${created.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    const cover = page.getByRole('img', { name: 'Hình minh họa thử nghiệm' });
    await expect(cover).toBeVisible();
    await expect
      .poll(() =>
        cover.evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBeGreaterThan(0);
    await expect(page.getByText('Kiểm tra dữ liệu đầu vào')).toBeVisible();
    await page
      .getByRole('link', { name: 'Chọn làm mục tiêu', exact: true })
      .click();
    await expect(page.getByLabel('Mã nghề mục tiêu')).toHaveValue(created.id);
    await page.getByLabel('Mức Programming').selectOption('0');
    await page.getByRole('button', { name: 'Lưu kỹ năng và mục tiêu' }).click();
    await expect
      .poll(
        async () =>
          (
            await fixture.prisma.careerProfile.findUnique({
              where: { userId: owner.id },
            })
          )?.revision,
      )
      .toBe(1);
    stage = 'recommendation';
    await page.goto(origin + '/recommendations');
    await page
      .getByRole('button', { name: 'Xem nghề phù hợp', exact: true })
      .click();
    await expect(page.locator('.platform-grid article')).toHaveCount(10);
    await expect(
      page.getByRole('heading', { name: new RegExp(title) }),
    ).toBeVisible();
    stage = 'roadmap';
    await page.goto(origin + '/roadmap');
    await page
      .getByRole('button', { name: 'Tạo lộ trình', exact: true })
      .click();
    await expect(
      page.getByRole('progressbar', { name: `Tiến độ ${title}` }),
    ).toBeVisible();
    await page
      .locator('.career-platform textarea')
      .first()
      .fill('Read sourced work activities and recorded my reflections.');
    await page
      .getByRole('button', { name: 'Xác nhận hoàn thành', exact: true })
      .first()
      .click();
    await expect
      .poll(() =>
        fixture.prisma.goalTask.count({
          where: { goal: { userId: owner.id }, done: true },
        }),
      )
      .toBe(1);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.reload();
      await expect(
        page.getByRole('progressbar', { name: `Tiến độ ${title}` }),
      ).toBeVisible();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        `Roadmap overflow at ${width}`,
      );
      await page.screenshot({
        path: join(fixture.directory, `career-roadmap-${width}.png`),
        fullPage: true,
      });
    }
    await page.goto(origin + '/dashboard');
    await expect(
      page.getByRole('region', { name: 'Nhìn lại các bước đã qua' }),
    ).toContainText('1 bản gợi ý đã tạo');
    if (webOnly) {
      stage = 'archive-and-history';
      const saved = await fixture.prisma.recommendationRun.findFirstOrThrow({
        where: { userId: owner.id },
      });
      await adminCard.getByRole('button', { name: 'Ẩn nghề' }).click();
      await expect(
        adminCard.getByRole('button', { name: 'Xuất bản nghề' }),
      ).toBeVisible();
      await page.goto(
        origin + `/recommendations/${saved.id}?careerId=${created.id}`,
      );
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      console.log(
        `Career editor browser smoke passed. Screenshots: ${fixture.directory}`,
      );
      return;
    }
    stage = 'advisor-connect';
    await page.goto(origin + '/advisor');
    await page
      .getByRole('button', { name: 'Kết nối hội thoại mới', exact: true })
      .click();
    await expect(page).toHaveURL(/sessionId=/);
    await expect(
      page.getByText('Phiên này chưa có tin nhắn đã lưu.', { exact: true }),
    ).toBeVisible();
    stage = 'advisor-completion';
    await page
      .getByRole('textbox', { name: 'Câu hỏi của bạn', exact: true })
      .fill('What should I practice for my target career?');
    await page.getByRole('button', { name: 'Gửi', exact: true }).click();
    await expect(
      page.getByText('Lượt trả lời đã hoàn tất.', { exact: true }),
    ).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('log')).toContainText(
      'Local integrated browser protocol fixture answer.',
    );
    assert.equal(wire[0].profile_json.career_context.target.id, created.id);
    assert.equal(wire[0].profile_json.career_context.roadmaps[0].completed, 1);
    stage = 'advisor-reload';
    await page.reload();
    await expect(page.getByRole('log')).toContainText(
      'Local integrated browser protocol fixture answer.',
    );
    writeFileSync(
      join(fixture.directory, 'verification.json'),
      JSON.stringify(
        {
          mode: 'isolated-real-frontend-backend-db-redis-local-ai-protocol',
          careers: await fixture.prisma.career.count(),
          skills: 35,
          assessment:
            '108 binary fixture questions completed through the real React UI',
          recommendations: await fixture.prisma.recommendationRun.count(),
          goals: await fixture.prisma.careerGoal.count(),
          completedTasks: 1,
          responsive: [320, 390, 768, 1440],
          providerVerified: false,
        },
        null,
        2,
      ),
    );
    console.log(
      `PASS integrated React/NestJS/PostgreSQL/Redis/Bull browser career journey. Artifacts: ${fixture.directory}`,
    );
  } finally {
    await browser?.close();
    if (preview && preview.exitCode === null) {
      const exited = new Promise<void>((r) => preview.once('exit', () => r()));
      preview.kill('SIGTERM');
      await exited;
    }
    if (ai) {
      for (const c of ai.clients) c.terminate();
      await new Promise<void>((r) => ai.close(() => r()));
    }
    await fixture.stop();
  }
}
main().catch((error: unknown) => {
  console.error(
    `Integrated career browser smoke failed at ${stage}: ${error instanceof Error ? error.message.slice(0, 600) : 'unknown error'}`,
  );
  process.exitCode = 1;
});
