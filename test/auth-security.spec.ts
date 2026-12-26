import { ChangePasswordDto } from '../src/modules/auth/dto/change-password.dto';
import { configValidationSchema } from '../src/core/config/config.validation';
import { validate } from 'class-validator';
import { AuthAccessService } from '../src/modules/auth/auth-access.service';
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
  const revokeAccess = jest.fn(async () => Date.now());
  const sendOtp = jest.fn(async () => {});
  beforeEach(() => {
    revoked = false;
    revokeAccess.mockClear();
    changedPasswordHash = null;
    rotatedRefreshToken = null;
    cacheDeleted = [];
    sendOtp.mockClear();
    service = new (AuthService as any)(
      {
        deleteRefreshToken: async (_, revokeAccess) => {
          await revokeAccess();
          revoked = true;
        },
        resetPasswordWithOtp: async (
          _id,
          _email,
          _otp,
          _password,
          revokeAccess,
        ) => {
          await revokeAccess();
          revoked = true;
          return { id: 1, email: user.email };
        },
        changePassword: async (
          _id: number,
          password: string,
          nextRefresh: { token: string; expiresAt: Date },
          revokeAccess: () => Promise<number>,
        ) => {
          await revokeAccess();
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
      { revoke: revokeAccess },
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
  it('reveals missing recovery account only when development opt-in is explicitly true', async () => {
    const missing = 'unknown@example.test';
    const sendOtpCode = jest.fn(
      async (_data: unknown, deliver?: (code: string) => Promise<void>) =>
        deliver?.('123456'),
    );
    const makeService = (env: Record<string, unknown>) =>
      new (AuthService as any)(
        {},
        {
          findByEmail: async (email: string) =>
            email === user.email ? user : null,
          findById: async (id: number) => (id === user.id ? user : null),
          updatePassword: async () => ({ ...user }),
        },
        {},
        { get: (key: string) => env[key] },
        {},
        {},
        { sendOtpCode },
        { sendOtp },
        {},
        { revoke: revokeAccess },
      );

    const devOptIn = makeService({
      NODE_ENV: 'development',
      RECOVERY_REVEAL_MISSING_ACCOUNT: true,
    });
    await expect(devOptIn.sendForgotPasswordOtp(missing)).rejects.toMatchObject(
      {
        status: 404,
        response: {
          code: 'RECOVERY_ACCOUNT_NOT_FOUND',
        },
      },
    );
    expect(sendOtpCode).not.toHaveBeenCalled();
    expect(sendOtp).not.toHaveBeenCalled();

    // Existing user still delivers once in dev opt-in mode.
    await expect(devOptIn.sendForgotPasswordOtp(user.email)).resolves.toEqual({
      sent: true,
    });
    expect(sendOtpCode).toHaveBeenCalledTimes(1);
    expect(sendOtp).toHaveBeenCalledTimes(1);

    // Mail delivery failure propagates instead of claiming success.
    sendOtp.mockRejectedValueOnce(new Error('smtp failed'));
    await expect(devOptIn.sendForgotPasswordOtp(user.email)).rejects.toThrow(
      'smtp failed',
    );

    // Production stays generic even if the opt-in flag is accidentally true.
    const prod = makeService({
      NODE_ENV: 'production',
      RECOVERY_REVEAL_MISSING_ACCOUNT: true,
    });
    await expect(prod.sendForgotPasswordOtp(missing)).resolves.toEqual({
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
    expect(revokeAccess).toHaveBeenCalledWith(1);
  });
  it('logout invalidates legacy AI context', async () => {
    await service.logout(1);
    expect(revoked).toBe(true);
    expect(revokeAccess).toHaveBeenCalledWith(1);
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
    expect(revokeAccess).toHaveBeenCalledWith(1);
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

describe('access revocation + account throttle', () => {
  const payload = {
    userId: 1,
    email: 'test@example.test',
    role: 'USER',
    iat: 100,
  };
  it('rejects old access and accepts the replacement in the same second', async () => {
    const get = jest.fn(async () => '100500');
    const access = new AuthAccessService({ get } as any);
    await expect(access.assertActive(payload)).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      access.assertActive({ ...payload, iat: 100, sessionStartedAtMs: 100501 }),
    ).resolves.toBeUndefined();
    expect(get).toHaveBeenCalledWith('auth:revoked-before:1');
    get.mockRejectedValueOnce(new Error('offline'));
    await expect(access.assertActive(payload)).rejects.toMatchObject({
      status: 503,
    });
  });
  it('uses a normalized hashed account key and caps the window', async () => {
    const evalRedis = jest
      .fn()
      .mockResolvedValueOnce('window')
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(null);
    const access = new AuthAccessService({ eval: evalRedis } as any);
    const refund = await access.reserveLogin(' Alice@example.test ');
    await refund();
    await expect(
      access.reserveLogin('alice@example.test'),
    ).rejects.toMatchObject({ status: 429 });
    expect(evalRedis.mock.calls[0][2]).toMatch(/^auth:login:[a-f0-9]{64}$/);
    expect(evalRedis.mock.calls[2][2]).toBe(evalRedis.mock.calls[0][2]);
    expect(evalRedis.mock.calls[0][0]).toContain("'EXPIRE', KEYS[1], 900");
  });
  it('bounds revocation TTL at the configured maximum access lifetime', async () => {
    const evalRedis = jest.fn(async () => 100500);
    const access = new AuthAccessService({ eval: evalRedis } as any);
    await expect(access.revoke(1)).resolves.toBe(100500);
    expect(evalRedis).toHaveBeenCalledWith(
      expect.any(String),
      1,
      'auth:revoked-before:1',
      expect.any(Number),
      3601,
    );
  });
});

it('rejects multibyte passwords exceeding bcrypt’s limit while accepting exactly 72 bytes', async () => {
  const dto = new ChangePasswordDto();
  dto.currentPassword = 'old-password';
  dto.newPassword = dto.confirmPassword = 'é'.repeat(36);
  expect(await validate(dto)).toHaveLength(0);
  dto.newPassword = dto.confirmPassword = 'é'.repeat(37);
  expect((await validate(dto)).map((error) => error.property)).toEqual([
    'newPassword',
    'confirmPassword',
  ]);
});

it('requires distinct long secrets in staging and caps access JWT TTL', () => {
  const staging = {
    NODE_ENV: 'staging',
    DATABASE_URL: 'postgresql://fixture',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
  };
  expect(configValidationSchema.validate(staging).error).toBeUndefined();
  expect(
    configValidationSchema.validate({ ...staging, JWT_ACCESS_SECRET: 'short' })
      .error,
  ).toBeDefined();
  expect(
    configValidationSchema.validate({
      ...staging,
      JWT_REFRESH_SECRET: staging.JWT_ACCESS_SECRET,
    }).error,
  ).toBeDefined();
  expect(
    configValidationSchema.validate({
      ...staging,
      JWT_ACCESS_EXPIRATION: '3601s',
    }).error,
  ).toBeDefined();
  expect(
    configValidationSchema.validate({ ...staging, JWT_ACCESS_EXPIRATION: '1h' })
      .error,
  ).toBeUndefined();
});
