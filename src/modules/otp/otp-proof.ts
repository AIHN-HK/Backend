import { UnauthorizedException } from '@nestjs/common';
import { OtpType, PrismaClient } from '@prisma/client';
import { createHmac } from 'node:crypto';

/** A database dump alone must not disclose the six-digit challenge. */
export function otpDigest(email: string, code: string, type: string): string {
  const secret = process.env.OTP_HASH_SECRET || process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error('OTP hashing secret is not configured');
  return createHmac('sha256', secret)
    .update(JSON.stringify([email, type, code]))
    .digest('hex');
}

/** Increment failed attempts only on invalid guesses so valid 2-step OTP flows stay usable. */
export async function checkOtpProof(
  prisma: Pick<PrismaClient, 'otp'>,
  email: string,
  code: string,
  type: OtpType,
): Promise<number> {
  const normalizedEmail = email.trim().toLowerCase();
  const now = new Date();
  const otp = await prisma.otp.findFirst({
    where: { email: normalizedEmail, type },
  });
  if (!otp || otp.used || otp.expiresAt <= now || otp.failedAttempts >= 5) {
    throw new UnauthorizedException('Invalid or expired OTP');
  }
  if (otp.code !== otpDigest(normalizedEmail, code, type)) {
    await prisma.otp.updateMany({
      where: {
        id: otp.id,
        used: false,
        expiresAt: { gt: now },
        failedAttempts: { lt: 5 },
      },
      data: { failedAttempts: { increment: 1 } },
    });
    throw new UnauthorizedException('Invalid or expired OTP');
  }
  return otp.id;
}
