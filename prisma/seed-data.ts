import type { Prisma } from '@prisma/client';

// Existing Vietnamese Holland content, moved unchanged from the original seed.
export const topCodeDescriptions = [
  {
    code: 'R',
    description:
      'Dành cho những người thích hành động, vận động, làm việc với máy móc, thiết bị, công cụ, kỹ thuật hoặc thiên nhiên. Phù hợp với công việc mang tính thực hành, ít lý thuyết, chú trọng kết quả cụ thể.',
  },
  {
    code: 'I',
    description:
      'Dành cho những người thích quan sát, học hỏi, tìm hiểu, phân tích, nghiên cứu và giải quyết vấn đề. Phù hợp với các công việc cần tư duy logic, phân tích dữ liệu, khoa học hoặc nghiên cứu chuyên sâu.',
  },
  {
    code: 'A',
    description:
      'Dành cho những người có khả năng sáng tạo, trực giác và biểu đạt cảm xúc, thích cái đẹp, nghệ thuật và sự tự do. Phù hợp với các lĩnh vực thiết kế, nghệ thuật, sáng tác, truyền thông sáng tạo.',
  },
  {
    code: 'S',
    description:
      'Dành cho những người thích làm việc với con người, giúp đỡ, hỗ trợ, giảng dạy, chăm sóc hoặc truyền đạt thông tin. Phù hợp với các nghề giáo dục, tư vấn, y tế, dịch vụ cộng đồng.',
  },
  {
    code: 'E',
    description:
      'Dành cho những người thích dẫn dắt, thuyết phục, lãnh đạo và ra quyết định, có tham vọng và mục tiêu rõ ràng. Phù hợp với các vai trò quản lý, kinh doanh, bán hàng, khởi nghiệp.',
  },
  {
    code: 'C',
    description:
      'Dành cho những người thích làm việc có trật tự, quy trình rõ ràng, xử lý dữ liệu, con số và hồ sơ. Phù hợp với các công việc hành chính, kế toán, tài chính, văn phòng.',
  },
];

