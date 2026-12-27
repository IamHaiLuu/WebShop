import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { RequestWithAuth } from '../decorators/auth.decorators';

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
    private readonly logger = new Logger('HTTP');

    use(req: RequestWithAuth, res: Response, next: NextFunction): void {
        const incomingId = req.headers['x-request-id'];
        const requestId =
            typeof incomingId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(incomingId)
                ? incomingId
                : randomUUID();

        req.requestId = requestId;
        res.setHeader('X-Request-Id', requestId);

        const startedAt = Date.now();
        res.on('finish', () => {
            const durationMs = Date.now() - startedAt;
            const userTag = req.sessionUser ? `user=${req.sessionUser.userId}` : 'anon';
            this.logger.log(
                JSON.stringify({
                    requestId,
                    method: req.method,
                    path: req.originalUrl.split('?')[0],
                    statusCode: res.statusCode,
                    durationMs,
                    actor: userTag,
                }),
            );
        });

        next();
    }
}
