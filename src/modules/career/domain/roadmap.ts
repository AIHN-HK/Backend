import { skillGaps, ScoringCareer, ScoringProfile } from './scoring';

export interface PlannedTask {
  skillId: string;
  kind: string;
  phase: number;
  title: string;
  position: number;
}

interface SkillGuide {
  assess: string;
  practice: string;
}

const SKILL_GUIDES: Readonly<Record<string, SkillGuide>> = {
  '2.A.1.a': {
    assess: 'đọc 1 tài liệu hoặc quy trình tiêu biểu và tóm tắt 5 ý chính',
    practice:
      'đọc 2 tài liệu chuyên ngành, gạch đầu dòng quy trình xử lý và ghi chú thuật ngữ quan trọng',
  },
  '2.A.1.b': {
    assess:
      'nghe một buổi chia sẻ/hướng dẫn ngắn và ghi lại đầy đủ 3 yêu cầu cốt lõi',
    practice:
      'luyện tóm tắt lại nội dung sau khi trao đổi với bạn/cố vấn và kiểm tra xem có bỏ sót chi tiết nào không',
  },
  '2.A.1.c': {
    assess:
      'viết 1 đoạn tóm tắt ngắn (200–300 chữ) mô tả công việc hoặc vấn đề thực tế',
    practice:
      'viết 1 báo cáo ngắn hoặc nhật ký công việc rõ mục tiêu, dữ liệu và kết luận để tự rà lỗi diễn đạt',
  },
  '2.A.1.d': {
    assess:
      'thử trình bày miệng trong 2 phút về một chủ đề quen thuộc và tự đánh giá độ rõ ràng',
    practice:
      'trình bày miệng trong 3 phút một tình huống nghề nghiệp trước người nghe hoặc ghi âm lại để sửa điểm ấp úng',
  },
  '2.A.1.e': {
    assess:
      'giải lại 1 bài toán định lượng/tính toán tỷ lệ đơn giản gắn với tình huống thực tế',
    practice:
      'luyện giải 3 bài toán số liệu hoặc đọc bảng thống kê liên quan và kiểm tra lại từng bước tính',
  },
  '2.A.1.f': {
    assess:
      'nêu 1 ví dụ bạn từng kiểm chứng giả thuyết hoặc phân tích nguyên nhân – kết quả',
    practice:
      'tìm hiểu 1 thí nghiệm hoặc quy trình khoa học mẫu, ghi rõ giả thuyết, biến số đo lường và kết luận rút ra',
  },
  '2.A.2.a': {
    assess:
      'chỉ ra ưu – nhược điểm và giả định ẩn của một phương án bạn từng chọn',
    practice:
      'so sánh ít nhất 2 phương án xử lý cho một tình huống thực tế, nêu rõ lập luận và bằng chứng chọn phương án tốt hơn',
  },
  '2.A.2.b': {
    assess:
      'kể lại 1 lần bạn tự tìm tài liệu mới để giải quyết việc chưa từng làm',
    practice:
      'tự chọn 2 nguồn tài liệu chuẩn, lập ghi chú tổng hợp khái niệm mới và tự đặt 3 câu hỏi kiểm tra lại',
  },
  '2.A.2.c': {
    assess: 'mô tả cách bạn chia nhỏ một kiến thức khó để học và áp dụng lại',
    practice:
      'thử áp dụng 1 phương pháp học chủ động (như sơ đồ hóa hoặc dạy lại cho người khác) cho một chủ đề mới',
  },
  '2.B.1.b': {
    assess: 'nêu 1 việc bạn từng phối hợp nhóm và cách xử lý khi lệch tiến độ',
    practice:
      'lập bảng phân công rõ đầu việc, mốc thời gian và cách phối hợp với ít nhất 1 người cùng làm',
  },
  '2.B.1.c': {
    assess:
      'nhớ lại 1 lần bạn thuyết phục người khác đồng ý với đề xuất của mình',
    practice:
      'chuẩn bị 3 luận điểm kèm số liệu/ví dụ cụ thể để bảo vệ một đề xuất trong 3 phút',
  },
  '2.B.1.e': {
    assess:
      'mô tả 1 lần bạn hướng dẫn lại cách làm một việc cho bạn bè hoặc em nhỏ',
    practice:
      'viết hướng dẫn từng bước (3–5 bước) cho một thao tác cơ bản và nhờ một người làm thử theo hướng dẫn đó',
  },
  '2.B.2.i': {
    assess:
      'kể lại 1 vấn đề nhiều bước bạn từng gỡ rối và cách bạn tìm nguyên nhân gốc',
    practice:
      'chọn 1 tình huống phức tạp, tách thành 3–4 vấn đề nhỏ, thử nghiệm hướng xử lý và ghi kết quả kiểm tra',
  },
  '2.B.3.e': {
    assess:
      'nêu 1 đoạn mã hoặc công cụ tự động nhỏ bạn từng tự viết hoặc chỉnh sửa',
    practice:
      'viết 1 chương trình/script nhỏ giải quyết bài toán thực tế, tự chạy kiểm thử các trường hợp biên và lưu mã nguồn',
  },
  '2.B.4.e': {
    assess:
      'nêu 1 quyết định quan trọng bạn từng cân nhắc giữa chi phí, thời gian và lợi ích',
    practice:
      'lập bảng tiêu chí chấm điểm cho 2–3 lựa chọn thực tế, chọn phương án tối ưu và ghi rõ lý do',
  },
  '2.B.4.g': {
    assess:
      'vẽ sơ đồ đầu vào – xử lý – đầu ra của một quy trình bạn quen thuộc',
    practice:
      'phân tích một hệ thống/quy trình làm việc hoàn chỉnh, chỉ ra 2 điểm nghẽn có thể cải thiện',
  },
  '2.B.5.a': {
    assess:
      'xem lại tuần vừa rồi bạn đã sắp xếp ưu tiên và xử lý trễ hạn như thế nào',
    practice:
      'lập kế hoạch 7 ngày chia theo mức ưu tiên và ghi lại tỷ lệ hoàn thành thực tế cuối tuần',
  },
  '2.B.5.b': {
    assess: 'nêu 1 lần bạn lập dự trù chi phí hoặc cân đối ngân sách nhỏ',
    practice:
      'lập bảng dự trù chi phí giả định cho một hoạt động nhỏ kèm khoản dự phòng và cách kiểm soát chi tiêu',
  },
  '2.B.5.d': {
    assess: 'nêu 1 lần bạn điều phối hoặc phân việc cho người khác trong nhóm',
    practice:
      'xây dựng mô tả vai trò cho 3 thành viên trong một nhóm nhỏ kèm tiêu chí nghiệm thu công việc',
  },
};