export const topCodeProfiles: Prisma.TopCodeCreateInput[] = [
  {
    code: 'R',
    title: 'KỸ SƯ',
    personality: [
      'Thích chơi lắp ghép, ghép hình, thích nghịch những đồ dùng trong nhà, tháo lắp các đồ kĩ thuật, điện tử như điện, máy tính…',
      'Thích những môn học thực hành, môn kĩ thuật, không thích học lí thuyết',
      'Thích khám phá, sử dụng máy móc, đồ vật',
      'Thích vận động, làm việc ngoài trời',
      'Thành thật và rất thực tế',
    ],
    strengths: [
      'Có khả năng thực hiện các qui trình kĩ thuật, qui định, làm việc theo những chỉ dẫn cụ thể, rành mạch',
      'Tính kỷ luật cao',
      'Dễ thích nghi công nghệ',
      'Phong cách ổn định',
    ],
    weaknesses: [
      'Áp lực deadline',
      'Ít bộc lộ cảm xúc',
      'Ngại giao tiếp',
      'Cần học cách trình bày',
    ],
    careers: [
      'Kỹ sư CNTT/Phần mềm',
      'Kỹ sư Điện tử',
      'Kỹ sư Cơ khí',
      'Kỹ sư Xây dựng',
      'Kỹ sư AI/Data',
    ],
  },
  {
    code: 'I',
    title: 'NGHIÊN CỨU',
    personality: [
      'Tư duy logic, hay đặt câu hỏi',
      'Cẩn trọng, chú ý chi tiết',
      'Ham học hỏi, tự học cao',
      'Làm việc có hệ thống',
    ],
    strengths: [
      'Phân tích thấu đáo',
      'Hạn chế sai sót',
      'Kiên trì dài hạn',
      'Dựa trên bằng chứng',
    ],
    weaknesses: [
      'Quá chú trọng chi tiết',
      'Ra quyết định chậm',
      'Ít linh hoạt',
      'Trình bày chưa ngắn gọn',
    ],
    careers: [
      'Nghiên cứu viên',
      'Phân tích dữ liệu/Thị trường',
      'Giảng dạy/Học thuật',
      'Phát triển sản phẩm R&D',
      'Kiểm định chất lượng',
    ],
  },
  {
    code: 'A',
    title: 'NGHỆ THUẬT',
    personality: [
      'Sáng tạo, giàu cảm xúc',
      'Nhạy cảm, tinh tế',
      'Cá tính, cái tôi riêng',
      'Linh hoạt, ghét khuôn mẫu',
    ],
    strengths: [
      'Ý tưởng mới mẻ',
      'Thẩm mỹ tốt',
      'Thích nghi phong cách mới',
      'Truyền tải thông điệp qua hình ảnh/âm thanh',
    ],
    weaknesses: [
      'Dễ bị chi phối cảm xúc',
      'Khó theo khuôn khổ',
      'Quản lý thời gian kém',
      'Thiếu thực tế',
    ],
    careers: [
      'Thiết kế đồ họa/UI/UX',
      'Nhiếp ảnh/Quay phim',
      'Copywriter/Biên kịch',
      'Âm nhạc/Diễn xuất',
      'Thời trang/Kiến trúc',
    ],
  },
  {
    code: 'S',
    title: 'XÃ HỘI',
    personality: [
      'Hướng ngoại, thích giao tiếp',
      'Đồng cảm, thấu hiểu',
      'Tư duy phản biện xã hội',
      'Linh hoạt xử lý tình huống',
    ],
    strengths: [
      'Tạo thiện cảm tốt',
      'Làm việc nhóm hiệu quả',
      'Thích nghi nhanh',
      'Nhìn nhận vấn đề đa chiều',
    ],
    weaknesses: [
      'Dễ bị ảnh hưởng cảm xúc',
      'Khó khách quan tuyệt đối',
      'Ra quyết định chậm',
      'Dễ bị stress do hỗ trợ người khác',
    ],
    careers: [
      'Tư vấn tâm lý',
      'Giáo dục/Đào tạo',
      'Nhân sự (HR)',
      'Truyền thông/PR',
      'Chăm sóc khách hàng',
      'Quản lý dự án phi lợi nhuận',
    ],
  },
  {
    code: 'E',
    title: 'LÃNH ĐẠO',
    personality: [
      'Tự tin, quyết đoán',
      'Có tầm nhìn dẫn dắt',
      'Thuyết phục tốt',
      'Dám nghĩ dám làm',
    ],
    strengths: [
      'Dẫn dắt tập thể',
      'Ra quyết định nhanh',
      'Chiến lược dài hạn',
      'Truyền cảm hứng',
    ],
    weaknesses: [
      'Dễ áp đặt ý kiến',
      'Áp lực trách nhiệm lớn',
      'Thiếu kiên nhẫn',
      'Dễ mất cân bằng công việc',
    ],
    careers: [
      'Quản lý/Trưởng nhóm',
      'Giám đốc/Founder',
      'Quản trị dự án/Sản phẩm',
      'Trưởng phòng Kinh doanh/Marketing',
    ],
  },
  {
    code: 'C',
    title: 'NGHIỆP VỤ',
    personality: [
      'Cẩn thận, tỉ mỉ',
      'Tuân thủ quy trình',
      'Thực tế, ổn định',
      'Kiên nhẫn, bền bỉ',
    ],
    strengths: [
      'Chính xác cao',
      'Kỷ luật cao',
      'An toàn và hiệu quả',
      'Trách nhiệm',
    ],
    weaknesses: [
      'Thiếu linh hoạt',
      'Dễ nhàm chán',
      'Thụ động',
      'Ngại thử thách mới',
    ],
    careers: [
      'Kế toán/Kiểm toán',
      'Hành chính văn phòng',
      'Ngân hàng/Bảo hiểm',
      'Thư ký/Trợ lý',
      'Kiểm soát quy trình',
    ],
  },
];

