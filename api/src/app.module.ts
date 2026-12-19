import { DynamicModule, Module } from '@nestjs/common';
import type { Config } from './core/config/config.js';

@Module({})
export class AppModule {
  static forRoot(_config: Config): DynamicModule {
    return { module: AppModule };
  }
}
