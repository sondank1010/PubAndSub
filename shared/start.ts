import 'reflect-metadata';
import { Logger, type Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

export async function start(module: Type<unknown>, defaultPort: number): Promise<void> {
  const app = await NestFactory.create(module);
  app.enableShutdownHooks();

  try {
    await app.listen(Number(process.env.PORT ?? defaultPort), '127.0.0.1');
    Logger.log(await app.getUrl());
  } catch (error) {
    await app.close();
    throw error;
  }
}
