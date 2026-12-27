'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { shoppingApi } from '../../services/shopping.service';
import { useToastStore } from '../../stores/toast.store';
import { useAuthSession } from '../auth/useAuth';
import {
    buildCheckoutFingerprint,
    classifyCheckoutError,
    createCheckoutIdempotencyKey,
    validateCheckoutInput,
} from './checkout-domain';

export function useCheckoutController() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated && session.user);

    const [address, setAddress] = useState('');
    const [country, setCountry] = useState('Vietnam');
    const [postalCode, setPostalCode] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [priceChangedNotice, setPriceChangedNotice] = useState<string | null>(null);

    // Authoritative checkout quote directly from backend (shipping fee, FX rate, line & total VND)
    const {
        data: quote,
        isLoading: quoteLoading,
        isFetching: quoteFetching,
        isError: quoteError,
        error: quoteErrorDetail,
        refetch: refetchQuote,
    } = useQuery({
        queryKey: [...QUERY_KEYS.checkoutQuote, country],
        queryFn: () => shoppingApi.getCheckoutQuote(country),
        enabled: isAuthenticated,
        placeholderData: (prev) => prev,
    });

    // Synchronous lock prevents duplicate orders on rapid double-clicks within the same render tick
    const inFlightRef = useRef(false);
    const idempotencyKeyRef = useRef<string>(createCheckoutIdempotencyKey());
    const lastFingerprintRef = useRef<string>('');

    useEffect(() => {
        if (!sessionLoading && !isAuthenticated) {
            router.replace('/auth/login/form');
        }
    }, [sessionLoading, isAuthenticated, router]);

    const items = quote?.items ?? [];

    const currentFingerprint = useMemo(
        () =>
            buildCheckoutFingerprint({
                address,
                country,
                postalCode,
                totalUsd: quote?.totalUsd ?? '0.00',
                items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
            }),
        [address, country, postalCode, quote?.totalUsd, items],
    );

    useEffect(() => {
        if (
            lastFingerprintRef.current !== '' &&
            lastFingerprintRef.current !== currentFingerprint &&
            !inFlightRef.current
        ) {
            idempotencyKeyRef.current = createCheckoutIdempotencyKey();
        }
        lastFingerprintRef.current = currentFingerprint;
    }, [currentFingerprint]);

    const submitCheckout = async (confirmPriceChange = false) => {
        if (inFlightRef.current || isSubmitting || !quote || quoteFetching) {
            return;
        }

        const validation = validateCheckoutInput({
            itemCount: quote.items.length,
            address,
        });
        if (!validation.valid) {
            showToast('warning', validation.warningMessage);
            return;
        }

        inFlightRef.current = true;
        setIsSubmitting(true);
        setPriceChangedNotice(null);

        const attemptKey = idempotencyKeyRef.current;
        let navigatingToGateway = false;

        try {
            const result = await shoppingApi.checkout(
                {
                    address: address.trim(),
                    country,
                    postalCode: postalCode.trim(),
                    confirmPriceChange,
                    expectedTotalUsd: quote.totalUsd,
                    idempotencyKey: attemptKey,
                },
                attemptKey,
            );

            navigatingToGateway = true;
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart }),
                queryClient.invalidateQueries({ queryKey: QUERY_KEYS.checkoutQuote }),
                queryClient.invalidateQueries({ queryKey: QUERY_KEYS.myOrders }),
            ]);

            if (result.paymentUrl.startsWith('http')) {
                window.location.href = result.paymentUrl;
            } else {
                router.push(result.paymentUrl);
            }
        } catch (err) {
            const classified = classifyCheckoutError(err);

            if (classified.shouldRotateIdempotencyKey) {
                idempotencyKeyRef.current = createCheckoutIdempotencyKey();
            }

            if (classified.shouldRefreshQuote) {
                await Promise.all([
                    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart }),
                    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.checkoutQuote }),
                ]);
            }

            if (classified.kind === 'PRICE_CHANGED') {
                setPriceChangedNotice(classified.message);
            } else {
                showToast('error', classified.message);
            }
        } finally {
            if (!navigatingToGateway) {
                inFlightRef.current = false;
                setIsSubmitting(false);
            }
        }
    };

    const todayFormatted = useMemo(
        () => new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
        [],
    );

    return {
        session,
        sessionLoading,
        isAuthenticated,
        quote,
        quoteLoading,
        quoteFetching,
        quoteError,
        quoteErrorDetail,
        refetchQuote,
        items,
        address,
        country,
        postalCode,
        setAddress,
        setCountry,
        setPostalCode,
        isSubmitting,
        priceChangedNotice,
        todayFormatted,
        submitCheckout,
    };
}
