import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { compare } from 'bcrypt';
import { RedisService } from '../../core/redis/redis.service';
import { AvatarService } from './avatar.service';
import { UsersRepository } from './users.repository';
import { UpdateUserDto } from './dto/update-user.dto';
import { mapUserToProfileDto } from './user.mapper';
import { JourneyClient } from '../journey';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  constructor(
    private readonly usersRepository: UsersRepository,
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly avatarService?: AvatarService,
    @Optional() private readonly journey?: JourneyClient,
  ) {}

  async findById(id: number) {
    // Read authoritative data: cache fills racing with PATCH can restore stale profiles.
    const user = await this.usersRepository.findById(id);
    if (!user) throw new NotFoundException('User not found');
    return mapUserToProfileDto(user);
  }

  async update(id: number, updateUserDto: UpdateUserDto) {
    // Explicit allowlist also protects callers outside the HTTP validation boundary.
    const {
      fullname,
      phone,
      address,
      gender,
      class: schoolClass,
    } = updateUserDto;
    try {
      const user = await this.usersRepository.update(id, {
        fullname,
        phone,
        address,
        gender,
        class: schoolClass,
      });
      // AI context is read from DB now; failed legacy cleanup cannot undo PATCH.
      if (this.redisService) {
        await this.redisService
          .del(`user-context-${id}`)
          .catch(() => undefined);
        await this.redisService.del(`user:${id}`).catch(() => undefined);
      }
      return mapUserToProfileDto(user);
    } catch (error) {
      if (error.code === 'P2025') throw new NotFoundException('User not found');
      throw error;
    }
  }

  async deleteAccount(userId: number, password: string) {
    const user = await this.usersRepository.findById(userId);
    if (!user) throw new NotFoundException('User not found');
    const valid = await compare(password, user.password);
    if (!valid) {
      throw new UnauthorizedException('Mật khẩu xác nhận không đúng.');
    }
    // Journey and chat history live at AI-Service: erase them first, or keep the account.
    if (!this.journey)
      throw new ServiceUnavailableException('AI account deletion unavailable');
    await this.journey.eraseIfConfigured(userId);
    const deleted = await this.usersRepository.deleteAccountData(userId);
    if (!deleted) throw new NotFoundException('User not found');
    if (this.redisService) {
      for (const key of [
        `user-context-${userId}`,
        `user:${userId}`,
        `chat:daily-quota:${userId}`,
      ]) {
        await this.redisService
          .del(key)
          .catch(() =>
            this.logger.error(`Account deletion cleanup failed: Redis ${key}`),
          );
      }
    }
    if (this.avatarService) {
      await this.avatarService
        .remove(userId)
        .catch(() =>
          this.logger.error(
            `Account deletion cleanup failed: avatar for user ${userId}`,
          ),
        );
    }
    return { deleted: true };
  }
}
