import { Body, Controller, Delete, Get, Header, Param, ParseIntPipe, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard, RolesGuard, Roles } from '../../auth/guards';
import { CorpusService } from './corpus.service';
import { SessionClassOpenGuard } from '../../identity/class-platform';
import { CORPUS_LIMITS } from './corpus-text';

class CorpusDocumentBodyDto {
  @IsString() @MaxLength(CORPUS_LIMITS.titleChars) title!: string;
  @IsOptional() @IsString() @MaxLength(CORPUS_LIMITS.categoryChars) category?: string;
  @IsString() @MaxLength(CORPUS_LIMITS.documentChars) content!: string;
}

/** Teacher side of the writing corpus: manage one's own documents and try a lookup. */
@Controller('api/writing/corpus')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'teacher')
export class CorpusController {
  constructor(private corpus: CorpusService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Request() req: any) {
    return this.corpus.list(req.user);
  }

  // Declared before ':id' so "search" is never read as a document id.
  @Get('search')
  @Header('Cache-Control', 'private, no-store')
  search(@Query('q') q: unknown, @Request() req: any) {
    // A repeated q arrives as an array; anything but one string is treated as empty.
    return this.corpus.teacherSearch(req.user, typeof q === 'string' ? q : '');
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  get(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.corpus.get(req.user, id);
  }

  @Post()
  @Header('Cache-Control', 'private, no-store')
  create(@Body() body: CorpusDocumentBodyDto, @Request() req: any) {
    return this.corpus.create(req.user, body);
  }

  @Put(':id')
  @Header('Cache-Control', 'private, no-store')
  update(@Param('id', ParseIntPipe) id: number, @Body() body: CorpusDocumentBodyDto, @Request() req: any) {
    return this.corpus.update(req.user, id, body);
  }

  @Delete(':id')
  @Header('Cache-Control', 'private, no-store')
  remove(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.corpus.remove(req.user, id);
  }
}

/** Student side: look a word up from the writing room of one attempt. */
@Controller('api/writing')
export class CorpusStudentController {
  constructor(private corpus: CorpusService) {}

  @Get('sessions/:sessionId/corpus/search')
  @UseGuards(JwtAuthGuard, RolesGuard, SessionClassOpenGuard)
  @Roles('student')
  @Header('Cache-Control', 'private, no-store')
  search(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Query('questionId', ParseIntPipe) questionId: number,
    @Query('q') q: unknown,
    @Request() req: any,
  ) {
    return this.corpus.studentSearch(sessionId, req.user.id, questionId, typeof q === 'string' ? q : '');
  }
}
