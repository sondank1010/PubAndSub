import { Logger, type BeforeApplicationShutdown, type Provider, type Type } from '@nestjs/common';
import { connect } from 'amqp-connection-manager';
import type { Channel } from 'amqplib';
import { decodeEvent, type RegistrationEvent } from './registration-event';

export const exchange = process.env.AMQP_EXCHANGE ?? 'course.enrolled';

export function connectRabbit(logger: Logger) {
  const connection = connect([process.env.AMQP_URL ?? 'amqp://guest:guest@127.0.0.1:5672'], {
    reconnectTimeInSeconds: 2,
  });
  connection.on('connectFailed', ({ err }) => logger.warn(`RabbitMQ: ${err.message}`));
  connection.on('disconnect', ({ err }) => logger.warn(`RabbitMQ: ${String(err)}`));
  return connection;
}

interface RegistrationHandler {
  handle(event: RegistrationEvent): void;
}

class RegistrationSubscription implements BeforeApplicationShutdown {
  private readonly connection;

  constructor(service: string, handler: RegistrationHandler) {
    const logger = new Logger(service);
    const queue = process.env.SUBSCRIBER_QUEUE ?? `${exchange}.${service}`;
    const deadLetterQueue = `${queue}.dead`;
    this.connection = connectRabbit(logger);

    const consumer = this.connection.createChannel({
      name: queue,
      setup: async (channel: Channel) => {
        await channel.assertExchange(exchange, 'fanout', { durable: true });
        await channel.assertQueue(deadLetterQueue, { durable: true });
        await channel.assertQueue(queue, {
          durable: true,
          deadLetterExchange: '',
          deadLetterRoutingKey: deadLetterQueue,
        });
        await channel.bindQueue(queue, exchange, '');
        await channel.prefetch(1);
        await channel.consume(queue, (message) => {
          if (!message) return;

          try {
            handler.handle(decodeEvent(message.content));
          } catch (error) {
            logger.error(`Chuyển sự kiện sang ${deadLetterQueue}: ${String(error)}`);
            channel.nack(message, false, false);
            return;
          }
          channel.ack(message);
        }, { noAck: false });
        logger.log(`Đang đọc queue ${queue}`);
      },
    });
    consumer.on('error', (err) => logger.error(String(err)));
  }

  beforeApplicationShutdown(): Promise<void> {
    return this.connection.close();
  }
}

export function subscribe(service: string, handler: Type<RegistrationHandler>): Provider {
  return {
    provide: RegistrationSubscription,
    inject: [handler],
    useFactory: (instance: RegistrationHandler) => new RegistrationSubscription(service, instance),
  };
}
