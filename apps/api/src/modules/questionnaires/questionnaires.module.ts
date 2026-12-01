import { BigIntField } from '../../common/bigint-field';
import { Body, Controller, Delete, Get, HttpCode, Module, Param, Post, Put } from '@nestjs/common';
import { ConditionOperator, QuestionnaireType, QuestionType } from '@prisma/client';
import { PartialType } from '@nestjs/mapped-types';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AuthUser, CurrentUser, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { ParseBigIntPipe } from '../../common/ids';
import { QuestionnairesService } from './questionnaires.service';

const toBigInt = ({ value }: { value: unknown }) => BigInt(value as string);
const toBigIntArray = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((v) => BigInt(v)) : value);

class QuestionnaireDto {
  @IsString() @MinLength(3) @MaxLength(200) title: string;
  @IsOptional() @IsEnum(QuestionnaireType) type?: QuestionnaireType;
}

class SectionDto {
  @IsString() @MinLength(2) @MaxLength(200) title: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
}

class OptionDto {
  @IsString() @MinLength(1) @MaxLength(255) label: string;
  @IsString() @MinLength(1) @MaxLength(50) value: string;
}

class ValidationRuleDto {
  @IsOptional() @IsNumber() min?: number;
  @IsOptional() @IsNumber() max?: number;
}

class QuestionDto {
  @IsEnum(QuestionType) type: QuestionType;
  @IsString() @MinLength(3) @MaxLength(2000) text: string;
  @IsOptional() @IsString() @MaxLength(2000) helpText?: string;
  @IsOptional() @IsBoolean() isRequired?: boolean;
  @IsOptional() @IsString() @MaxLength(30) code?: string;
  @IsOptional() @IsString() @MaxLength(50) mapsTo?: string;
  @IsOptional() @ValidateNested() @Type(() => ValidationRuleDto) validation?: ValidationRuleDto;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => OptionDto) options?: OptionDto[];
}

class ConditionDto {
  @BigIntField() dependsOnQuestionId: bigint;
  @IsEnum(ConditionOperator) operator: ConditionOperator;
  @IsOptional() value?: unknown;
  @IsOptional() @IsInt() @Min(1) @Max(20) groupNo?: number;
}

class ConditionsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ConditionDto) conditions: ConditionDto[];
}

class OrderSectionDto {
  @BigIntField() id: bigint;
  @IsArray() @Transform(toBigIntArray) questionIds: bigint[];
}

class OrderDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => OrderSectionDto) sections: OrderSectionDto[];
}

class PeriodDto {
  @IsString() @MinLength(3) @MaxLength(150) name: string;
  @BigIntField() questionnaireId: bigint;
  @IsInt() @Min(1990) @Max(2100) graduationYearFrom: number;
  @IsInt() @Min(1990) @Max(2100) graduationYearTo: number;
  @Type(() => Date) @IsDate() startsAt: Date;
  @Type(() => Date) @IsDate() endsAt: Date;
  @IsOptional() @IsBoolean() isMandatory?: boolean;
  @IsOptional() @IsArray() @Transform(toBigIntArray) studyProgramIds?: bigint[];
  @IsOptional() @IsArray() @IsInt({ each: true }) autoReminderDays?: number[];
}

class UpdatePeriodDto extends PartialType(PeriodDto) {}

@Controller('admin')
@Roles('admin_tracer', 'super_admin')
export class QuestionnairesController {
  constructor(private readonly svc: QuestionnairesService) {}

  @Get('questionnaires')
  list() {
    return this.svc.list();
  }

  @Post('questionnaires')
  create(@CurrentUser() u: AuthUser, @Body() dto: QuestionnaireDto) {
    return this.svc.create(u, dto.title, dto.type ?? 'internal');
  }

  @Get('questionnaires/:id')
  get(@Param('id', ParseBigIntPipe) id: bigint) {
    return this.svc.get(id);
  }

  @Put('questionnaires/:id')
  rename(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: QuestionnaireDto) {
    return this.svc.rename(u, id, dto.title);
  }

  @Delete('questionnaires/:id')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    await this.svc.deleteQuestionnaire(u, id, meta);
  }

  @Post('questionnaires/:id/duplicate')
  duplicate(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.svc.duplicate(u, id, meta);
  }

  @Put('questionnaires/:id/order')
  reorder(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: OrderDto) {
    return this.svc.reorder(u, id, dto.sections);
  }

  @Post('questionnaires/:id/sections')
  addSection(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: SectionDto) {
    return this.svc.addSection(u, id, dto.title, dto.description);
  }

  @Put('sections/:id')
  updateSection(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: SectionDto) {
    return this.svc.updateSection(u, id, dto.title, dto.description ?? null);
  }

  @Delete('sections/:id')
  @HttpCode(204)
  async deleteSection(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    await this.svc.deleteSection(u, id);
  }

  @Post('sections/:id/questions')
  addQuestion(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: QuestionDto) {
    return this.svc.addQuestion(u, id, dto);
  }

  @Put('questions/:id')
  updateQuestion(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: QuestionDto) {
    return this.svc.updateQuestion(u, id, dto);
  }

  @Delete('questions/:id')
  @HttpCode(204)
  async deleteQuestion(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    await this.svc.deleteQuestion(u, id);
  }

  @Put('questions/:id/conditions')
  conditions(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: ConditionsDto) {
    return this.svc.setConditions(u, id, dto.conditions);
  }

  @Post('tracer-periods')
  createPeriod(@CurrentUser() u: AuthUser, @Body() dto: PeriodDto, @ReqMeta() meta: RequestMeta) {
    return this.svc.createPeriod(u, dto, meta);
  }

  @Put('tracer-periods/:id')
  updatePeriod(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: UpdatePeriodDto, @ReqMeta() meta: RequestMeta) {
    return this.svc.updatePeriod(u, id, dto, meta);
  }

  @Delete('tracer-periods/:id')
  @HttpCode(204)
  async deletePeriod(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    await this.svc.deletePeriod(u, id);
  }
}

@Module({ controllers: [QuestionnairesController], providers: [QuestionnairesService], exports: [QuestionnairesService] })
export class QuestionnairesModule {}
