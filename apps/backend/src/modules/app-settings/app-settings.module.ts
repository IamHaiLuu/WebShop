import { Global, Module } from '@nestjs/common';
import { AppSettingsController } from './presentation/app-settings.controller';
import { AppSettingsService } from './application/services/app-settings.service';

export {
    buildDefaultSiteSettings,
    DEFAULT_ABOUT_STATS,
    DEFAULT_HERO_SLIDES,
    type RuntimeBusinessConfig,
} from './domain/app-settings.defaults';
export { AppSettingsService } from './application/services/app-settings.service';
export { AppSettingsController } from './presentation/app-settings.controller';

@Global()
@Module({
    controllers: [AppSettingsController],
    providers: [AppSettingsService],
    exports: [AppSettingsService],
})
export class AppSettingsModule {}
