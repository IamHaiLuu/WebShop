import { Module } from '@nestjs/common';
import { MediaController } from './presentation/media.controller';
import { MediaService } from './application/services/media.service';
import { ImageProcessingService } from './infrastructure/image-processing.service';

export { MediaService } from './application/services/media.service';
export { MediaController } from './presentation/media.controller';
export { ImageProcessingService } from './infrastructure/image-processing.service';
export { toMediaDto } from './infrastructure/mappers/media.mapper';

@Module({
    controllers: [MediaController],
    providers: [ImageProcessingService, MediaService],
    exports: [ImageProcessingService, MediaService],
})
export class MediaModule {}
