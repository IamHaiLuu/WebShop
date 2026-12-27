import { Global, Module } from '@nestjs/common';
import { AuditLogsController } from './presentation/audit-logs.controller';
import { AuditLogsService } from './application/services/audit-logs.service';

export {
    AuditLogsService,
    type RecordAuditParams,
} from './application/services/audit-logs.service';
export { AuditLogsController } from './presentation/audit-logs.controller';

@Global()
@Module({
    controllers: [AuditLogsController],
    providers: [AuditLogsService],
    exports: [AuditLogsService],
})
export class AuditLogsModule {}
