import { BadRequestException, Injectable } from '@nestjs/common';
import { hash, compare } from 'bcrypt';
@Injectable()
export class HashingService {
  async hash(data: string): Promise<string> {
    if (Buffer.byteLength(data, 'utf8') > 72)
      throw new BadRequestException('Password must be at most 72 UTF-8 bytes');
    return await hash(data, 10);
  }

  async compare(data: string, hashedData: string): Promise<boolean> {
    return await compare(data, hashedData);
  }
}
