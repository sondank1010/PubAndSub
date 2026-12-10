import { Controller, Get, Injectable, Logger, Module, Param } from '@nestjs/common';
import { subscribe } from '../../shared/rabbitmq';
import type { RegistrationEvent } from '../../shared/registration-event';
import { RegistrationInbox } from '../../shared/registration-inbox';
import { start } from '../../shared/start';

const pricePerCreditVnd = 150_000;

@Injectable()
class TuitionService extends RegistrationInbox {
  private readonly logger = new Logger(TuitionService.name);

  constructor() {
    super('tuition');
  }

  handle(event: RegistrationEvent): void {
    if (this.record(event)) {
      const { totalVnd } = this.balance(event.studentId);
      this.logger.log(`Học phí SV ${event.studentId}: ${totalVnd} đồng`);
    } else {
      this.logger.log(`Bỏ qua sự kiện học phí trùng ${event.eventId}`);
    }
  }

  balance(studentId: string) {
    const registrations = this.forStudent(studentId);
    const totalCredits = registrations.reduce((total, event) => total + BigInt(event.credits), 0n);
    return {
      studentId,
      pricePerCreditVnd,
      registrationCount: registrations.length,
      totalVnd: (totalCredits * BigInt(pricePerCreditVnd)).toString(),
    };
  }
}

@Controller('tuition')
class TuitionController {
  constructor(private readonly service: TuitionService) {}

  @Get(':studentId')
  balance(@Param('studentId') studentId: string) {
    return this.service.balance(studentId);
  }
}

@Module({ controllers: [TuitionController], providers: [TuitionService, subscribe('tuition', TuitionService)] })
class TuitionModule {}

void start(TuitionModule, 3003);
