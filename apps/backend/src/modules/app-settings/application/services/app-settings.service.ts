import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SiteSettingsDto, type UpdateSiteSettingsPayload } from '@webshop/contracts';
import { type AuthenticatedSessionUser } from '../../../../common/decorators/auth.decorators';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../../../infrastructure/redis/redis.service';
import { AuditLogsService } from '../../../audit-logs/audit-logs.module';
import {
    buildDefaultSiteSettings,
    type RuntimeBusinessConfig,
    SETTINGS_CACHE_KEY,
    SETTINGS_CACHE_TTL,
    SETTINGS_KEY,
    updateSettingsSchema,
} from '../../domain/app-settings.defaults';

@Injectable()
export class AppSettingsService {
    constructor(
        private readonly prisma: PrismaService,
        @Optional() private readonly redis?: RedisService,
        @Optional() private readonly auditLogs?: AuditLogsService,
    ) {}

    async getSiteSettings(): Promise<SiteSettingsDto> {
        const cached = await this.redis?.getJson<SiteSettingsDto>(SETTINGS_CACHE_KEY);
        if (cached) {
            return cached;
        }

        const defaults = buildDefaultSiteSettings();
        let row: { value: Prisma.JsonValue; updatedAt: Date } | null = null;
        try {
            row = await this.prisma.appSetting.findUnique({
                where: { key: SETTINGS_KEY },
                select: { value: true, updatedAt: true },
            });
        } catch {
            return defaults;
        }

        if (!row || !row.value || typeof row.value !== 'object' || Array.isArray(row.value)) {
            await this.redis?.setJson(SETTINGS_CACHE_KEY, defaults, SETTINGS_CACHE_TTL);
            return defaults;
        }

        const stored = row.value as Partial<SiteSettingsDto>;
        const merged: SiteSettingsDto = {
            ...defaults,
            ...stored,
            heroSlides:
                Array.isArray(stored.heroSlides) && stored.heroSlides.length > 0
                    ? stored.heroSlides
                    : defaults.heroSlides,
            aboutStats:
                Array.isArray(stored.aboutStats) && stored.aboutStats.length > 0
                    ? stored.aboutStats
                    : defaults.aboutStats,
            updatedAt: row.updatedAt.toISOString(),
        };

        await this.redis?.setJson(SETTINGS_CACHE_KEY, merged, SETTINGS_CACHE_TTL);
        return merged;
    }

    async getRuntimeBusinessConfig(): Promise<RuntimeBusinessConfig> {
        const settings = await this.getSiteSettings();
        const domestic = Number(settings.domesticShippingFeeUsd);
        const intl = Number(settings.internationalShippingFeeUsd);
        return {
            domesticShippingFeeUsd: Number.isFinite(domestic) && domestic >= 0 ? domestic : 0,
            internationalShippingFeeUsd: Number.isFinite(intl) && intl >= 0 ? intl : 15,
            exchangeRateUsdToVnd:
                Number.isFinite(settings.exchangeRateUsdToVnd) && settings.exchangeRateUsdToVnd > 0
                    ? settings.exchangeRateUsdToVnd
                    : 25000,
            orderReservationTtlMinutes:
                Number.isInteger(settings.orderReservationTtlMinutes) &&
                settings.orderReservationTtlMinutes >= 5
                    ? settings.orderReservationTtlMinutes
                    : 15,
            lowStockThreshold:
                Number.isInteger(settings.lowStockThreshold) && settings.lowStockThreshold >= 1
                    ? settings.lowStockThreshold
                    : 5,
        };
    }

    async updateSiteSettings(
        rawPayload: UpdateSiteSettingsPayload,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<SiteSettingsDto> {
        const parsed = updateSettingsSchema.safeParse(rawPayload);
        if (!parsed.success) {
            const firstMsg = parsed.error.issues[0]?.message || 'Cấu hình ứng dụng không hợp lệ.';
            throw new BadRequestException(firstMsg);
        }

        const current = await this.getSiteSettings();
        const patch = parsed.data;
        const normalizedPatch: UpdateSiteSettingsPayload = {
            ...patch,
            ...(patch.domesticShippingFeeUsd !== undefined
                ? { domesticShippingFeeUsd: Number(patch.domesticShippingFeeUsd).toFixed(2) }
                : {}),
            ...(patch.internationalShippingFeeUsd !== undefined
                ? {
                      internationalShippingFeeUsd: Number(
                          patch.internationalShippingFeeUsd,
                      ).toFixed(2),
                  }
                : {}),
        };

        const { updatedAt: _prevUpdated, ...currentCore } = current;
        const nextStored = {
            ...currentCore,
            ...normalizedPatch,
        };

        const saved = await this.prisma.appSetting.upsert({
            where: { key: SETTINGS_KEY },
            update: {
                value: nextStored as unknown as Prisma.InputJsonValue,
                updatedByUserId: actor.userId,
            },
            create: {
                key: SETTINGS_KEY,
                value: nextStored as unknown as Prisma.InputJsonValue,
                updatedByUserId: actor.userId,
            },
        });

        await Promise.all([
            this.redis?.invalidateByPrefix('cache:settings:'),
            this.redis?.invalidateByPrefix('cache:dashboard:'),
        ]);

        const changedKeys = Object.keys(normalizedPatch);
        const beforeDiff: Record<string, unknown> = {};
        const afterDiff: Record<string, unknown> = {};
        for (const k of changedKeys) {
            beforeDiff[k] = (currentCore as Record<string, unknown>)[k];
            afterDiff[k] = (nextStored as Record<string, unknown>)[k];
        }

        await this.auditLogs?.record({
            actorUserId: actor.userId,
            action: 'ADMIN_SITE_SETTINGS_UPDATED',
            entityType: 'AppSetting',
            entityId: SETTINGS_KEY,
            metadata: {
                changedKeys,
                before: beforeDiff,
                after: afterDiff,
            },
            ipAddress,
        });

        const result: SiteSettingsDto = {
            ...nextStored,
            updatedAt: saved.updatedAt.toISOString(),
        };
        await this.redis?.setJson(SETTINGS_CACHE_KEY, result, SETTINGS_CACHE_TTL);
        return result;
    }

    async resetToDefaults(
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<SiteSettingsDto> {
        await this.prisma.appSetting.deleteMany({
            where: { key: SETTINGS_KEY },
        });
        await Promise.all([
            this.redis?.invalidateByPrefix('cache:settings:'),
            this.redis?.invalidateByPrefix('cache:dashboard:'),
        ]);

        await this.auditLogs?.record({
            actorUserId: actor.userId,
            action: 'ADMIN_SITE_SETTINGS_RESET',
            entityType: 'AppSetting',
            entityId: SETTINGS_KEY,
            metadata: { resetAt: new Date().toISOString() },
            ipAddress,
        });

        return this.getSiteSettings();
    }
}
