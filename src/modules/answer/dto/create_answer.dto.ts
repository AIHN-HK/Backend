import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  Max,
  Min,
  Validate,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { UniqueQuestionInAnswer } from '../validators/unique-question.validator';
import type { LikertValue } from '../../assessment';

export class AnswerDto {
  @IsNotEmpty()
  @IsInt()
  @Min(1)
  questionId: number;
  /** 0 Rất không thích, 1 Không thích, 2 Bình thường, 3 Thích, 4 Rất thích; null = Không rõ. */
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(4)
  value: LikertValue;
}
export class SubmitAnswerDto {
  @IsNotEmpty()
  @IsInt()
  @Min(1)
  attemptId: number;
  @IsArray()
  @ArrayMaxSize(1000)
  @ArrayNotEmpty()
  @IsNotEmpty()
  @ValidateNested({ each: true })
  @Validate(UniqueQuestionInAnswer)
  @Type(() => AnswerDto)
  answers: AnswerDto[];
}
