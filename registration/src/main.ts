import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  Post,
  ServiceUnavailableException,
  type BeforeApplicationShutdown,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Channel } from 'amqplib';
import { openDatabase } from '../../shared/database';
import { connectRabbit, exchange } from '../../shared/rabbitmq';
import { readRegistration, type RegistrationEvent } from '../../shared/registration-event';
import { start } from '../../shared/start';

@Injectable()
class RegistrationService implements BeforeApplicationShutdown, OnApplicationShutdown {
  private readonly logger = new Logger(RegistrationService.name);
  private readonly db = openDatabase('registration', `
    CREATE TABLE IF NOT EXISTS registrations (
      eventId TEXT PRIMARY KEY NOT NULL,
      studentId TEXT NOT NULL,
      courseId TEXT NOT NULL,
      credits INTEGER NOT NULL CHECK (credits > 0),
      UNIQUE (studentId, courseId)
    ) STRICT;
  `);
  private readonly insert = this.db.prepare(`
    INSERT INTO registrations (eventId, studentId, courseId, credits)
    VALUES (?, ?, ?, ?) ON CONFLICT (studentId, courseId) DO NOTHING
    RETURNING eventId, studentId, courseId, credits
  `);
  private readonly findByCourse = this.db.prepare(`
    SELECT eventId, studentId, courseId, credits FROM registrations
    WHERE studentId = ? AND courseId = ?
  `);
  private readonly findById = this.db.prepare(`
    SELECT eventId, studentId, courseId, credits FROM registrations WHERE eventId = ?
  `);
  private readonly connection = connectRabbit(this.logger);
  private readonly publisher = this.connection.createChannel({
    json: true,
    confirm: true,
    publishTimeout: 5000,
    setup: async (channel: Channel) => {
      await channel.assertExchange(exchange, 'fanout', { durable: true });
    },
  });

  constructor() {
    this.publisher.on('error', (err) => this.logger.error(String(err)));
  }

  async register(body: unknown): Promise<RegistrationEvent> {
    const input = readRegistration(body);
    if (!input) {
      throw new BadRequestException('Cần studentId, courseId và credits là số nguyên dương');
    }
    const { studentId, courseId, credits } = input;
    const row = this.insert.get(randomUUID(), studentId, courseId, credits)
      ?? this.findByCourse.get(studentId, courseId);
    const event = row as unknown as RegistrationEvent;
    if (event.credits !== credits) {
      throw new ConflictException('Môn đã được đăng ký với số tín chỉ khác');
    }
    return this.publish(event);
  }

  get(eventId: string): RegistrationEvent {
    const event = this.findById.get(eventId) as unknown as RegistrationEvent | undefined;
    if (!event) throw new NotFoundException('Không tìm thấy thông báo đăng ký');
    return event;
  }

  replay(eventId: string): Promise<RegistrationEvent> {
    return this.publish(this.get(eventId));
  }

  private async publish(event: RegistrationEvent): Promise<RegistrationEvent> {
    try {
      await this.publisher.publish(exchange, '', event, {
        contentType: 'application/json',
        messageId: event.eventId,
        persistent: true,
      });
    } catch (error) {
      this.logger.error(`RabbitMQ chưa xác nhận ${event.eventId}: ${String(error)}`);
      throw new ServiceUnavailableException({
        message: 'Đã lưu đăng ký. RabbitMQ chưa xác nhận thông báo. Có thể gửi lại bằng eventId.',
        eventId: event.eventId,
      });
    }
    this.logger.log(`Đã phát ${event.eventId} cho SV ${event.studentId}, môn ${event.courseId}`);
    return event;
  }

  beforeApplicationShutdown(): Promise<void> {
    return this.connection.close();
  }

  onApplicationShutdown(): void {
    this.db.close();
  }
}

@Controller('registrations')
class RegistrationController {
  constructor(private readonly service: RegistrationService) {}

  @Post()
  register(@Body() body: unknown) {
    return this.service.register(body);
  }

  @Get(':eventId')
  get(@Param('eventId') eventId: string) {
    return this.service.get(eventId);
  }

  @Post(':eventId/replay')
  @HttpCode(200)
  replay(@Param('eventId') eventId: string) {
    return this.service.replay(eventId);
  }
}

@Module({ controllers: [RegistrationController], providers: [RegistrationService] })
class RegistrationModule {}

void start(RegistrationModule, 3001);
