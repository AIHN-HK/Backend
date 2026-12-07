import { Transform } from 'class-transformer';
import {
  Matches,
  MinLength as PasswordMinLength,
  MaxLength,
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
  @MaxLength(72)
  newPassword: string;
}
