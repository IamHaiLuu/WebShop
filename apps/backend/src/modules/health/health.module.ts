import {
    Controller,
    Get,
    Inject,
    Injectable,
    Module,
    ServiceUnavailableException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { Public } from '../../common/decorators/auth.decorators';
import { STORAGE_PROVIDER, type StorageProvider } from '../storage/storage.module';

@Injectable()
export class HealthService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly redis: RedisService,
        @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    ) {}

    async checkAll() {
        const [postgresOk, redisOk, garageOk] = await Promise.all([
            this.prisma.isHealthy(),
            this.redis.ping(),
            this.storage.isHealthy(),
        ]);

        const status = postgresOk && redisOk && garageOk ? 'ok' : postgresOk ? 'degraded' : 'down';
        const payload = {
            status,
            timestamp: new Date().toISOString(),
            services: {
                postgres: postgresOk ? 'up' : 'down',
                redis: redisOk ? 'up' : 'down',
                garage: garageOk ? 'up' : 'down',
            },
        };

        if (!postgresOk) {
            throw new ServiceUnavailableException(payload);
        }

        return payload;
    }
}

@ApiTags('Health')
@Controller('health')
export class HealthController {
    constructor(private readonly healthService: HealthService) {}

    @Public()
    @Get()
    @ApiOperation({
        summary: 'Check health of NestJS Backend, PostgreSQL, Redis, and Garage Storage',
    })
    async check() {
        return this.healthService.checkAll();
    }
}

@Module({
    controllers: [HealthController],
    providers: [HealthService],
})
export class HealthModule {}
