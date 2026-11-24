import { Type, Transform } from 'class-transformer';
import { PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsDefined,
  IsUrl,
  IsUUID,
  MinLength,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
const careerIdPattern =
  /^(?:\d{2}-\d{4}\.\d{2}|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

export class CareerQuery {
  @IsOptional() @IsString() @MaxLength(120) q?: string;
  @IsOptional() @IsIn(['R', 'I', 'A', 'S', 'E', 'C']) code?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 12;
}
export class CareerRating {
  @IsString() @MaxLength(30) skillId: string;
  @IsNumber() @Min(0) @Max(5) level: number;
}
export class InterestVector {
  @IsNumber() @Min(0) @Max(5) R: number;
  @IsNumber() @Min(0) @Max(5) I: number;
  @IsNumber() @Min(0) @Max(5) A: number;
  @IsNumber() @Min(0) @Max(5) S: number;
  @IsNumber() @Min(0) @Max(5) E: number;
  @IsNumber() @Min(0) @Max(5) C: number;
}
export class CareerProfileInput {
  @IsInt() @Min(0) revision: number;
  @IsArray()
  @ArrayMaxSize(35)
  @ValidateNested({ each: true })
  @Type(() => CareerRating)
  skills: CareerRating[];
  @IsOptional()
  @ValidateNested()
  @Type(() => InterestVector)
  interests?: InterestVector | null;
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(careerIdPattern)
  targetCareerId?: string | null;
}
export class CreateRecommendationInput {
  @IsInt() @Min(1) attemptId: number;
}
export class CreateGoalInput {
  @IsString() @MaxLength(80) @Matches(careerIdPattern) careerId: string;
}
export class UpdateGoalTaskInput {
  @IsInt() @Min(1) revision: number;
  @IsBoolean() done: boolean;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(1000)
  evidence: string;
}

export class GoalRevisionInput {
  @IsInt() @Min(1) revision: number;
}

export class CareerVectorInput {
  @IsNumber() @Min(0) @Max(7) R: number;
  @IsNumber() @Min(0) @Max(7) I: number;
  @IsNumber() @Min(0) @Max(7) A: number;
  @IsNumber() @Min(0) @Max(7) S: number;
  @IsNumber() @Min(0) @Max(7) E: number;
  @IsNumber() @Min(0) @Max(7) C: number;
}

export class CareerRequirementInput {
  @IsString() @MinLength(1) @MaxLength(30) skillId: string;
  @IsNumber() @Min(0) @Max(5) importance: number;
  @IsNumber() @Min(0) @Max(5) level: number;
}

export class CreateCareerInput {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  description: string;
  @IsDefined()
  @ValidateNested()
  @Type(() => CareerVectorInput)
  riasec: CareerVectorInput;
  @IsIn(['internal', 'external']) sourceKind: 'internal' | 'external';
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  sourceVersion: string;
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true })
  @MaxLength(2000)
  sourceUrl?: string | null;
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value.map((task: unknown) =>
          typeof task === 'string' ? task.trim() : task,
        )
      : value,
  )
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(1000, { each: true })
  tasks: string[];
  @IsOptional() @IsString() @MaxLength(5000) education?: string | null;
  @IsArray()
  @ArrayMaxSize(35)
  @ValidateNested({ each: true })
  @Type(() => CareerRequirementInput)
  skills: CareerRequirementInput[];
}

export class CreateCareerDraftInput extends CreateCareerInput {
  @IsOptional() @IsUUID('4') draftId?: string;
}

export class UpdateCareerInput extends CreateCareerInput {
  @IsInt() @Min(1) revision: number;
  @IsBoolean() active: boolean;
}

export class PatchCareerInput extends PartialType(UpdateCareerInput, {
  skipNullProperties: false,
}) {
  @IsDefined() @IsInt() @Min(1) declare revision: number;
}
