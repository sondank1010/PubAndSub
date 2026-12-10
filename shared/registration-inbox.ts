import type { OnApplicationShutdown } from '@nestjs/common';
import { openDatabase } from './database';
import type { RegistrationEvent } from './registration-event';

export class RegistrationInbox implements OnApplicationShutdown {
  private readonly db;
  private readonly insert;
  private readonly list;

  constructor(service: string) {
    this.db = openDatabase(service, `
      CREATE TABLE IF NOT EXISTS registrations (
        eventId TEXT PRIMARY KEY NOT NULL,
        studentId TEXT NOT NULL,
        courseId TEXT NOT NULL,
        credits INTEGER NOT NULL CHECK (credits > 0)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS registrations_by_student
        ON registrations (studentId, courseId, eventId);
    `);
    this.insert = this.db.prepare(`
      INSERT INTO registrations (eventId, studentId, courseId, credits)
      VALUES (?, ?, ?, ?) ON CONFLICT (eventId) DO NOTHING
    `);
    this.list = this.db.prepare(`
      SELECT eventId, studentId, courseId, credits FROM registrations
      WHERE studentId = ? ORDER BY courseId, eventId
    `);
  }

  record(event: RegistrationEvent): boolean {
    return this.insert.run(event.eventId, event.studentId, event.courseId, event.credits).changes === 1;
  }

  forStudent(studentId: string): RegistrationEvent[] {
    return this.list.all(studentId) as unknown as RegistrationEvent[];
  }

  onApplicationShutdown(): void {
    this.db.close();
  }
}
