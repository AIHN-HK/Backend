import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/core/database/prisma.service';
import { checkOtpProof, otpDigest } from './otp-proof';
import { OtpType } from 'src/core/types/otp.type';

@Injectable()
export class OtpRepository {
  constructor(private readonly prismaService: PrismaService) {}

  async issueOtp(
    data: { email: string; code: string; type: OtpType },
    deliver?: () => Promise<void>,
  ) {
    const code = otpDigest(data.email, data.code, data.type);
    const reservation = await this.reserveOtp(data, code);
    if (!deliver) return;
    await deliver();
    const activated = await this.prismaService.otp.updateMany({
      where: {
        id: reservation.id,
        createdAt: reservation.createdAt,
        used: reservation.used,
      },
      data: {
        code,
        expiresAt: new Date(Date.now() + 600000),
        used: false,
        failedAttempts: 0,
      },
    });
    if (activated.count !== 1)
      throw new ServiceUnavailableException('Chưa xác nhận được mã OTP mới.');
  }

  private async reserveOtp(
    { email, type }: { email: string; type: OtpType },
    code: string,
  ) {
    try {
      return await this.prismaService.$transaction(
        async (tx) => {
          const previous = await tx.otp.findFirst({
            where: { email, type },
          });
          // createdAt tracks the last send request, including uncertain deliveries.
          const createdAt = new Date();
          if (previous && +createdAt - +previous.createdAt < 60000) {
            throw new HttpException(
              'Wait 1 minute before requesting a new OTP',
              HttpStatus.TOO_MANY_REQUESTS,
            );
          }
          if (previous)
            return tx.otp.update({
              where: { id: previous.id },
              data: { createdAt },
            });
          // A first request has no active code until the provider accepts the email.
          return tx.otp.create({
            data: { email, type, code, createdAt, expiresAt: createdAt },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error.code === 'P2034' || error.code === 'P2002')
        throw new HttpException(
          'OTP request in progress; retry later',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      throw error;
    }
  }
  async lastOtpByEmail(email: string, type: OtpType) {
    return this.prismaService.otp.findFirst({
      where: { email, type },
      orderBy: { createdAt: 'desc' },
    });
  }
  async deleteManyByEmailAndType(email: string, type: OtpType) {
    return this.prismaService.otp.deleteMany({
      where: { email, type },
    });
  }
  async createOtp(data: { email: string; code: string; type: OtpType }) {
    return this.prismaService.otp.create({
      data: {
        email: data.email,
        code: otpDigest(data.email, data.code, data.type),
        type: data.type,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
  }
  verifyProof(email: string, code: string, type: OtpType) {
    return checkOtpProof(this.prismaService, email, code, type);
  }
  async findFirst(email: string, code: string, type: OtpType) {
    return this.prismaService.otp.findFirst({
      where: { email, code: otpDigest(email, code, type), type },
    });
  }
  async updateOtp(id: number) {
    return this.prismaService.otp.update({
      where: { id: id },
      data: { used: true },
    });
  }
}
