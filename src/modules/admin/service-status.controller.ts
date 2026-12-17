import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../../core/types/user.type';

const TIMEOUT_MS = 3000;
const dependencies = [
  { key: 'chatbot', label: 'Trợ lý AIHN', url: 'AI_HTTP_URL' },
  { key: 'knowledge', label: 'Kho tri thức', url: 'ETL_HTTP_URL' },
];

/** Whether the internal services answer their own health check. */
@ApiTags('admin')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/services')
export class ServiceStatusController {
  constructor(private readonly config: ConfigService) {}

  @Get()
  async services() {
    const checked = await Promise.all(
      dependencies.map(async ({ key, label, url }) => {
        const problem = await this.problem(this.config.get<string>(url));
        return {
          key,
          label,
          status: problem ? ('down' as const) : ('up' as const),
          detail: problem,
        };
      }),
    );
    return [
      { key: 'backend', label: 'Backend', status: 'up' as const, detail: null },
      ...checked,
    ];
  }

  private async problem(base: string | undefined): Promise<string | null> {
    if (!base) return 'Chưa cấu hình địa chỉ dịch vụ ở Backend.';
    try {
      const response = await fetch(`${base.replace(/\/$/, '')}/health`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await response.body?.cancel();
      return response.ok ? null : 'Dịch vụ đang chạy nhưng tự báo có lỗi.';
    } catch {
      return 'Dịch vụ không phản hồi.';
    }
  }
}
