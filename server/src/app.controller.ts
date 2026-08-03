import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AppService } from './app.service';
import { JwtAuthGuard, RolesGuard, Roles } from './auth/guards';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('api/dashboard/stats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('teacher', 'admin', 'viewer')
  async getStats(@Request() req: any) {
    return this.appService.getDashboardStats(req.user);
  }

  @Get('api/announcements/active')
  getActiveAnnouncements() {
    return this.appService.getActiveAnnouncements();
  }

  @Get('api/announcements')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  getAnnouncements() {
    return this.appService.getAnnouncements();
  }

  @Post('api/announcements')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  createAnnouncement(@Body() body: any, @Request() req: any) {
    return this.appService.createAnnouncement(body, req.user);
  }

  @Put('api/announcements/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  updateAnnouncement(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.appService.updateAnnouncement(id, body);
  }

  @Delete('api/announcements/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  deleteAnnouncement(@Param('id', ParseIntPipe) id: number) {
    return this.appService.deleteAnnouncement(id);
  }
}
