import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';
// send-otp.dto.ts
import { IsEmail, IsNotEmpty } from 'class-validator';

export class SendOtpDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @IsNotEmpty()
  email: string;
}
export class VerifyOtpDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsNotEmpty()
  @Matches(/^\d{6}$/)
  otp: string;
}
