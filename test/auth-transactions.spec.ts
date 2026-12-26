import { createHash } from 'node:crypto';
import { otpDigest } from '../src/modules/otp/otp-proof';
process.env.OTP_HASH_SECRET = 'auth-transaction-test-only';
import { AuthRepository } from '../src/modules/auth/auth.repository';
import { OtpType } from '../src/core/types/otp.type';
import { OtpRepository } from '../src/modules/otp/otp.repository';

// Stateful transactional substitute verifies rollback and one-use semantics;
// the local PostgreSQL smoke separately exercises real Prisma transactions.
function database() {
  let state: any = {
    otp: [
      {
        id: 1,
        email: 'a@example.test',
        code: otpDigest('a@example.test', '123456', OtpType.REGISTER),
        failedAttempts: 0,
        type: OtpType.REGISTER,
        used: false,
        expiresAt: new Date(Date.now() + 600000),
        createdAt: new Date(0),
      },
    ],
    users: [],
    tokens: [
      {
        token: createHash('sha256').update('old').digest('hex'),
        userId: 1,
        expiresAt: new Date(Date.now() + 600000),
      },
    ],
  };
  let tail = Promise.resolve();
  const client = (s: any) => ({
    otp: {
      updateMany: async ({ where, data }: any) => {
        const rows = s.otp.filter(
          (o: any) =>
            (where.id === undefined || o.id === where.id) &&
            (where.email === undefined || o.email === where.email) &&
            (where.code === undefined || o.code === where.code) &&
            (where.type === undefined || o.type === where.type) &&
            (where.createdAt === undefined ||
              +o.createdAt === +where.createdAt) &&
            (where.used === undefined || o.used === where.used) &&
            (where.expiresAt === undefined ||
              o.expiresAt > where.expiresAt.gt) &&
            (!where.failedAttempts ||
              o.failedAttempts < where.failedAttempts.lt),
        );
        rows.forEach((o: any) => {
          if (data.used !== undefined) o.used = data.used;
          if (data.code !== undefined) o.code = data.code;
          if (data.expiresAt !== undefined) o.expiresAt = data.expiresAt;
          if (data.failedAttempts === 0) o.failedAttempts = 0;
          if (data.failedAttempts) o.failedAttempts++;
        });
        return { count: rows.length };
      },
      findFirst: async ({ where }: any) =>
        s.otp
          .filter((o: any) => o.email === where.email && o.type === where.type)
          .at(-1),
      update: async ({ where, data }: any) => {
        const row = s.otp.find((o: any) => o.id === where.id);
        Object.assign(row, data);
        return { ...row };
      },
      create: async ({ data }: any) => {
        const row = { ...data, id: 2, used: false, failedAttempts: 0 };
        s.otp.push(row);
        return { ...row };
      },
    },
    user: {
      create: async ({ data }: any) => {
        s.users.push({ ...data, id: 1 });
        return { ...data, id: 1 };
      },
      update: async ({ data }: any) => {
        s.users[0] = { ...s.users[0], ...data };
        return { id: 1, email: 'a@example.test' };
      },
    },
    refreshToken: {
      deleteMany: async ({ where }: any) => {
        const old = s.tokens.length;
        s.tokens = s.tokens.filter(
          (t: any) =>
            !(
              t.userId === where.userId &&
              (!where.token || t.token === where.token) &&
              (!where.expiresAt || t.expiresAt > where.expiresAt.gt)
            ),
        );
        return { count: old - s.tokens.length };
      },
      create: async ({ data }: any) => {
        s.tokens.push(data);
        return data;
      },
    },
  });
  const db: any = {
    otp: {
      findFirst: (arg: any) => client(state).otp.findFirst(arg),
      updateMany: (arg: any) => client(state).otp.updateMany(arg),
    },
    $transaction: (fn: any) => {
      const run = tail.then(async () => {
        const next = structuredClone(state);
        const result = await fn(client(next));
        state = next;
        return result;
      });
      tail = run.then(
        () => {},
        () => {},
      );
      return run;
    },
  };
  return { db, state: () => state };
}

