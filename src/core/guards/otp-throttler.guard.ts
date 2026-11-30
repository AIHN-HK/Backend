import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Request } from 'express';

@Injectable()
export class OtpThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Request): Promise<string> {
    const email: unknown = req.body?.email;
    return typeof email === 'string' ? email.trim().toLowerCase() : req.ip;
  }
}
