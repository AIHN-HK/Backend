import { MaxUtf8Bytes } from './max-utf8-bytes';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';
import {
  IsEmail,
  IsString,
  MinLength,
  IsDateString,
  IsNotEmpty,
} from 'class-validator';

export class RegisterDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsNotEmpty()
  @IsEmail()
  email: string;
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxUtf8Bytes(72)
  password: string;
  @IsNotEmpty()
  @IsString()
  fullname: string;
  @IsDateString()
  yob: string;
  @IsNotEmpty()
  @IsString()
  phone: string;
  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{6}$/)
  otpCode: string;
}
