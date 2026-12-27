import { Module } from '@nestjs/common';
import { DashboardController } from './presentation/dashboard.controller';
import { DashboardService } from './application/services/dashboard.service';

export { DashboardService } from './application/services/dashboard.service';
export { DashboardController } from './presentation/dashboard.controller';

@Module({
    controllers: [DashboardController],
    providers: [DashboardService],
    exports: [DashboardService],
})
export class DashboardModule {}
