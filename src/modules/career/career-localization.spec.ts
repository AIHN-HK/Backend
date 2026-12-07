import { readCareerDataset } from '../../../scripts/import-career-data';
import {
  localizeCareer,
  localizeRoadmapTask,
  localizeSkill,
  localizedCareerFilters,
  matchesLocalizedCareer,
} from './career-localization';

const { careers, skills } = readCareerDataset();

it('localizes the first page without changing source records and keeps original text for reference', () => {
  for (const source of careers.slice(0, 12)) {
    expect(localizeCareer(source)).toMatchObject({
      id: source.id,
      originalTitle: source.title,
      originalDescription: source.description,
      sourceUrl: source.sourceUrl,
      descriptionLanguage: 'vi',
    });
    expect(localizeCareer(source).title).not.toBe(source.title);
  }
});

it('finds localized titles with or without Vietnamese accents and preserves source constraints', () => {
  const software = careers.find((career) => career.id === '15-1252.00')!;
  for (const keyword of ['lập trình viên', 'lap trinh vien']) {
    expect(matchesLocalizedCareer(software, keyword)).toBe(true);
    expect(localizedCareerFilters(keyword)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: software.id,
          title: software.title,
          description: software.description,
        }),
      ]),
    );
  }
});

it('finds the Vietnamese trắc địa name for the image-backed surveyor record', () => {
  const surveyor = careers.find((career) => career.id === '17-1022.00')!;
  expect(localizeCareer(surveyor)).toMatchObject({
    title: 'Chuyên viên trắc địa',
    originalTitle: 'Surveyors',
    descriptionLanguage: 'vi',
  });
  expect(matchesLocalizedCareer(surveyor, 'trac dia')).toBe(true);
});

it('labels original English and keeps administrator content intact', () => {
  const source = careers[12];
  expect(localizeCareer(source)).toMatchObject({ descriptionLanguage: 'en' });
  expect(localizeCareer(source).description).toContain(
    'Mô tả gốc bằng tiếng Anh:',
  );
  const edited = {
    ...careers[0],
    description: 'Mô tả biên tập bởi quản trị viên.',
  };
  expect(localizeCareer(edited)).toBe(edited);
  expect(matchesLocalizedCareer(edited, 'giám đốc')).toBe(false);
});

it('localizes skill names in the catalog and saved roadmap tasks', () => {
  expect(
    skills.every((skill) => localizeSkill(skill).name !== skill.name),
  ).toBe(true);
  expect(
    localizeSkill({ id: '2.B.3.e', name: 'Kỹ thuật lập trình' }).name,
  ).toBe('Kỹ thuật lập trình');
  expect(
    localizeRoadmapTask({
      title: 'Luyện Programming: mức tự đánh giá 2.0',
      skillId: '2.B.3.e',
      kind: 'practice',
    }),
  ).toBe('Luyện Lập trình: mức tự đánh giá 2.0');
  expect(
    localizeRoadmapTask({
      title:
        'Luyện Science cho Nhà khoa học đất và cây trồng: mức tự đánh giá 2.0',
      skillId: '2.A.1.f',
      kind: 'practice',
    }),
  ).toBe(
    'Luyện Khoa học (Science) cho Nhà khoa học đất và cây trồng: mức tự đánh giá 2.0',
  );
});

it('groups Vietnamese and original O*NET skill names in saved and new roadmap tasks', () => {
  const names =
    'Khoa học, Giao tiếp bằng lời và Học tập chủ động (Science, Speaking, Active Learning)';
  const intro =
    'Tìm hiểu Nhà khoa học đất và cây trồng: đọc mô tả nghề và 3 kỹ năng trọng tâm';
  const instruction = 'ghi lại công việc muốn thử và lý do chọn nghề';
  const cases = [
    {
      kind: 'explore',
      title: `${intro} (Science, Giao tiếp bằng lời (Speaking), Active Learning), ${instruction}`,
      expected: `${intro} — ${names}, ${instruction}`,
    },
    {
      kind: 'explore',
      title: `${intro} — Khoa học (Science), Giao tiếp bằng lời (Speaking), Học tập chủ động (Active Learning); tham khảo yêu cầu học vấn (Đại học); ${instruction}`,
      expected: `${intro} — ${names}; tham khảo yêu cầu học vấn (Đại học); ${instruction}`,
    },
    {
      kind: 'project',
      title:
        'Dự án thử nghiệm: mô phỏng một tình huống bằng cách vận dụng Science, Speaking, Active Learning; lưu sản phẩm',
      expected: `Dự án thử nghiệm: mô phỏng một tình huống bằng cách vận dụng ${names}; lưu sản phẩm`,
    },
  ];
  for (const { kind, title, expected } of cases) {
    expect(localizeRoadmapTask({ kind, title, skillId: '' })).toBe(expected);
    expect(localizeRoadmapTask({ kind, title: expected, skillId: '' })).toBe(
      expected,
    );
  }
});

it('localizes review skill target without mutating English career titles', () => {
  expect(
    localizeRoadmapTask({
      kind: 'review',
      skillId: '',
      title:
        'Rà soát mục tiêu Computer Science Teachers: nhờ giáo viên, cố vấn hoặc Hỏi AIHN nhận xét sản phẩm; cập nhật lại điểm Science trong hồ sơ và chốt bước tiếp theo',
    }),
  ).toBe(
    'Rà soát mục tiêu Computer Science Teachers: nhờ giáo viên, cố vấn hoặc Hỏi AIHN nhận xét sản phẩm; cập nhật lại điểm Khoa học (Science) trong hồ sơ và chốt bước tiếp theo',
  );
});

it('matches diacritic-free Vietnamese queries against seeded Vietnamese catalog rows', () => {
  const filters = localizedCareerFilters('nha lap phap');
  expect(filters).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: '11-1031.00',
        title: 'Nhà lập pháp',
      }),
    ]),
  );
});
