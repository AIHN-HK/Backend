import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class DeleteAccountDto {
  @ApiProperty({ description: 'Mật khẩu hiện tại để xác nhận xóa tài khoản' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu để xác nhận xóa tài khoản.' })
  @MaxLength(128)
  password: string;
}
