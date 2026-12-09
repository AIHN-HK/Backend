import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ description: 'Current password', maxLength: 72 })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu hiện tại.' })
  @MaxLength(72, { message: 'Mật khẩu hiện tại không hợp lệ.' })
  currentPassword: string;

  @ApiProperty({ description: 'New password', minLength: 8, maxLength: 72 })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu mới.' })
  @MinLength(8, { message: 'Mật khẩu mới cần từ 8 ký tự.' })
  @MaxLength(72, { message: 'Mật khẩu mới tối đa 72 ký tự.' })
  newPassword: string;

  @ApiProperty({ description: 'Confirm new password', maxLength: 72 })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lại mật khẩu mới.' })
  @MaxLength(72, { message: 'Mật khẩu xác nhận tối đa 72 ký tự.' })
  confirmPassword: string;
}
