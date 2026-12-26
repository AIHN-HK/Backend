import { MaxUtf8Bytes } from './max-utf8-bytes';
import { Transform } from 'class-transformer';
import {
  Matches,
  MinLength as PasswordMinLength,
  IsEmail as Email,
} from 'class-validator';
import { IsNotEmpty, IsString } from 'class-validator';

export class ResetPasswordDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @Email()
  email: string;
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{6}$/)
  otp: string;
  @IsString()
  @IsNotEmpty()
  @PasswordMinLength(8)
  @MaxUtf8Bytes(72)
  newPassword: string;
}
