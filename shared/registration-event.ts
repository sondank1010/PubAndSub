export interface RegistrationInput {
  studentId: string;
  courseId: string;
  credits: number;
}

export interface RegistrationEvent extends RegistrationInput {
  eventId: string;
}

export function readRegistration(value: unknown): RegistrationInput | undefined {
  if (!value || typeof value !== 'object') return;

  const { studentId, courseId, credits } = value as Partial<RegistrationInput>;
  if (typeof studentId !== 'string' || !studentId.trim()) return;
  if (typeof courseId !== 'string' || !courseId.trim()) return;
  if (typeof credits !== 'number' || !Number.isSafeInteger(credits) || credits < 1) return;

  return { studentId: studentId.trim(), courseId: courseId.trim(), credits };
}

export function decodeEvent(content: Buffer): RegistrationEvent {
  const value = JSON.parse(content.toString('utf8'));
  const registration = readRegistration(value);
  if (!registration || typeof value.eventId !== 'string' || !value.eventId.trim()) {
    throw new Error('Sự kiện đăng ký không hợp lệ');
  }
  return { ...registration, eventId: value.eventId };
}
