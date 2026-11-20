import {Body,Controller,Get,Header,Param,ParseIntPipe,Post,Request,UseGuards} from '@nestjs/common';
import {IsIn,IsString,IsUUID,MaxLength} from 'class-validator';
import {JwtAuthGuard,RolesGuard,Roles} from '../auth/guards';
import {RevisionAnalysisService} from './revision-analysis.service';
class AnalyzeDto {
  @IsUUID() requestId:string;
  @IsString() @MaxLength(80) fromKey:string;
  @IsString() @MaxLength(80) toKey:string;
  @IsIn(['en','zh-TW']) locale:'en'|'zh-TW';
}
@Controller('api/writing/sessions/:sessionId/questions/:questionId/analysis')
@UseGuards(JwtAuthGuard,RolesGuard) @Roles('admin','teacher')
export class RevisionAnalysisController {
  constructor(private readonly service:RevisionAnalysisService){}
  @Get() @Header('Cache-Control','private, no-store')
  list(@Request() req:any,@Param('sessionId',ParseIntPipe) sessionId:number,@Param('questionId',ParseIntPipe) questionId:number){return this.service.list(req.user,sessionId,questionId);}
  @Post() @Header('Cache-Control','private, no-store')
  analyze(@Request() req:any,@Param('sessionId',ParseIntPipe) sessionId:number,@Param('questionId',ParseIntPipe) questionId:number,@Body() body:AnalyzeDto){return this.service.analyze(req.user,sessionId,questionId,body);}
}