export const hollandQuestions: Prisma.QuestionCreateManyInput[] = [
  // ================= R – REALISTIC =================
  // PERSONA
  { content: 'Chơi thể thao', type: 'R', dimension: 'PERSONA' },
  { content: 'Tham gia du lịch mạo hiểm', type: 'R', dimension: 'PERSONA' },

  // ABILITY
  {
    content: 'Sửa chữa đồ vật gia dụng trong gia đình',
    type: 'R',
    dimension: 'ABILITY',
  },
  {
    content: 'Lắp ráp máy tính, điện tử, linh kiện',
    type: 'R',
    dimension: 'ABILITY',
  },

  // INTEREST
  {
    content: 'Trồng và cắt tỉa hoa, cây cảnh',
    type: 'R',
    dimension: 'INTEREST',
  },
  {
    content: 'Sửa xe đạp, xe máy (các lỗi nhỏ)',
    type: 'R',
    dimension: 'INTEREST',
  },

  // ================= I – INVESTIGATIVE =================
  // PERSONA
  {
    content: 'Tìm hiểu cách thức hoạt động của não bộ, thần kinh',
    type: 'I',
    dimension: 'PERSONA',
  },
  { content: 'Nghiên cứu tâm lý con người', type: 'I', dimension: 'PERSONA' },

  // ABILITY
  {
    content: 'Tìm hiểu nguồn gốc của dịch bệnh và loài người',
    type: 'I',
    dimension: 'ABILITY',
  },
  {
    content: 'Nghiên cứu và thực hiện thí nghiệm hóa học',
    type: 'I',
    dimension: 'ABILITY',
  },

  // INTEREST
  {
    content: 'Đọc sách, tạp chí về những phát hiện khoa học mới',
    type: 'I',
    dimension: 'INTEREST',
  },
  {
    content: 'Tìm hiểu về các hành tinh, vì sao, vũ trụ',
    type: 'I',
    dimension: 'INTEREST',
  },

  // ================= A – ARTISTIC =================
  // PERSONA
  { content: 'Ca hát, khiêu vũ, nhảy múa', type: 'A', dimension: 'PERSONA' },
  {
    content: 'Nêu quan điểm, suy nghĩ nghệ thuật qua tác phẩm',
    type: 'A',
    dimension: 'PERSONA',
  },

  // ABILITY
  {
    content: 'Thiết kế một tác phẩm nghệ thuật, tranh, ảnh',
    type: 'A',
    dimension: 'ABILITY',
  },
  { content: 'Soạn hoặc chơi một bản nhạc', type: 'A', dimension: 'ABILITY' },

  // INTEREST
  { content: 'Vẽ minh họa', type: 'A', dimension: 'INTEREST' },
  { content: 'Xây dựng phim truyện', type: 'A', dimension: 'INTEREST' },

  // ================= S – SOCIAL =================
  // PERSONA
  {
    content: 'Giúp đỡ người khác đang gặp vấn đề cá nhân',
    type: 'S',
    dimension: 'PERSONA',
  },
  {
    content: 'Lắng nghe tâm sự, vấn đề cá nhân của người khác',
    type: 'S',
    dimension: 'PERSONA',
  },

  // ABILITY
  {
    content: 'Tư vấn, hướng dẫn công việc cho người khác',
    type: 'S',
    dimension: 'ABILITY',
  },
  {
    content: 'Giải quyết mâu thuẫn giữa mọi người',
    type: 'S',
    dimension: 'ABILITY',
  },

  // INTEREST
  {
    content: 'Tham gia, giúp đỡ trong dự án phát triển cộng đồng',
    type: 'S',
    dimension: 'INTEREST',
  },
  { content: 'Kết nối mọi người với nhau', type: 'S', dimension: 'INTEREST' },

  // ================= E – ENTERPRISING =================
  // PERSONA
  {
    content: 'Tổ chức chuyến đi chơi cho một nhóm người',
    type: 'E',
    dimension: 'PERSONA',
  },
  {
    content: 'Thuyết phục người khác theo ý mình',
    type: 'E',
    dimension: 'PERSONA',
  },

  // ABILITY
  {
    content: 'Điều hành nhân sự trong một nhóm, dự án hoặc tổ chức',
    type: 'E',
    dimension: 'ABILITY',
  },
  {
    content: 'Lên kế hoạch làm việc cho người khác',
    type: 'E',
    dimension: 'ABILITY',
  },

  // INTEREST
  {
    content: 'Tham gia ban đại diện học sinh ở trường',
    type: 'E',
    dimension: 'INTEREST',
  },
  {
    content: 'Kiếm tiền bằng cách làm thêm, kinh doanh',
    type: 'E',
    dimension: 'INTEREST',
  },

  // ================= C – CONVENTIONAL =================
  // PERSONA
  {
    content: 'Dò lỗi chính tả trong văn bản, bài viết',
    type: 'C',
    dimension: 'PERSONA',
  },
  {
    content: 'Hoàn tất bài tập theo đúng hạn được giao',
    type: 'C',
    dimension: 'PERSONA',
  },

  // ABILITY
  {
    content: 'Lập kế hoạch, tính toán ngân sách thu chi',
    type: 'C',
    dimension: 'ABILITY',
  },
  {
    content: 'Làm thủ quỹ, thống kê chi tiêu',
    type: 'C',
    dimension: 'ABILITY',
  },

  // INTEREST
  { content: 'Giữ và sắp xếp hồ sơ', type: 'C', dimension: 'INTEREST' },
  { content: 'Tạo báo cáo chi tiết', type: 'C', dimension: 'INTEREST' },
];

