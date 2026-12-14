import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import {
  Controller,
  Get,
  Module,
  ServiceUnavailableException,
} from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { AppResolver } from './app.resolver.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PrismaService } from './prisma/prisma.service.js';
import { LedgerService } from './wallet/ledger.service.js';
import { UserService } from './wallet/user.service.js';

@Controller()
class HealthController {
  constructor(private readonly db: PrismaService) {}

  @Get('health')
  async health() {
    try {
      await this.db.$queryRaw`SELECT id FROM wallet_balances LIMIT 0`;
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: true,
      buildSchemaOptions: { numberScalarMode: 'integer' },
      playground: false,
      includeStacktraceInErrorResponses: false,
      formatError: (error) =>
        error.extensions?.code === 'INTERNAL_SERVER_ERROR'
          ? {
              message: 'Internal server error',
              extensions: { code: 'INTERNAL_SERVER_ERROR' },
            }
          : error,
    }),
    PrismaModule,
  ],
  controllers: [HealthController],
  providers: [AppResolver, LedgerService, UserService],
})
export class AppModule {}
