import { Controller, Get, Injectable, Logger, Module, Param } from '@nestjs/common';
import { subscribe } from '../../shared/rabbitmq';
import type { RegistrationEvent } from '../../shared/registration-event';
import { RegistrationInbox } from '../../shared/registration-inbox';
import { start } from '../../shared/start';

@Injectable()
class EmailService extends RegistrationInbox {
  private readonly logger = new Logger(EmailService.name);

  constructor() {
    super('email');
  }

  handle(event: RegistrationEvent): void {
    if (this.record(event)) {
      this.logger.log(`Đã gửi email cho SV ${event.studentId} xác nhận đăng ký môn ${event.courseId}`);
    }
  }
}

@Controller('emails')
class EmailController {
  constructor(private readonly service: EmailService) {}

  @Get(':studentId')
  list(@Param('studentId') studentId: string) {
    return this.service.forStudent(studentId);
  }
}

@Module({ controllers: [EmailController], providers: [EmailService, subscribe('email', EmailService)] })
class EmailModule {}

void start(EmailModule, 3002);