export const hollandCases: Prisma.HollandCaseCreateInput[] = [
  {
    condition: 'ALL_HIGH',
    code: 'ALL_HIGH',
    title: 'NĂNG LỰC TOÀN DIỆN',
    personality: [
      'Có khả năng phát triển ở nhiều lĩnh vực khác nhau',
      'Dễ thích nghi với môi trường và công việc mới',
      'Linh hoạt trong tư duy và định hướng nghề nghiệp',
    ],
    strengths: [
      'Có thể đạt kết quả tốt ở nhiều lĩnh vực',
      'Khả năng học hỏi nhanh',
      'Phù hợp với nhiều môi trường làm việc',
    ],
    weaknesses: [
      'Dễ phân vân khi lựa chọn ngành nghề',
      'Có thể thiếu định hướng rõ ràng',
    ],
    careers: [
      'Có thể phù hợp với nhiều nhóm ngành khác nhau',
      'Nên lựa chọn theo đam mê và môi trường phát triển',
    ],
  },
  {
    condition: 'ALL_LOW',
    code: 'ALL_LOW',
    title: 'CHƯA RÕ ĐỊNH HƯỚNG',
    personality: [
      'Có đặc điểm ở nhiều nhóm tính cách nhưng chưa nổi bật',
      'Đang trong giai đoạn khám phá bản thân',
    ],
    strengths: [
      'Có tiềm năng phát triển đa dạng',
      'Dễ thích nghi khi trải nghiệm môi trường mới',
    ],
    weaknesses: [
      'Chưa xác định rõ sở thích và năng lực chính',
      'Dễ bị ảnh hưởng bởi môi trường xung quanh',
    ],
    careers: [
      'Nên tham gia hoạt động trải nghiệm nghề nghiệp',
      'Thử sức ở nhiều lĩnh vực để tìm ra định hướng phù hợp',
    ],
  },
  {
    condition: 'R_S',
    code: 'OPPOSITE_RS',
    title: 'KỸ THUẬT – XÃ HỘI ĐỐI LẬP',
    personality: [
      'Yêu thích công nghệ, máy móc',
      'Đồng thời quan tâm đến con người và giao tiếp xã hội',
    ],
    strengths: [
      'Có thể kết hợp kỹ thuật với kỹ năng làm việc với con người',
      'Phù hợp với công việc vừa chuyên môn vừa hỗ trợ cộng đồng',
    ],
    weaknesses: [
      'Có thể mâu thuẫn giữa làm việc độc lập và tương tác xã hội',
      'Khó lựa chọn môi trường làm việc phù hợp',
    ],
    careers: [
      'Kỹ sư hỗ trợ kỹ thuật',
      'Giáo viên kỹ thuật',
      'Chuyên viên đào tạo công nghệ',
    ],
  },
  {
    condition: 'I_E',
    code: 'OPPOSITE_IE',
    title: 'NGHIÊN CỨU – QUẢN LÝ ĐỐI LẬP',
    personality: [
      'Có khả năng phân tích sâu và tư duy logic',
      'Đồng thời có xu hướng lãnh đạo và quản lý',
    ],
    strengths: [
      'Kết hợp tốt giữa phân tích chuyên môn và dẫn dắt đội nhóm',
      'Có tiềm năng trở thành lãnh đạo chuyên môn',
    ],
    weaknesses: [
      'Có thể mâu thuẫn giữa suy nghĩ kỹ lưỡng và hành động nhanh',
      'Dễ bị áp lực khi phải cân bằng hai vai trò',
    ],
    careers: ['Quản lý dự án kỹ thuật', 'Product Manager', 'Trưởng nhóm R&D'],
  },
  {
    condition: 'A_C',
    code: 'OPPOSITE_AC',
    title: 'NGHỆ THUẬT – NGHIỆP VỤ ĐỐI LẬP',
    personality: [
      'Có tư duy sáng tạo và cảm hứng nghệ thuật',
      'Đồng thời có khả năng làm việc theo quy trình và kế hoạch',
    ],
    strengths: [
      'Có thể sáng tạo nhưng vẫn giữ được tính hệ thống',
      'Phù hợp với công việc sáng tạo có cấu trúc rõ ràng',
    ],
    weaknesses: [
      'Dễ mâu thuẫn giữa tự do sáng tạo và kỷ luật công việc',
      'Có thể gặp khó khăn khi phải chọn phong cách làm việc',
    ],
    careers: ['UI/UX Designer', 'Creative Planner', 'Content Strategist'],
  },
];

export const hollandPriorities: Prisma.PriorityCreateManyInput[] = [
  { type: 'R', priority: 1 },
  { type: 'I', priority: 2 },
  { type: 'A', priority: 3 },
  { type: 'S', priority: 4 },
  { type: 'E', priority: 5 },
  { type: 'C', priority: 6 },
];