function summarizeTasks(tasks?: string[]): string | null {
  const cleaned = (tasks ?? [])
    .map((task) => task.trim().replace(/\.+$/, ''))
    .filter(Boolean)
    .slice(0, 2);
  if (!cleaned.length) return null;
  return cleaned.map((t) => `"${t}"`).join('; ');
}

export function planRoadmap(
  career: ScoringCareer,
  profile: ScoringProfile,
  names: Map<string, string>,
): PlannedTask[] {
  const gaps = skillGaps(career.skills, profile);
  const topSkills = gaps
    .slice(0, 3)
    .map((g) => names.get(g.skillId) ?? g.skillId);
  const topSkillList = topSkills.join(', ');
  const taskSample = summarizeTasks(career.tasks);
  const educationNote = career.education?.trim()
    ? `; tham khảo yêu cầu học vấn (${career.education.trim()})`
    : '';

  const exploreTitle = taskSample
    ? `Tìm hiểu ${career.title}: chọn 1–2 đầu việc thực tế muốn thử — ${taskSample}${educationNote} — và ghi lại lý do phù hợp với bạn`
    : topSkillList
      ? `Tìm hiểu ${career.title}: đọc mô tả nghề và ${topSkills.length} kỹ năng trọng tâm — ${topSkillList}${educationNote}; ghi lại công việc muốn thử và lý do chọn nghề`
      : `Đọc mô tả ${career.title}, ghi lại công việc bạn muốn thử và lý do chọn nghề`;

  const tasks: Omit<PlannedTask, 'position'>[] = [
    {
      skillId: '',
      kind: 'explore',
      phase: 0,
      title: exploreTitle,
    },
  ];

  for (const gap of gaps) {
    const skill = names.get(gap.skillId) ?? gap.skillId;
    const guide = SKILL_GUIDES[gap.skillId];
    if (gap.current === null) {
      const prompt = guide
        ? guide.assess
        : `nhớ lại một tình huống gắn với ${career.title} để tự chấm đúng năng lực`;
      tasks.push({
        skillId: gap.skillId,
        kind: 'assess',
        phase: 1,
        title: `Tự đánh giá ${skill} (0–5) trong hồ sơ cho ${career.title}: ${prompt}, rồi cập nhật điểm và ví dụ đã thực hiện`,
      });
    } else if (gap.gap! > 0) {
      const prompt = guide
        ? guide.practice
        : `chọn 1 tài liệu trọng tâm cho ${career.title} và ghi lại một bài thực hành hoàn chỉnh`;
      tasks.push({
        skillId: gap.skillId,
        kind: 'practice',
        phase: 1,
        title: `Luyện ${skill} cho ${career.title}: mức tự đánh giá ${gap.current.toFixed(1)} → mức tham khảo ${gap.level.toFixed(1)} — ${prompt}`,
      });
    }
  }

  const firstTask = career.tasks?.[0]?.trim().replace(/\.+$/, '');
  const projectFocus = firstTask
    ? `một đầu việc thực tế ("${firstTask}")`
    : `một tình huống công việc tiêu biểu`;
  const skillBundle = topSkillList ? ` bằng cách vận dụng ${topSkillList}` : '';
  const prioritySkill = topSkills[0] ?? 'kỹ năng ưu tiên';

  tasks.push(
    {
      skillId: '',
      kind: 'project',
      phase: 2,
      title: `Dự án thử nghiệm cho ${career.title}: mô phỏng ${projectFocus}${skillBundle}; lưu sản phẩm hoặc bản ghi kết quả`,
    },
    {
      skillId: '',
      kind: 'review',
      phase: 3,
      title: `Rà soát mục tiêu ${career.title}: nhờ giáo viên, cố vấn hoặc Hỏi AIHN nhận xét sản phẩm; cập nhật lại điểm ${prioritySkill} trong hồ sơ và chốt bước tiếp theo`,
    },
  );
  return tasks.map((t, position) => ({ ...t, position }));
}
