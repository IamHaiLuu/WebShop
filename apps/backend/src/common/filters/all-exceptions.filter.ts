import {
    ExceptionFilter,
    Catch,
    ArgumentsHost,
    HttpException,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiErrorResponse } from '@webshop/contracts';
import { RequestWithAuth } from '../decorators/auth.decorators';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
    private readonly logger = new Logger(AllExceptionsFilter.name);

    catch(exception: unknown, host: ArgumentsHost): void {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();
        const request = ctx.getRequest<RequestWithAuth>();

        if (response.headersSent) {
            return;
        }

        let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
        let errorName = 'InternalServerError';
        let message: string | string[] =
            'Hệ thống đang bận hoặc gặp sự cố tạm thời. Vui lòng thử lại.';

        if (exception instanceof HttpException) {
            statusCode = exception.getStatus();
            const resBody = exception.getResponse();
            if (typeof resBody === 'string') {
                message = resBody;
                errorName = exception.name;
            } else if (typeof resBody === 'object' && resBody !== null) {
                const obj = resBody as Record<string, unknown>;
                message = (obj.message as string | string[]) ?? exception.message;
                errorName = (obj.error as string) ?? exception.name;
            }
        } else if (exception instanceof Error) {
            this.logger.error(
                `[${request.requestId ?? 'no-req-id'}] Unhandled error on ${request.method} ${request.originalUrl}: ${exception.message}`,
                exception.stack,
            );
        }

        const payload: ApiErrorResponse = {
            success: false,
            statusCode,
            error: errorName,
            message,
            requestId: request.requestId,
            timestamp: new Date().toISOString(),
            path: request.originalUrl,
        };

        response.status(statusCode).json(payload);
    }
}
