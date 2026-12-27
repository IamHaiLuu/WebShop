'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS, useAuthSession, useCart } from '../../hooks/use-shop-queries';
import { shoppingApi } from '../../services/shopping.service';
import { useToastStore } from '../../stores/toast.store';
import {
    buildCheckoutFingerprint,
    classifyCheckoutError,
    computeCheckoutQuote,
    createCheckoutIdempotencyKey,
    validateCheckoutInput,
} from './checkout-domain';

export function useCheckoutController() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated && session.user);
    const { data: cart, isLoading: cartLoading } = useCart(isAuthenticated);

    const [address, setAddressState] = useState('');
    const [country, setCountryState] = useState('Vietnam');
    const [postalCode, setPostalCodeState] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [priceChangedNotice, setPriceChangedNotice] = useState<string | null>(null);

    // Synchronous lock prevents duplicate orders on rapid double-clicks within the same render tick
    const inFlightRef = useRef(false);
    const idempotencyKeyRef = useRef<string>(createCheckoutIdempotencyKey());
    const lastFingerprintRef = useRef<string>('');

    useEffect(() => {
        if (!sessionLoading && !isAuthenticated) {
            router.replace('/auth/login/form');
        }
    }, [sessionLoading, isAuthenticated, router]);

    const items = cart?.items ?? [];
    const cartSubtotalUsd = cart?.totalAmount ?? '0.00';

    const quote = useMemo(
        () => computeCheckoutQuote(items, cartSubtotalUsd, country, session?.checkoutConfig),
        [items, cartSubtotalUsd, country, session?.checkoutConfig],
    );

    const currentFingerprint = useMemo(
        () =>
            buildCheckoutFingerprint({
                address,
                country,
                postalCode,
                totalUsd: quote.totalUsd,
                items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
            }),
        [address, country, postalCode, quote.totalUsd, items],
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

    const setAddress = (next: string) => {
        setAddressState(next);
    };

    const setCountry = (next: string) => {
        setCountryState(next);
    };

    const setPostalCode = (next: string) => {
        setPostalCodeState(next);
    };

    const submitCheckout = async (confirmPriceChange = false) => {
        if (inFlightRef.current || isSubmitting) {
            return;
        }

        const validation = validateCheckoutInput({
            itemCount: items.length,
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
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart });
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.myOrders });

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

            if (classified.shouldRefreshCart) {
                await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart });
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
        cartLoading,
        items,
        quote,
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
