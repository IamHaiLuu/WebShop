import { Global, Module } from '@nestjs/common';
import { NotificationsController } from './presentation/notifications.controller';
import { NotificationsService } from './application/services/notifications.service';

export {
    ContactMessageDto,
    NewsletterSubscribeDto,
    UpdateContactTicketDto,
    UpdateSubscriberStatusDto,
} from './application/dto/notifications.dto';
export { NotificationsService } from './application/services/notifications.service';
export { NotificationsController } from './presentation/notifications.controller';

@Global()
@Module({
    controllers: [NotificationsController],
    providers: [NotificationsService],
    exports: [NotificationsService],
})
export class NotificationsModule {}
