import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const translations: Record<
  string,
  readonly [title: string, description: string]
> = {
  '11-1011.00': [
    'Giám đốc điều hành',
    'Xây dựng chính sách và định hướng hoạt động của tổ chức theo chủ trương của hội đồng quản trị. Điều phối các hoạt động cấp cao thông qua đội ngũ quản lý.',
  ],
  '11-1011.03': [
    'Giám đốc phát triển bền vững',
    'Phối hợp với lãnh đạo, cổ đông, khách hàng và nhân viên để giải quyết các vấn đề về phát triển bền vững. Xây dựng hoặc giám sát việc triển khai chiến lược bền vững của doanh nghiệp.',
  ],
  '11-1021.00': [
    'Quản lý điều hành và vận hành',
    'Lập kế hoạch và điều phối hoạt động hằng ngày của nhiều phòng ban hoặc cơ sở. Xây dựng quy trình, phân bổ nhân lực và vật tư, thường thông qua các quản lý cấp dưới.',
  ],
  '11-1031.00': [
    'Đại biểu lập pháp',
    'Soạn thảo, đề xuất hoặc thông qua luật và quy định ở các cấp. Trong phân loại O*NET, nhóm này chỉ gồm các chức danh do bầu cử.',
  ],
  '11-2011.00': [
    'Quản lý quảng cáo và khuyến mãi',
    'Lập kế hoạch và điều phối chiến dịch quảng cáo hoặc khuyến mãi. Có thể phụ trách áp phích, cuộc thi, phiếu ưu đãi và các tài liệu quảng bá sản phẩm, dịch vụ.',
  ],
  '11-2021.00': [
    'Quản lý tiếp thị',
    'Nghiên cứu nhu cầu và đối thủ để xác định khách hàng tiềm năng. Xây dựng chiến lược giá, theo dõi xu hướng thị trường và giám sát việc phát triển sản phẩm.',
  ],
  '11-2022.00': [
    'Quản lý bán hàng',
    'Điều phối việc đưa sản phẩm hoặc dịch vụ đến khách hàng. Phân chia khu vực bán hàng, đặt chỉ tiêu, đào tạo nhân viên và phân tích doanh số để dự báo nhu cầu.',
  ],
  '11-2032.00': [
    'Quản lý quan hệ công chúng',
    'Lập kế hoạch truyền thông để xây dựng và duy trì hình ảnh tích cực cho tổ chức hoặc khách hàng. Có thể tổ chức các hoạt động nhằm nâng cao nhận thức của công chúng về một vấn đề.',
  ],
  '11-2033.00': [
    'Quản lý gây quỹ',
    'Lập kế hoạch và điều phối hoạt động vận động, duy trì nguồn tài trợ cho dự án hoặc tổ chức phi lợi nhuận.',
  ],
  '11-3012.00': [
    'Quản lý hành chính',
    'Điều phối các dịch vụ hành chính như quản lý hồ sơ, quản trị thông tin, chuyển phát thư và hỗ trợ hoạt động văn phòng.',
  ],
  '11-3013.00': [
    'Quản lý cơ sở vật chất',
    'Giám sát và điều phối việc vận hành các tòa nhà và cơ sở vật chất. Phạm vi có thể gồm khuôn viên xung quanh hoặc nhiều cơ sở của cùng tổ chức.',
  ],
  '11-3013.01': [
    'Quản lý an ninh',
    'Điều hành công tác an ninh của tổ chức, gồm bảo vệ cơ sở vật chất và bảo đảm an toàn cho nhân viên.',
  ],
  '13-1161.00': [
    'Chuyên viên nghiên cứu thị trường và tiếp thị',
    'Thu thập dữ liệu thị trường, đối thủ, giá cả và doanh số để đánh giá khả năng bán hàng hoặc lập kế hoạch tiếp thị. Có thể phân tích chỉ số web và đề xuất cách tiếp cận khách hàng mục tiêu.',
  ],
  '13-2011.00': [
    'Kế toán và kiểm toán viên',
    'Phân tích hồ sơ kế toán để lập báo cáo tài chính, tư vấn hoặc kiểm tra báo cáo của đơn vị khác. Có thể thiết lập hệ thống theo dõi chi phí và ngân sách.',
  ],
  '15-1211.00': [
    'Chuyên viên phân tích hệ thống máy tính',
    'Phân tích nhu cầu xử lý thông tin để thiết kế giải pháp phần mềm, quản trị hệ thống hoặc mạng. Đánh giá quy trình, tích hợp hệ thống và đề xuất cải tiến.',
  ],
  '15-1252.00': [
    'Lập trình viên phần mềm',
    'Phân tích nhu cầu người dùng để thiết kế, xây dựng và cải tiến phần mềm máy tính hoặc mạng. Có thể phối hợp với kỹ sư phần cứng, xác định yêu cầu hiệu năng hoặc quản lý cơ sở dữ liệu ứng dụng.',
  ],
  '15-1254.00': [
    'Lập trình viên web',
    'Xây dựng website, ứng dụng web, cơ sở dữ liệu và giao diện tương tác. Kiểm tra mã nguồn, tối ưu hiệu năng và bảo đảm tương thích với trình duyệt, thiết bị.',
  ],
  '15-2051.00': [
    'Nhà khoa học dữ liệu',
    'Dùng lập trình, mô hình dữ liệu và học máy để rút ra thông tin từ các tập dữ liệu lớn. Trực quan hóa, giải thích và trình bày kết quả phân tích.',
  ],
  '17-2051.00': [
    'Kỹ sư xây dựng',
    'Lập kế hoạch, thiết kế và giám sát xây dựng, bảo trì các công trình như cầu, đường, công trình thủy lợi hoặc hệ thống cấp thoát nước.',
  ],
  '17-2141.00': [
    'Kỹ sư cơ khí',
    'Thiết kế công cụ, động cơ, máy móc và thiết bị cơ khí. Giám sát lắp đặt, vận hành, bảo trì hoặc sửa chữa các hệ thống thiết bị.',
  ],
  '25-2031.00': [
    'Giáo viên trung học',
    'Giảng dạy một hoặc nhiều môn cho học sinh trung học. Nhóm O*NET này tách riêng giáo dục đặc biệt và giáo dục nghề nghiệp, kỹ thuật.',
  ],
  '27-1024.00': [
    'Nhà thiết kế đồ họa',
    'Thiết kế hình ảnh phục vụ mục đích thương mại hoặc quảng bá như bao bì, biển trưng bày và logo. Có thể dùng nhiều chất liệu hoặc phương tiện thể hiện.',
  ],
  '29-1051.00': [
    'Dược sĩ',
    'Cấp phát thuốc theo đơn và hướng dẫn người bệnh sử dụng thuốc. Có thể tư vấn cho người hành nghề y về lựa chọn thuốc, liều dùng, tương tác và tác dụng phụ.',
  ],
  '29-1141.00': [
    'Điều dưỡng viên',
    'Đánh giá nhu cầu sức khỏe, lập kế hoạch và thực hiện chăm sóc người bệnh. Theo dõi hồ sơ, hướng dẫn người bệnh duy trì sức khỏe và phòng bệnh.',
  ],
};

