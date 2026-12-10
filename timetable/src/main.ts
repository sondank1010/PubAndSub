import { Controller, Get, Injectable, Logger, Module, Param } from '@nestjs/common';
import { subscribe } from '../../shared/rabbitmq';
import type { RegistrationEvent } from '../../shared/registration-event';
import { RegistrationInbox } from '../../shared/registration-inbox';
import { start } from '../../shared/start';

@Injectable()
class TimetableService extends RegistrationInbox {
  private readonly logger = new Logger(TimetableService.name);

  constructor() {
    super('timetable');
  }

  handle(event: RegistrationEvent): void {
    if (this.record(event)) {
      const { courses } = this.timetable(event.studentId);
      this.logger.log(`Thời khóa biểu SV ${event.studentId}: ${courses.join(', ')}`);
    }
  }

  timetable(studentId: string) {
    const courses = [...new Set(this.forStudent(studentId).map((event) => event.courseId))];
    return { studentId, courses };
  }
}

@Controller('timetable')
class TimetableController {
  constructor(private readonly service: TimetableService) {}

  @Get(':studentId')
  list(@Param('studentId') studentId: string) {
    return this.service.timetable(studentId);
  }
}

@Module({ controllers: [TimetableController], providers: [TimetableService, subscribe('timetable', TimetableService)] })
class TimetableModule {}

void start(TimetableModule, 3004);
