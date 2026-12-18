import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';

import type { Actor } from '../access/rules.js';
import { CurrentActor } from '../auth/current-actor.decorator.js';
import { AdminGuard, JwtGuard } from '../auth/jwt.guard.js';
import { RosterService } from './roster.service.js';

@Controller('roster')
export class RosterController {
  constructor(private readonly roster: RosterService) {}

  /** Public: always 202, never says whether the account exists. */
  @Post('password-requests')
  @HttpCode(202)
  async requestPassword(@Body() body: { account?: unknown } | undefined) {
    await this.roster.requestPassword(body?.account);
    return { accepted: true };
  }

  @Get('password-requests')
  @UseGuards(JwtGuard)
  listPasswordRequests(@CurrentActor() actor: Actor) {
    return this.roster.listPasswordRequests(actor);
  }

  @Get('tree')
  @UseGuards(JwtGuard)
  tree(@CurrentActor() actor: Actor) {
    return this.roster.tree(actor);
  }

  @Get('schools/:id/teachers')
  @UseGuards(JwtGuard)
  schoolTeachers(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.roster.schoolTeachers(actor, id);
  }

  @Get('classes/:id')
  @UseGuards(JwtGuard)
  getClass(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.roster.getClass(actor, id);
  }

  // ---- admin only -------------------------------------------------------

  @Post('schools')
  @UseGuards(JwtGuard, AdminGuard)
  createSchool(@Body() body: unknown) {
    return this.roster.createSchool(body);
  }

  @Patch('schools/:id')
  @UseGuards(JwtGuard, AdminGuard)
  updateSchool(@Param('id') id: string, @Body() body: unknown) {
    return this.roster.updateSchool(id, body);
  }

  @Delete('schools/:id')
  @UseGuards(JwtGuard, AdminGuard)
  deleteSchool(@Param('id') id: string) {
    return this.roster.deleteSchool(id);
  }

  @Put('schools/:id/teachers/:teacherId')
  @UseGuards(JwtGuard, AdminGuard)
  addSchoolTeacher(@Param('id') id: string, @Param('teacherId') teacherId: string) {
    return this.roster.addSchoolTeacher(id, teacherId);
  }

  @Delete('schools/:id/teachers/:teacherId')
  @UseGuards(JwtGuard, AdminGuard)
  removeSchoolTeacher(@Param('id') id: string, @Param('teacherId') teacherId: string) {
    return this.roster.removeSchoolTeacher(id, teacherId);
  }

  @Patch('classes/:id/platforms')
  @UseGuards(JwtGuard, AdminGuard)
  setClassPlatforms(@Param('id') id: string, @Body() body: unknown) {
    return this.roster.setClassPlatforms(id, body);
  }

  @Post('students/:id/move')
  @HttpCode(200)
  @UseGuards(JwtGuard, AdminGuard)
  moveStudent(@Param('id') id: string, @Body() body: unknown) {
    return this.roster.moveStudent(id, body);
  }

  @Post('classes/:id/move')
  @HttpCode(200)
  @UseGuards(JwtGuard, AdminGuard)
  moveClass(@Param('id') id: string, @Body() body: unknown) {
    return this.roster.moveClass(id, body);
  }

  @Post('teachers/:id/move')
  @HttpCode(200)
  @UseGuards(JwtGuard, AdminGuard)
  moveTeacher(@Param('id') id: string, @Body() body: unknown) {
    return this.roster.moveTeacher(id, body);
  }

  // ---- admin or class teacher -------------------------------------------

  @Post('classes')
  @UseGuards(JwtGuard)
  createClass(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.roster.createClass(actor, body);
  }

  @Patch('classes/:id')
  @UseGuards(JwtGuard)
  updateClass(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.roster.updateClass(actor, id, body);
  }

  @Delete('classes/:id')
  @UseGuards(JwtGuard)
  deleteClass(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.roster.deleteClass(actor, id);
  }

  @Put('classes/:id/teachers/:teacherId')
  @UseGuards(JwtGuard)
  putClassTeacher(@CurrentActor() actor: Actor, @Param('id') id: string, @Param('teacherId') teacherId: string, @Body() body: unknown) {
    return this.roster.putClassTeacher(actor, id, teacherId, body);
  }

  @Delete('classes/:id/teachers/:teacherId')
  @UseGuards(JwtGuard)
  removeClassTeacher(@CurrentActor() actor: Actor, @Param('id') id: string, @Param('teacherId') teacherId: string) {
    return this.roster.removeClassTeacher(actor, id, teacherId);
  }

  @Post('classes/:id/students/import')
  @HttpCode(200)
  @UseGuards(JwtGuard)
  importStudents(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.roster.importStudents(actor, id, body);
  }

  @Post('classes/:id/students')
  @UseGuards(JwtGuard)
  createStudent(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.roster.createStudent(actor, id, body);
  }

  @Delete('classes/:id/students/:studentId')
  @UseGuards(JwtGuard)
  removeStudent(@CurrentActor() actor: Actor, @Param('id') id: string, @Param('studentId') studentId: string) {
    return this.roster.removeStudent(actor, id, studentId);
  }

  @Patch('students/:id')
  @UseGuards(JwtGuard)
  updateStudent(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.roster.updateStudent(actor, id, body);
  }

  @Post('students/:id/reset-password')
  @HttpCode(200)
  @UseGuards(JwtGuard)
  resetPassword(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.roster.resetPassword(actor, id, body);
  }
}