describe('atomic auth writes', () => {
  it('register consumes OTP; a concurrent duplicate cannot create a second user', async () => {
    const d = database();
    const r: any = new AuthRepository(d.db);
    const input = {
      email: 'a@example.test',
      password: 'hash',
      fullname: 'Test',
      yob: new Date('2009-01-01'),
    };
    const outcomes = await Promise.allSettled([
      r.registerWithOtp(input, '123456'),
      r.registerWithOtp(input, '123456'),
    ]);
    expect(outcomes.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(d.state().users).toHaveLength(1);
    expect(d.state().otp[0].used).toBe(true);
  });
  it('reset consumes OTP and revokes refresh in the same transaction', async () => {
    const d = database();
    d.state().otp[0].type = OtpType.FORGOT_PASSWORD;
    d.state().otp[0].code = otpDigest(
      'a@example.test',
      '123456',
      OtpType.FORGOT_PASSWORD,
    );
    d.state().users = [{ id: 1, password: 'old' }];
    const r: any = new AuthRepository(d.db);
    await r.resetPasswordWithOtp(1, 'a@example.test', '123456', 'new-hash');
    expect(d.state().users[0].password).toBe('new-hash');
    expect(d.state().tokens).toHaveLength(0);
    await expect(
      r.resetPasswordWithOtp(1, 'a@example.test', '123456', 'other'),
    ).rejects.toMatchObject({ status: 401 });
    expect(d.state().users[0].password).toBe('new-hash');
  });
  it('allows valid verify-then-reset on the 5th attempt after 4 wrong guesses', async () => {
    const d = database();
    d.state().otp[0].type = OtpType.FORGOT_PASSWORD;
    d.state().otp[0].code = otpDigest(
      'a@example.test',
      '123456',
      OtpType.FORGOT_PASSWORD,
    );
    d.state().users = [{ id: 1, password: 'old' }];
    const otpRepo = new OtpRepository(d.db);
    const authRepo: any = new AuthRepository(d.db);
    for (let i = 0; i < 4; i++) {
      await expect(
        otpRepo.verifyProof(
          'a@example.test',
          '000000',
          OtpType.FORGOT_PASSWORD,
        ),
      ).rejects.toMatchObject({ status: 401 });
    }
    expect(d.state().otp[0].failedAttempts).toBe(4);
    await expect(
      otpRepo.verifyProof('a@example.test', '123456', OtpType.FORGOT_PASSWORD),
    ).resolves.toBe(1);
    expect(d.state().otp[0].failedAttempts).toBe(4);
    await authRepo.resetPasswordWithOtp(
      1,
      'a@example.test',
      '123456',
      'new-hash',
    );
    expect(d.state().users[0].password).toBe('new-hash');
  });
  it('caps guesses across callers and keeps failures committed', async () => {
    const d = database();
    const r = new AuthRepository(d.db);
    const input = {
      email: 'a@example.test',
      password: 'hash',
      fullname: 'Test',
      yob: new Date('2009-01-01'),
    };
    const outcomes = await Promise.allSettled(
      Array.from({ length: 8 }, () => r.registerWithOtp(input, '000000')),
    );
    expect(outcomes.every((x) => x.status === 'rejected')).toBe(true);
    expect(d.state().otp[0].failedAttempts).toBe(5);
    await expect(r.registerWithOtp(input, '123456')).rejects.toMatchObject({
      status: 401,
    });
    expect(d.state().users).toHaveLength(0);
  });
  it('exact refresh token can be rotated once even with concurrent requests', async () => {
    const d = database();
    const r: any = new AuthRepository(d.db);
    const results = await Promise.allSettled([
      r.rotateRefreshToken(1, 'old', {
        token: 'next-a',
        expiresAt: new Date(Date.now() + 600000),
      }),
      r.rotateRefreshToken(1, 'old', {
        token: 'next-b',
        expiresAt: new Date(Date.now() + 600000),
      }),
    ]);
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(d.state().tokens).toHaveLength(1);
    expect(d.state().tokens[0].token).toBe(
      createHash('sha256').update('next-a').digest('hex'),
    );
  });
  it('resend cannot delete the active OTP during cooldown', async () => {
    const d = database();
    d.state().otp[0].createdAt = new Date();
    const r = new OtpRepository(d.db);
    const deliver = jest.fn();
    await expect(
      r.issueOtp(
        {
          email: 'a@example.test',
          code: '654321',
          type: OtpType.REGISTER,
        },
        deliver,
      ),
    ).rejects.toMatchObject({ status: 429 });
    expect(d.state().otp[0].code).toBe(
      otpDigest('a@example.test', '123456', OtpType.REGISTER),
    );
    expect(deliver).not.toHaveBeenCalled();
  });

  it('keeps the previous OTP and cooldown until a new email is accepted', async () => {
    const d = database();
    const repository = new OtpRepository(d.db);
    const email = 'a@example.test';
    const type = OtpType.REGISTER;
    const next = { email, type, code: '654321' };

    await expect(
      repository.issueOtp(next, async () => {
        await expect(
          repository.verifyProof(email, '000000', type),
        ).rejects.toMatchObject({ status: 401 });
        await expect(
          repository.verifyProof(email, '123456', type),
        ).resolves.toBe(1);
        throw new Error('Mail provider timed out');
      }),
    ).rejects.toThrow('Mail provider timed out');
    expect(d.state().otp[0].failedAttempts).toBe(1);
    await expect(repository.verifyProof(email, '123456', type)).resolves.toBe(
      1,
    );
    expect(d.state().otp[0].failedAttempts).toBe(1);
    const sendAgain = jest.fn(async () => {});
    await expect(repository.issueOtp(next, sendAgain)).rejects.toMatchObject({
      status: 429,
    });
    expect(sendAgain).not.toHaveBeenCalled();

    d.state().otp[0].createdAt = new Date(0);
    await repository.issueOtp(next, sendAgain);
    expect(d.state().otp[0].failedAttempts).toBe(0);
    await expect(
      repository.verifyProof(email, '123456', type),
    ).rejects.toMatchObject({ status: 401 });
    await expect(repository.verifyProof(email, '654321', type)).resolves.toBe(
      1,
    );
  });

  it('does not activate a first OTP until the provider accepts it', async () => {
    const d = database();
    d.state().otp = [];
    const repository = new OtpRepository(d.db);
    const email = 'a@example.test';
    const type = OtpType.FORGOT_PASSWORD;
    await repository.issueOtp({ email, type, code: '654321' }, async () => {
      await expect(
        repository.verifyProof(email, '654321', type),
      ).rejects.toMatchObject({ status: 401 });
    });
    await expect(repository.verifyProof(email, '654321', type)).resolves.toBe(
      2,
    );
  });
});

it('rolls back password and refresh-token mutation when Redis revocation fails', async () => {
  const d = database();
  d.state().users.push({ id: 1, password: 'old-hash' });
  const repo = new AuthRepository(d.db);
  await expect(
    repo.changePassword(1, 'new-hash', undefined, async () => {
      throw new Error('Redis offline');
    }),
  ).rejects.toThrow('Redis offline');
  expect(d.state().users[0].password).toBe('old-hash');
  expect(d.state().tokens).toHaveLength(1);
});
