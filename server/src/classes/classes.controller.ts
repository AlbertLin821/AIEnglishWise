import {
  Controller, Get, Param, UseGuards, Request, ParseIntPipe, Query,
} from '@nestjs/common';
import { ClassesService } from './classes.service';
import { JwtAuthGuard, RolesGuard, Roles } from '../auth/guards';

/** Classes, teachers and memberships are managed in the account center and pushed here; Writing only reads them. */
@Controller('api/classes')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ClassesController {
  constructor(private classesService: ClassesService) {}

  @Get()
  @Roles('admin', 'teacher')
  findAll(
    @Request() req: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.classesService.findAll(
      req.user,
      page ? parseInt(page) : undefined,
      limit ? parseInt(limit) : undefined,
    );
  }

  @Get('options')
  @Roles('admin', 'teacher')
  findOptions(@Request() req: any, @Query('includeDeleted') includeDeleted?: string) {
    return this.classesService.findOptions(req.user, includeDeleted === 'true');
  }

  @Get(':id')
  @Roles('admin', 'teacher')
  findOne(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.classesService.findById(id, req.user);
  }

  @Get(':id/stats')
  @Roles('admin', 'teacher')
  getStats(@Param('id', ParseIntPipe) id: number, @Request() req: any) {
    return this.classesService.getClassStats(id, req.user);
  }
}
