import { BadRequestException } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, Matches, Min } from 'class-validator';

export class PortfolioQuery {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsOptional() @IsIn(['all', 'practice', 'assessment']) mode?: string;
  @IsOptional() @IsInt() @Min(1) examId?: number;
  @IsOptional() @IsInt() @Min(1) classId?: number;
}
export function portfolioDates(from?: string, to?: string) {
  for (const value of [from, to]) if (value && (Number.isNaN(Date.parse(value)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value)) throw new BadRequestException('日期無效');
  if (from && to && from > to) throw new BadRequestException('開始日期不能晚於結束日期');
  return { ...(from ? { gte: new Date(`${from}T00:00:00+08:00`) } : {}), ...(to ? { lt: new Date(new Date(`${to}T00:00:00+08:00`).getTime() + 86400000) } : {}) };
}
