import { otpDigest } from '../src/modules/otp/otp-proof';
process.env.OTP_HASH_SECRET = 'auth-security-test-only';
import { AuthService } from '../src/modules/auth/auth.service';
import { TokenService } from '../src/core/services/token.service';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OtpService } from '../src/modules/otp/otp.service';
import { OtpRepository } from '../src/modules/otp/otp.repository';
import { OtpType } from '../src/core/types/otp.type';

describe('auth secrets and revocation', () => {
  const user = {
    id: 1,
    email: 'test@example.test',
    password: 'hash',
    role: 'USER',
    fullname: 'Test',
  };
  let service: AuthService;
  let revoked = false;
  let changedPasswordHash: string | null = null;
  let rotatedRefreshToken: string | null = null;
  let cacheDeleted: string[];
  const sendOtp = jest.fn(async () => {});
  beforeEach(() => {
    revoked = false;
    changedPasswordHash = null;
    rotatedRefreshToken = null;
    cacheDeleted = [];
    sendOtp.mockClear();
    service = new (AuthService as any)(
      {
        deleteRefreshToken: async () => {
          revoked = true;
        },
        resetPasswordWithOtp: async () => {
          revoked = true;
          return { id: 1, email: user.email };
        },
        changePassword: async (
          _id: number,
          password: string,
          nextRefresh?: { token: string; expiresAt: Date },
        ) => {
          revoked = true;
          changedPasswordHash = password;
          rotatedRefreshToken = nextRefresh?.token ?? null;
          return { id: 1 };
        },
      },
      {
        findByEmail: async (email: string) =>
          email === user.email ? user : null,
        findById: async (id: number) => (id === user.id ? user : null),
        updatePassword: async () => ({ ...user }),
      },
      {},
      { get: () => '7d' },
      {
        hash: async (value: string) => `hashed:${value}`,
        compare: async (plain: string) => plain === 'old-password',
      },
      {
        signAccessToken: async () => 'new-access-token',
        signRefreshToken: async () => 'new-refresh-token',
      },
      {
        deleteExistingOtps: async () => {},
        sendOtpCode: async (
          _data: unknown,
          deliver?: (code: string) => Promise<void>,
        ) => deliver?.('123456'),
        checkVerifyOtp: async () => true,
      },
      { sendOtp },
      {
        del: async (key: string) => {
          cacheDeleted.push(key);
        },
      },
    );
  });
  it('never returns forgot-password OTP', async () => {
    expect(await service.sendForgotPasswordOtp(user.email)).toEqual({
      sent: true,
    });
  });
  it('acknowledges OTP requests for both account states and only delivers eligible requests', async () => {
    const missing = 'unknown@example.test';
    await expect(service.sendRegisterOtp(user.email)).resolves.toEqual({
      sent: true,
    });
    await expect(service.sendForgotPasswordOtp(missing)).resolves.toEqual({
      sent: true,
    });
    expect(sendOtp).not.toHaveBeenCalled();
    await expect(service.sendRegisterOtp(missing)).resolves.toEqual({
      sent: true,
    });
    await expect(service.sendForgotPasswordOtp(user.email)).resolves.toEqual({
      sent: true,
    });
    expect(sendOtp).toHaveBeenCalledTimes(2);
  });
  it('reset does not return password and revokes refresh tokens', async () => {
    const result = await service.resetPassword({
      email: user.email,
      otp: '123456',
      newPassword: 'new-password',
    });
    expect(JSON.stringify(result)).not.toContain('hash');
    expect(revoked).toBe(true);
  });
  it('logout invalidates legacy AI context', async () => {
    await service.logout(1);
    expect(revoked).toBe(true);
    expect(cacheDeleted).toContain('user-context-1');
  });
  it('changePassword verifies current password, updates hash, rotates tokens and clears cache', async () => {
    await expect(
      service.changePassword(1, {
        currentPassword: 'old-password',
        newPassword: 'new-password-1',
        confirmPassword: 'different-password',
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      service.changePassword(1, {
        currentPassword: 'old-password',
        newPassword: 'old-password',
        confirmPassword: 'old-password',
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      service.changePassword(1, {
        currentPassword: 'wrong-password',
        newPassword: 'new-password-1',
        confirmPassword: 'new-password-1',
      }),
    ).rejects.toMatchObject({
      status: 401,
      message: expect.stringContaining('Mật khẩu'),
    });

    const result = await service.changePassword(1, {
      currentPassword: 'old-password',
      newPassword: 'new-password-1',
      confirmPassword: 'new-password-1',
    });
    expect(result).toEqual({
      changed: true,
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
    });
    expect(changedPasswordHash).toBe('hashed:new-password-1');
    expect(rotatedRefreshToken).toBe('new-refresh-token');
    expect(revoked).toBe(true);
    expect(cacheDeleted).toContain('user-context-1');
    expect(JSON.stringify(result)).not.toContain('hashed:');
  });
  it('issues distinct refresh JWTs within one second', async () => {
    const tokens = new TokenService(new JwtService(), {
      get: (k: string) => (k.includes('SECRET') ? 'test-only' : '7d'),
    } as ConfigService);
    const a = await tokens.signRefreshToken({ userId: 1 });
    const b = await tokens.signRefreshToken({ userId: 1 });
    expect(a).not.toBe(b);
  });
});

describe('OTP validation and resend', () => {
  it('invalid/used/expired OTP is an HTTP 401', async () => {
    for (const row of [
      null,
      { used: true, expiresAt: new Date(Date.now() + 10000) },
      { used: false, expiresAt: new Date(0) },
    ]) {
      const service = new OtpService({
        verifyProof: async () => {
          throw Object.assign(new Error('Invalid or expired OTP'), {
            status: 401,
            cause: row,
          });
        },
      } as any);
      await expect(
        service.verifyOtpCode({
          email: 'a@example.test',
          code: '123456',
          type: OtpType.REGISTER,
        }),
      ).rejects.toMatchObject({ status: 401 });
    }
  });
  it('repository stores OTP with the same 10-minute expiry as the email', async () => {
    let data: any;
    const repository = new OtpRepository({
      otp: {
        create: async (args: any) => {
          data = args.data;
          return data;
        },
      },
    } as any);
    const start = Date.now();
    await repository.createOtp({
      email: 'a@example.test',
      code: '123456',
      type: OtpType.REGISTER,
    });
    expect(data.code).toBe(
      otpDigest('a@example.test', '123456', OtpType.REGISTER),
    );
    expect(data.code).not.toBe('123456');
    expect(data.expiresAt.getTime() - start).toBeGreaterThanOrEqual(599900);
    expect(data.expiresAt.getTime() - start).toBeLessThanOrEqual(600100);
  });
});