const skillNames: Readonly<Record<string, string>> = {
  '2.A.1.a': 'Đọc hiểu',
  '2.A.1.b': 'Lắng nghe chủ động',
  '2.A.1.c': 'Viết',
  '2.A.1.d': 'Giao tiếp bằng lời',
  '2.A.1.e': 'Toán học',
  '2.A.1.f': 'Khoa học',
  '2.A.2.a': 'Tư duy phản biện',
  '2.A.2.b': 'Học tập chủ động',
  '2.A.2.c': 'Phương pháp học tập',
  '2.A.2.d': 'Theo dõi và đánh giá',
  '2.B.1.a': 'Thấu hiểu phản ứng xã hội',
  '2.B.1.b': 'Phối hợp',
  '2.B.1.c': 'Thuyết phục',
  '2.B.1.d': 'Đàm phán',
  '2.B.1.e': 'Hướng dẫn',
  '2.B.1.f': 'Định hướng phục vụ',
  '2.B.2.i': 'Giải quyết vấn đề phức tạp',
  '2.B.3.a': 'Phân tích yêu cầu vận hành',
  '2.B.3.b': 'Thiết kế công nghệ',
  '2.B.3.c': 'Lựa chọn thiết bị',
  '2.B.3.d': 'Lắp đặt',
  '2.B.3.e': 'Lập trình',
  '2.B.3.g': 'Giám sát vận hành',
  '2.B.3.h': 'Vận hành và điều khiển',
  '2.B.3.j': 'Bảo trì thiết bị',
  '2.B.3.k': 'Chẩn đoán sự cố',
  '2.B.3.l': 'Sửa chữa',
  '2.B.3.m': 'Phân tích kiểm soát chất lượng',
  '2.B.4.e': 'Đánh giá và ra quyết định',
  '2.B.4.g': 'Phân tích hệ thống',
  '2.B.4.h': 'Đánh giá hệ thống',
  '2.B.5.a': 'Quản lý thời gian',
  '2.B.5.b': 'Quản lý nguồn lực tài chính',
  '2.B.5.c': 'Quản lý nguồn lực vật chất',
  '2.B.5.d': 'Quản lý nhân sự',
};

