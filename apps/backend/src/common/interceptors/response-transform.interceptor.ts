import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { RAW_RESPONSE_KEY, RequestWithAuth } from '../decorators/auth.decorators';

@Injectable()
export class ResponseTransformInterceptor implements NestInterceptor {
    constructor(private readonly reflector: Reflector) {}

    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
        const isRaw = this.reflector.getAllAndOverride<boolean>(RAW_RESPONSE_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isRaw) {
            return next.handle();
        }

        const req = context.switchToHttp().getRequest<RequestWithAuth>();
        return next.handle().pipe(
            map((data: unknown) => {
                if (
                    data !== null &&
                    typeof data === 'object' &&
                    'success' in (data as Record<string, unknown>)
                ) {
                    return data;
                }
                return {
                    success: true,
                    data,
                    requestId: req.requestId,
                };
            }),
        );
    }
}
