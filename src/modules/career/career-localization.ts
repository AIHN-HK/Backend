import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function resolveDataFile(filename: string): string {
  const candidates = [
    resolve('data', filename),
    resolve(__dirname, '../../../data', filename),
    resolve(__dirname, '../../../../data', filename),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
}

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
  '11-9021.00': [
    'Quản lý thi công xây dựng',
    'Lập kế hoạch, chỉ đạo và điều phối việc xây dựng, bảo trì công trình và hệ thống, thường thông qua đội ngũ giám sát. Tham gia xây dựng phương án dự án và quản lý tổ chức thi công, tiến độ, ngân sách và triển khai. Công việc có thể chuyên về một hạng mục như mộc xây dựng hoặc lắp đặt đường ống.',
  ],
  '11-9131.00': [
    'Trưởng bưu cục và giám sát dịch vụ bưu chính',
    'Lập kế hoạch và điều phối việc vận hành, hành chính và hỗ trợ tại bưu cục. Có thể phụ trách phân công, theo dõi công việc của nhân viên bưu chính tại cơ sở được giao.',
  ],
  '13-1081.00': [
    'Chuyên viên logistics',
    'Phân tích và điều phối hoạt động logistics của tổ chức trong suốt vòng đời sản phẩm. Công việc gồm tiếp nhận, phân phối, phân bổ nội bộ, giao hàng và xử lý nguồn lực khi kết thúc sử dụng.',
  ],
  '13-1131.00': [
    'Chuyên viên gây quỹ',
    'Tổ chức hoạt động gây quỹ và vận động đóng góp tiền hoặc hiện vật cho tổ chức. Có thể thiết kế tài liệu giới thiệu và giúp cộng đồng hiểu rõ hoạt động, mục tiêu và nhu cầu tài chính của tổ chức.',
  ],
  '15-1251.00': [
    'Lập trình viên máy tính',
    'Viết, chỉnh sửa và kiểm thử mã để ứng dụng máy tính hoạt động theo yêu cầu do nhóm phát triển hoặc bên liên quan đưa ra. Có thể viết chương trình để lưu trữ, tìm và truy xuất tài liệu hoặc dữ liệu.',
  ],
  '17-1022.00': [
    'Chuyên viên trắc địa',
    'Đo đạc chính xác và xác định ranh giới thửa đất. Cung cấp dữ liệu về vị trí, hình dạng, địa hình, độ cao, kích thước hoặc trọng lực phục vụ lập bản đồ, kỹ thuật, khai khoáng, đánh giá đất và xây dựng.',
  ],
  '17-2021.00': [
    'Kỹ sư nông nghiệp',
    'Vận dụng kỹ thuật và sinh học để giải quyết các vấn đề trong nông nghiệp. Công việc có thể liên quan đến máy móc, nguồn năng lượng, điện, công trình nông nghiệp, bảo vệ đất và nước hoặc chế biến nông sản.',
  ],
  '19-1012.00': [
    'Chuyên gia khoa học và công nghệ thực phẩm',
    'Ứng dụng hóa học, vi sinh và kỹ thuật để nghiên cứu cách chế biến và nguyên nhân thực phẩm hư hỏng. Phân tích thành phần, tìm nguồn thực phẩm mới và phát triển phương pháp chế biến, đóng gói, bảo quản và phân phối để thực phẩm an toàn, ngon và có lợi cho sức khỏe.',
  ],
  '19-1021.00': [
    'Nhà hóa sinh và lý sinh',
    'Nghiên cứu thành phần hóa học và các nguyên lý vật lý trong tế bào, sinh vật sống. Có thể tìm hiểu phản ứng liên quan đến trao đổi chất, sinh sản, tăng trưởng và di truyền, hoặc đánh giá tác động của thực phẩm, thuốc, huyết thanh và hormone lên mô và quá trình sống.',
  ],
  '19-1042.00': [
    'Nhà nghiên cứu y học',
    'Nghiên cứu bệnh ở người và cách cải thiện sức khỏe. Công việc có thể gồm nghiên cứu lâm sàng, nghiên cứu và phát triển hoặc các hoạt động liên quan. O*NET phân loại nhà dịch tễ học thành một nhóm riêng.',
  ],
  '19-3091.00': [
    'Nhà nhân học và khảo cổ học',
    'Nghiên cứu nguồn gốc, sự phát triển và hành vi của con người. Có thể tìm hiểu lối sống, ngôn ngữ và đặc điểm thể chất của các cộng đồng, hoặc khai quật, phân tích hiện vật như công cụ và đồ gốm để hiểu lịch sử, phong tục và đời sống trước đây.',
  ],
  '21-1092.00': [
    'Cán bộ giám sát thi hành án và chuyên viên hỗ trợ tái hòa nhập',
    'Cung cấp dịch vụ xã hội để hỗ trợ người đang bị giam giữ, chấp hành án dưới sự giám sát hoặc được tha tù có điều kiện. Có thể đề xuất kế hoạch phục hồi, biện pháp hỗ trợ, điều kiện tha tù cùng các yêu cầu học tập và việc làm.',
  ],
  '21-1094.00': [
    'Nhân viên y tế cộng đồng',
    'Hỗ trợ người dân xây dựng thói quen có lợi cho sức khỏe và kết nối với cơ sở y tế hoặc dịch vụ xã hội. Triển khai chương trình nâng cao sức khỏe, có thể tham gia đo huyết áp, sàng lọc tăng nhãn áp hoặc thính lực và thu thập dữ liệu về nhu cầu của cộng đồng.',
  ],
  '25-4012.00': [
    'Chuyên viên phụ trách bộ sưu tập',
    'Quản lý tác phẩm nghệ thuật, hiện vật lịch sử, đồ sưu tầm hoặc mẫu vật khoa học tại bảo tàng và các tổ chức tương tự. Có thể phụ trách hoạt động giáo dục, nghiên cứu hoặc phục vụ công chúng của đơn vị.',
  ],
  '25-4022.00': [
    'Thủ thư và chuyên viên quản lý bộ sưu tập tư liệu',
    'Quản lý thư viện hoặc bộ sưu tập tại trường học, bảo tàng hoặc doanh nghiệp. Công việc có thể gồm bổ sung, lập danh mục, quản lý việc mượn trả và hướng dẫn người đọc tra cứu sách, tạp chí, bản ghi, phim hoặc cơ sở dữ liệu.',
  ],
  '25-9042.00': [
    'Trợ giảng mầm non và phổ thông',
    'Hỗ trợ giáo viên mầm non, tiểu học hoặc trung học trong hoạt động giảng dạy. Giáo viên chịu trách nhiệm chính về thiết kế và triển khai chương trình. O*NET có mã riêng cho trợ giảng giáo dục đặc biệt.',
  ],
  '27-2031.00': [
    'Vũ công',
    'Biểu diễn các điệu múa trên sân khấu, trong chương trình phát sóng hoặc trước máy quay.',
  ],
  '27-2091.00': [
    'DJ biểu diễn trực tiếp',
    'Phát nhạc thu sẵn cho khán giả tại câu lạc bộ, tiệc hoặc sự kiện như đám cưới. Có thể phối nhạc, cắt hoặc lấy mẫu từ bản thu và đảm nhiệm vai trò dẫn chương trình.',
  ],
  '49-2011.00': [
    'Kỹ thuật viên sửa chữa máy tính, ATM và thiết bị văn phòng',
    'Sửa chữa, bảo trì hoặc lắp đặt máy tính, hệ thống xử lý văn bản, máy rút tiền tự động và các thiết bị điện tử văn phòng như máy photocopy hoặc máy fax.',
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
  readFileSync(resolveDataFile('career-dataset.json'), 'utf8'),
) as {
  careers: (SourceCareer & { sourceUrl: string })[];
  skills: SkillName[];
};
const viLocalizationPath = resolveDataFile('career-localization.vi.json');
const viCareers = new Map<string, { title: string; description: string }>(
  existsSync(viLocalizationPath)
    ? ((
        JSON.parse(readFileSync(viLocalizationPath, 'utf8')) as {
          careers?: { id: string; title: string; description: string }[];
        }
      ).careers?.map((career) => [
        career.id,
        { title: career.title, description: career.description },
      ]) ?? [])
    : [],
);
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

export function bilingualSkillLabel(skill: SkillName): string {
  const translated = localizedSkillName(skill.id);
  const source = sourceSkills.get(skill.id) ?? skill.name;
  if (translated && translated !== source) {
    return `${translated} (${source})`;
  }
  return localizeSkill(skill).name;
}

function localizeRoadmapSkillList(list: string): string | undefined {
  const labels = list.split(/,\s*/);
  const vietnamese: string[] = [];
  const english: string[] = [];
  for (const label of labels) {
    const skill = [...sourceSkills].find(([id, source]) => {
      const translated = localizedSkillName(id);
      return (
        translated &&
        (label === source ||
          label === translated ||
          label === `${translated} (${source})`)
      );
    });
    if (!skill) return;
    vietnamese.push(localizedSkillName(skill[0])!);
    english.push(skill[1]);
  }
  return `${new Intl.ListFormat('vi').format(vietnamese)} (${english.join(', ')})`;
}

export function localizeRoadmapTask(task: {
  title: string;
  skillId: string;
  kind: string;
}) {
  const { title, skillId, kind } = task;
  // ponytail: Saved tasks use fixed templates. Use structured skill IDs if task text becomes editable.
  if (kind === 'explore') {
    return title.replace(
      /kỹ năng trọng tâm(?: — ([^;]+)| \((.+)\)(?=, ghi lại))/,
      (match, current?: string, legacy?: string) => {
        const list = localizeRoadmapSkillList(current ?? legacy ?? '');
        return list ? `kỹ năng trọng tâm — ${list}` : match;
      },
    );
  }
  if (kind === 'project') {
    return title.replace(
      /bằng cách vận dụng ([^;]+)(?=; lưu sản phẩm)/,
      (match, labels: string) => {
        const list = localizeRoadmapSkillList(labels);
        return list ? `bằng cách vận dụng ${list}` : match;
      },
    );
  }
  const source = sourceSkills.get(skillId);
  const translated = localizedSkillName(skillId);
  if (source && translated) {
    if (kind === 'practice' && title.startsWith(`Luyện ${source}:`)) {
      return `Luyện ${translated}:${title.slice(`Luyện ${source}:`.length)}`;
    }
    const bilingual = `${translated} (${source})`;
    const prefix =
      kind === 'assess' ? 'Tự đánh giá ' : kind === 'practice' ? 'Luyện ' : '';
    if (
      prefix &&
      title.startsWith(prefix + source) &&
      !title.startsWith(prefix + bilingual)
    ) {
      return prefix + bilingual + title.slice(prefix.length + source.length);
    }
  }
  let next = title;
  if (kind === 'review') {
    next = next.replace(
      /(cập nhật lại điểm )([^;]+?)( trong hồ sơ)/,
      (match, before: string, skillPart: string, after: string) => {
        const list = localizeRoadmapSkillList(skillPart);
        if (list) return `${before}${list}${after}`;
        let localizedPart = skillPart;
        const ordered = [...sourceSkills.entries()].sort(
          (a, b) => b[1].length - a[1].length,
        );
        for (const [id, src] of ordered) {
          const vi = localizedSkillName(id);
          if (!vi || vi === src) continue;
          const escaped = src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          localizedPart = localizedPart.replace(
            new RegExp(`(?<!\\()\\b${escaped}\\b(?!\\))`, 'g'),
            `${vi} (${src})`,
          );
        }
        return `${before}${localizedPart}${after}`;
      },
    );
  }
  return kind === 'review'
    ? next.replace('cập nhật skills và', 'cập nhật kỹ năng và')
    : next;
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
  if (!keyword) return [];
  const filters: Array<{
    id: string;
    title: string;
    description: string;
    sourceVersion?: string;
    sourceUrl?: string | null;
  }> = [];
  for (const [id, words] of Object.entries(translations)) {
    if (!fold(words.join(' ')).includes(keyword)) continue;
    const original = originals.get(id);
    if (!original) continue;
    const { title, description, sourceVersion, sourceUrl } = original;
    filters.push({ id, title, description, sourceVersion, sourceUrl });
  }
  for (const [id, vi] of viCareers.entries()) {
    if (!fold(`${vi.title} ${vi.description}`).includes(keyword)) continue;
    filters.push({ id, title: vi.title, description: vi.description });
  }
  return filters;
}

export function matchesLocalizedCareer(career: SourceCareer, query: string) {
  const keyword = fold(query);
  const original = originalFor(career);
  const translated = original && translations[original.id];
  if (translated && fold(translated.join(' ')).includes(keyword)) return true;
  const vi = viCareers.get(career.id);
  if (
    vi &&
    vi.title === career.title &&
    vi.description === career.description
  ) {
    return fold(`${vi.title} ${vi.description}`).includes(keyword);
  }
  return false;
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
