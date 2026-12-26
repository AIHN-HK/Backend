import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

import { AuthAccessService } from './auth-access.service';
import { AuthRepository } from './auth.repository';
import { UsersRepository } from '../users';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { HashingService } from 'src/core/services/hash.service';
import { TokenService } from 'src/core/services/token.service';
import { OtpService } from '../otp';
import { OtpType } from 'src/core/types/otp.type';
import { ResetPasswordDto } from './dto/reset_password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { MailService } from 'src/core/services/mail_service';
import { RedisService } from 'src/core/redis/redis.service';
// import { RegisterLockService } from './register-lock.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly authRepository: AuthRepository,
    private readonly usersRepository: UsersRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly hashService: HashingService,
    private readonly tokenService: TokenService,
    private readonly otpService: OtpService,
    private readonly mailService: MailService,
    private readonly redisService: RedisService,
    private readonly access: AuthAccessService,
    // private readonly registerLockService: RegisterLockService,
  ) {}
  async sendRegisterOtp(email: string) {
    const existingUser = await this.usersRepository.findByEmail(email);
    await this.otpService.sendOtpCode(
      { email, type: OtpType.REGISTER },
      existingUser ? undefined : (otp) => this.mailService.sendOtp(email, otp),
    );
    return { sent: true };
  }
  async sendForgotPasswordOtp(email: string) {
    const existingUser = await this.usersRepository.findByEmail(email);
    if (
      !existingUser &&
      this.configService.get<string>('NODE_ENV') === 'development' &&
      this.configService.get<boolean>('RECOVERY_REVEAL_MISSING_ACCOUNT') ===
        true
    ) {
      throw new NotFoundException({
        code: 'RECOVERY_ACCOUNT_NOT_FOUND',
        message: 'Email này chưa có tài khoản. Kiểm tra email hoặc đăng ký.',
      });
    }
    await this.otpService.sendOtpCode(
      { email, type: OtpType.FORGOT_PASSWORD },
      existingUser ? (otp) => this.mailService.sendOtp(email, otp) : undefined,
    );
    return { sent: true };
  }
  async verifyOtpForgetPassword(email: string, otp: string) {
    const valid = await this.otpService.verifyOtpCode({
      email,
      code: otp,
      type: OtpType.FORGOT_PASSWORD,
    });
    if (!valid) {
      throw new UnauthorizedException('Invalid OTP code');
    }
    return true;
  }
  async resetPassword(data: ResetPasswordDto) {
    const user = await this.usersRepository.findByEmail(data.email);

    if (!user) {
      throw new UnauthorizedException('Invalid or expired OTP');
    }
    const hashedPassword = await this.hashService.hash(data.newPassword);
    await this.authRepository.resetPasswordWithOtp(
      user.id,
      data.email,
      data.otp,
      hashedPassword,
      () => this.access.revoke(user.id),
    );
    await this.invalidateContext(user.id);
    return { reset: true };
  }

  async changePassword(userId: number, data: ChangePasswordDto) {
    if (data.newPassword !== data.confirmPassword) {
      throw new BadRequestException('Hai mật khẩu mới chưa khớp.');
    }
    if (data.currentPassword === data.newPassword) {
      throw new BadRequestException(
        'Mật khẩu mới phải khác mật khẩu hiện tại.',
      );
    }

    const user = await this.usersRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const isCurrentValid = await this.hashService.compare(
      data.currentPassword,
      user.password,
    );
    if (!isCurrentValid) {
      throw new UnauthorizedException('Mật khẩu hiện tại không đúng.');
    }

    const hashedPassword = await this.hashService.hash(data.newPassword);
    const payload = { userId: user.id, email: user.email, role: user.role };
    const refreshToken = await this.tokenService.signRefreshToken(payload);
    const expiresAt = this.calculateExpirationDate(
      this.configService.get<string>('JWT_REFRESH_EXPIRATION'),
    );

    let cutoff = 0;
    await this.authRepository.changePassword(
      user.id,
      hashedPassword,
      { token: refreshToken, expiresAt },
      async () => {
        cutoff = await this.access.revoke(user.id);
      },
    );
    const accessPayload = {
      ...payload,
      sessionStartedAtMs: Math.max(Date.now(), cutoff + 1),
    };
    const accessToken = await this.tokenService.signAccessToken(accessPayload);
    await this.invalidateContext(user.id);

    return {
      changed: true,
      accessToken,
      refreshToken,
    };
  }

  async register(registerDto: RegisterDto) {
    if (new Date(registerDto.yob) > new Date())
      throw new BadRequestException('Date of birth must not be in the future');
    const hashedPassword = await this.hashService.hash(registerDto.password);
    try {
      const user = await this.authRepository.registerWithOtp(
        {
          email: registerDto.email,
          password: hashedPassword,
          fullname: registerDto.fullname,
          yob: new Date(registerDto.yob),
          phone: registerDto.phone,
        },
        registerDto.otpCode,
      );
      return { user };
    } catch (error) {
      if (error.code === 'P2002')
        throw new ConflictException('Email already exists');
      throw error;
    }
  }

  async login(loginDto: LoginDto) {
    const refund = await this.access.reserveLogin(loginDto.email);
    const startedAt = Date.now();
    const user = await this.usersRepository.findByEmail(loginDto.email);

    if (!user) {
      throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu');
    }

    const isPasswordValid = await this.hashService.compare(
      loginDto.password,
      user.password,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu');
    }

    await refund();
    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.role,
      startedAt,
    );
    return {
      user: {
        id: user.id,
        email: user.email,
        fullname: user.fullname,
        role: user.role,
      },
      ...tokens,
    };
  }

  async refreshTokens(refreshToken: string, userId: number) {
    const startedAt = Date.now();
    const storedToken = await this.authRepository.findRefreshToken(
      refreshToken,
      userId,
    );

    if (!storedToken || storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = storedToken.user;
    if (!user) throw new UnauthorizedException('User not found');

    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.role,
      startedAt,
      false,
    );
    await this.authRepository.rotateRefreshToken(user.id, refreshToken, {
      token: tokens.refreshToken,
      expiresAt: this.calculateExpirationDate(
        this.configService.get<string>('JWT_REFRESH_EXPIRATION'),
      ),
    });

    return { ...tokens };
  }

  async logout(id: number) {
    await this.authRepository.deleteRefreshToken(id, () =>
      this.access.revoke(id),
    );
    await this.invalidateContext(id);
  }

  private async invalidateContext(id: number) {
    // Legacy context is no longer read; cache failure must not undo a completed auth write.
    await this.redisService.del(`user-context-${id}`).catch(() => undefined);
    await this.redisService.del(`user:${id}`).catch(() => undefined);
  }

  private async generateTokens(
    userId: number,
    email: string,
    role: string,
    sessionStartedAtMs: number,
    persist = true,
  ) {
    const payload = { userId, email, role };
    const accessPayload = { ...payload, sessionStartedAtMs };

    const [accessToken, refreshToken] = await Promise.all([
      this.tokenService.signAccessToken(accessPayload),
      this.tokenService.signRefreshToken(payload),
    ]);

    const refreshExpiration = this.configService.get<string>(
      'JWT_REFRESH_EXPIRATION',
    );
    const expiresAt = this.calculateExpirationDate(refreshExpiration);

    if (persist)
      await this.authRepository.TransactionRefreshToken(userId, {
        token: refreshToken,
        expiresAt,
      });
    return {
      accessToken,
      refreshToken,
    };
  }

  private calculateExpirationDate(expiration: string): Date {
    const now = new Date();
    const match = expiration.match(/^(\d+)([smhd])$/);

    if (!match) {
      throw new Error('Invalid expiration format');
    }

    const value = parseInt(match[1], 10);
    const unit = match[2];

    switch (unit) {
      case 's':
        return new Date(now.getTime() + value * 1000);
      case 'm':
        return new Date(now.getTime() + value * 60 * 1000);
      case 'h':
        return new Date(now.getTime() + value * 60 * 60 * 1000);
      case 'd':
        return new Date(now.getTime() + value * 24 * 60 * 60 * 1000);
      default:
        throw new Error('Invalid expiration unit');
    }
  }
}
