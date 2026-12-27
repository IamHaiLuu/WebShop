import {
    Controller,
    Delete,
    Get,
    Param,
    ParseUUIDPipe,
    Post,
    Query,
    Req,
    Res,
    UploadedFile,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    RawResponse,
    type RequestWithAuth,
} from '../../../common/decorators/auth.decorators';
import { MediaService } from '../application/services/media.service';

@ApiTags('Media')
@Controller('media')
export class MediaController {
    constructor(private readonly mediaService: MediaService) {}

    @Post('upload')
    @ApiConsumes('multipart/form-data')
    @ApiOperation({ summary: 'Validate, optimize to WebP via Sharp, and store in Garage' })
    @UseInterceptors(
        FileInterceptor('file', {
            limits: { fileSize: 15 * 1024 * 1024 },
        }),
    )
    async upload(
        @UploadedFile() file: Express.Multer.File | undefined,
        @Query('purpose') purpose: string | undefined,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.mediaService.uploadImage(file, purpose, actor, req.ip);
    }

    @Public()
    @RawResponse()
    @Get(':id')
    @ApiOperation({ summary: 'Stream media image variant (thumbnail, detail, avatar)' })
    async streamMedia(
        @Param('id', ParseUUIDPipe) id: string,
        @Query('variant') variant: string | undefined,
        @CurrentUser() requester: AuthenticatedSessionUser | undefined,
        @Req() req: RequestWithAuth,
        @Res() res: Response,
    ): Promise<void> {
        const result = await this.mediaService.resolveAndDownload(id, variant, requester);

        if (req.headers['if-none-match'] === result.etag) {
            res.status(304).end();
            return;
        }

        res.setHeader('Content-Type', result.contentType);
        res.setHeader('Content-Length', String(result.buffer.length));
        res.setHeader('ETag', result.etag);
        res.setHeader('X-Content-Type-Options', 'nosniff');

        if (result.isPrivate) {
            res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        } else {
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        }

        res.status(200).send(result.buffer);
    }

    @Delete(':id')
    @ApiOperation({ summary: 'Delete unreferenced media object safely' })
    async remove(
        @Param('id', ParseUUIDPipe) id: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.mediaService.deleteMediaSafely(id, actor, req.ip);
    }
}
