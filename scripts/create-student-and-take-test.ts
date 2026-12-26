import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { Gender } from '../src/modules/users/dto/update-user.dto';

const API_BASE = process.env.API_BASE_URL || 'http://localhost:3000/api/v1';

interface StudentInfo {
  fullname: string;
  email: string;
  password: string;
  class: number;
  yob: Date;
  gender: Gender;
  phone: string;
  address: string;
}

const defaultStudent: StudentInfo = {
  fullname: 'Nguyễn Minh Tuấn',
  email: `student.test.${randomUUID()}@example.test`,
  password: randomUUID(),
  class: 12,
  yob: new Date('2008-04-15T00:00:00.000Z'),
  gender: Gender.MALE,
  phone: '0987654321',
  address: 'Hà Nội, Việt Nam',
};

async function main() {
  // Fixture smoke script: never point this at a shared/production database.
  // Dry-run does not construct a client or issue HTTP requests.
  if (process.env.ALLOW_DESTRUCTIVE_TEST_SCRIPT !== '1') {
    console.log(
      'Dry run: would create a new isolated student and submit an assessment.',
    );
    return;
  }
  const dbUrl = new URL(process.env.DATABASE_URL ?? '');
  const apiUrl = new URL(API_BASE);
  const loopback = ['localhost', '127.0.0.1', '[::1]'];
  if (
    process.env.NODE_ENV !== 'test' ||
    !['postgresql:', 'postgres:'].includes(dbUrl.protocol) ||
    !loopback.includes(dbUrl.hostname) ||
    dbUrl.searchParams.has('host') ||
    !['http:', 'https:'].includes(apiUrl.protocol) ||
    !loopback.includes(apiUrl.hostname)
  ) {
    throw new Error(
      'Fixture requires NODE_ENV=test and explicit loopback DB/API URLs.',
    );
  }
  const prisma = new PrismaClient({ datasourceUrl: dbUrl.toString() });

  try {
    console.log('====================================================');
    console.log('🚀 BẮT ĐẦU: TẠO USER HỌC SINH VÀ LÀM BÀI TEST HOLLAND');
    console.log('====================================================\n');

    // Create a fresh fixture each run; never overwrite or delete existing accounts.
    // Fixtures remain in the isolated test database for inspection.
    console.log(`1. Khởi tạo tài khoản học sinh: ${defaultStudent.email}...`);
    const hashedPassword = await bcrypt.hash(defaultStudent.password, 10);
    const user = await prisma.user.create({
      data: { ...defaultStudent, password: hashedPassword, role: 'USER' },
    });

    console.log(`   Họ tên: ${user.fullname}`);
    console.log(`   Email: ${user.email}`);
    console.log(`   Lớp: ${user.class}`);
    console.log(`   Vai trò: ${user.role}\n`);

    // 2. Đăng nhập qua API lấy Access Token
    console.log('2. Đăng nhập qua API backend...');
    const loginRes = await fetch(`${API_BASE}/auth/login`, {
      redirect: 'error',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: defaultStudent.email,
        password: defaultStudent.password,
      }),
    });

    if (!loginRes.ok) {
      const errText = await loginRes.text();
      throw new Error(`Đăng nhập thất bại (${loginRes.status}): ${errText}`);
    }

    const loginData = (await loginRes.json()) as any;
    const accessToken = loginData.data?.accessToken;
    if (!accessToken) {
      throw new Error('Không nhận được accessToken từ API đăng nhập');
    }
    console.log('✅ Đăng nhập thành công! Nhận được JWT Access Token.\n');

    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    };

    // 3. Khởi tạo phiên làm bài test (POST /test-session)
    console.log('3. Khởi tạo phiên kiểm tra Holland (POST /test-session)...');
    const startRes = await fetch(`${API_BASE}/test-session`, {
      redirect: 'error',
      method: 'POST',
      headers: authHeaders,
    });

    if (!startRes.ok) {
      const errText = await startRes.text();
      throw new Error(
        `Tạo test session thất bại (${startRes.status}): ${errText}`,
      );
    }

    const startData = (await startRes.json()) as any;
    const attemptId = startData.data?.id;
    const totalQuestions = startData.data?.totalQuestions;
    console.log(
      `✅ Đã tạo bài test: Attempt ID = ${attemptId}, Tổng số câu hỏi = ${totalQuestions}\n`,
    );

    // 4. Fetch the attempt's pinned questions, not the mutable question bank.
    const questionsRes = await fetch(
      `${API_BASE}/test-session/${attemptId}/questions`,
      {
        redirect: 'error',
        headers: authHeaders,
      },
    );
    if (!questionsRes.ok) throw new Error('Unable to load fixture questions');
    const questionsData = (await questionsRes.json()) as {
      data?: { id: number; type: string }[];
    };
    const questions = questionsData.data;
    if (!Array.isArray(questions) || questions.length !== totalQuestions) {
      throw new Error('Fixture question set does not match attempt');
    }
    console.log(`- Đã tải ${questions.length} câu hỏi của lần làm bài.`);

    // 5. Chuẩn bị câu trả lời theo hồ sơ RIA, thang 5 mốc:
    // 0 Rất không thích, 1 Không thích, 2 Bình thường, 3 Thích, 4 Rất thích, null Không rõ.
    console.log('5. Giả lập câu trả lời 5 mốc (Profile định hướng RIA)...');
    const levels: Record<string, (number | null)[]> = {
      R: [4, 4, 4, 3, 4, 3],
      I: [3, 4, 3, 3, null, 3],
      A: [3, 2, 3, 2, 3, 2],
      E: [1, 2, 1, 2, 1, 2],
      C: [2, 1, 2, 1, 2, null],
      S: [0, 1, 0, 1, 0, 1],
    };
    const seen: Record<string, number> = {};
    const answers = questions.map((q) => {
      const index = (seen[q.type] = (seen[q.type] ?? 0) + 1) - 1;
      const value = levels[q.type]?.[index];
      return { questionId: q.id, value: value === undefined ? 2 : value };
    });

    // 6. Nộp bài kiểm tra (POST /answer/submit)
    console.log(
      '\n6. Nộp bài làm trắc nghiệm qua API (POST /answer/submit)...',
    );
    const submitRes = await fetch(`${API_BASE}/answer/submit`, {
      redirect: 'error',
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        attemptId,
        answers,
      }),
    });

    if (!submitRes.ok) {
      const errText = await submitRes.text();
      throw new Error(`Nộp bài thất bại (${submitRes.status}): ${errText}`);
    }

    const submitData = (await submitRes.json()) as any;
    console.log('✅ Nộp bài thành công! (điểm mỗi nhóm là %, thang 0–100)');
    console.log(
      '   Kết quả trả về từ API nộp bài:',
      JSON.stringify(submitData.data, null, 2),
    );

    // 7. Lấy chi tiết xếp hạng kết quả (GET /result/:attemptId)
    console.log('\n7. Truy vấn xếp hạng điểm số (GET /result/:attemptId)...');
    const resultRes = await fetch(`${API_BASE}/result/${attemptId}`, {
      redirect: 'error',
      method: 'GET',
      headers: authHeaders,
    });

    const resultData = (await resultRes.json()) as any;
    console.log(
      '   Xếp hạng điểm số:',
      JSON.stringify(resultData.data?.ranked, null, 2),
    );
    console.log(`   Mã Top 3: ${resultData.data?.top_code}`);

    // 8. Lấy phân tích kết quả chuyên sâu & nghề nghiệp phù hợp (GET /result/analyze-result/:attemptId)
    console.log(
      '\n8. Truy vấn phân tích tính cách và nghề nghiệp (GET /result/analyze-result/:attemptId)...',
    );
    const analyzeRes = await fetch(
      `${API_BASE}/result/analyze-result/${attemptId}`,
      {
        redirect: 'error',
        method: 'GET',
        headers: authHeaders,
      },
    );

    const analyzeData = (await analyzeRes.json()) as any;
    const analyzeResult = analyzeData.data?.analyzeResult;

    console.log('\n====================================================');
    console.log('🎉 KẾT QUẢ BÀI ĐÁNH GIÁ NGHỀ NGHIỆP HOLLAND HOÀN CHỈNH');
    console.log('====================================================');
    console.log(
      `👤 Học sinh: ${defaultStudent.fullname} (Lớp ${defaultStudent.class})`,
    );
    console.log(`📧 Email: ${defaultStudent.email}`);
    console.log(`🆔 Lần thi (Attempt ID): ${attemptId}`);
    console.log(`🎯 Mã Holland Top 3: ${resultData.data?.top_code}`);
    console.log('\n📊 Điểm số chi tiết 6 nhóm RIASEC:');
    if (resultData.data?.ranked) {
      for (const item of resultData.data.ranked) {
        console.log(
          `   - Hạng ${item.rank}: Nhóm [${item.type}] - Điểm: ${item.score}/18`,
        );
      }
    }

    if (Array.isArray(analyzeResult)) {
      console.log('\n🌟 Phân tích đặc điểm nhóm tính cách hàng đầu:');
      for (const group of analyzeResult) {
        console.log(`\n📌 [${group.code}] ${group.title}`);
        if (group.description) console.log(`   Mô tả: ${group.description}`);
        if (group.personality) {
          console.log('   Đặc điểm tính cách:');
          const traits = Array.isArray(group.personality)
            ? group.personality
            : JSON.parse(group.personality);
          traits.forEach((t: string) => console.log(`     • ${t}`));
        }
        if (group.strengths) {
          console.log('   Thế mạnh:');
          const str = Array.isArray(group.strengths)
            ? group.strengths
            : JSON.parse(group.strengths);
          str.forEach((s: string) => console.log(`     • ${s}`));
        }
        if (group.careers) {
          console.log('   Nghề nghiệp phù hợp:');
          const car = Array.isArray(group.careers)
            ? group.careers
            : JSON.parse(group.careers);
          car.forEach((c: string) => console.log(`     👉 ${c}`));
        }
      }
    }

    // 9. Kiểm tra lịch sử làm bài (GET /test-session/history-by-user)
    console.log(
      '\n9. Kiểm tra lịch sử làm bài (GET /test-session/history-by-user)...',
    );
    const historyRes = await fetch(
      `${API_BASE}/test-session/history-by-user?limit=5`,
      {
        redirect: 'error',
        method: 'GET',
        headers: authHeaders,
      },
    );
    const historyData = (await historyRes.json()) as any;
    console.log(
      `✅ Lịch sử trả về ${historyData.data?.formattedHistory?.length} lần làm bài.`,
    );

    console.log('\n====================================================');
    console.log('✨ HOÀN THÀNH TẤT CẢ CÁC BƯỚC!');
    console.log('====================================================\n');
  } catch {
    console.error('Fixture failed; inspect test service logs.');
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(() => {
  console.error('Fixture aborted: check test-only environment settings.');
  process.exitCode = 1;
});