type SourceCareer = {
  id: string;
  title: string;
  description: string;
  sourceVersion: string;
  sourceUrl: string | null;
};

const dataset = JSON.parse(
  readFileSync(resolve('data/career-dataset.json'), 'utf8'),
) as {
  careers: (SourceCareer & { sourceUrl: string })[];
  skills: SkillName[];
};
const originals = new Map(dataset.careers.map((career) => [career.id, career]));
type SkillName = { id: string; name: string };
const sourceSkills = new Map(dataset.skills.map(({ id, name }) => [id, name]));

export function localizedSkillName(id: string) {
  return sourceSkills.has(id) ? skillNames[id] : undefined;
}

export function localizeSkill<T extends SkillName>(skill: T) {
  const name = localizedSkillName(skill.id);
  return name && sourceSkills.get(skill.id) === skill.name
    ? { ...skill, name }
    : skill;
}

export function localizeRoadmapTask(task: {
  title: string;
  skillId: string;
  kind: string;
}) {
  const { title, skillId, kind } = task;
  const source = sourceSkills.get(skillId);
  const translated = localizedSkillName(skillId);
  if (source && translated) {
    const prefix =
      kind === 'assess' ? 'Tự đánh giá ' : kind === 'practice' ? 'Luyện ' : '';
    const suffix = kind === 'assess' ? ' (0–5)' : ':';
    if (prefix && title.startsWith(prefix + source + suffix))
      return prefix + translated + title.slice(prefix.length + source.length);
  }
  return kind === 'review'
    ? title.replace('cập nhật skills và', 'cập nhật kỹ năng và')
    : title;
}

function originalFor(career: SourceCareer) {
  const original = originals.get(career.id);
  return original &&
    original.title === career.title &&
    original.description === career.description &&
    original.sourceVersion === career.sourceVersion &&
    original.sourceUrl === career.sourceUrl
    ? original
    : undefined;
}

function fold(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd');
}

export function localizedCareerFilters(query: string) {
  const keyword = fold(query);
  return Object.entries(translations).flatMap(([id, words]) => {
    if (!fold(words.join(' ')).includes(keyword)) return [];
    const original = originals.get(id);
    if (!original) return [];
    const { title, description, sourceVersion, sourceUrl } = original;
    return [{ id, title, description, sourceVersion, sourceUrl }];
  });
}

export function matchesLocalizedCareer(career: SourceCareer, query: string) {
  const original = originalFor(career);
  const translated = original && translations[original.id];
  return translated ? fold(translated.join(' ')).includes(fold(query)) : false;
}

export function localizeCareer<T extends SourceCareer>(career: T) {
  if (!originalFor(career)) return career;
  const translated = translations[career.id];
  return {
    ...career,
    title: translated?.[0] ?? career.title,
    description:
      translated?.[1] ?? 'Mô tả gốc bằng tiếng Anh: ' + career.description,
    originalTitle: career.title,
    originalDescription: career.description,
    descriptionLanguage: translated ? 'vi' : 'en',
  };
}
