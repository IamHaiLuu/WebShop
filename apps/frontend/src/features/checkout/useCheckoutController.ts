'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PaymentProviderCode, UserAddressDto } from '@webshop/contracts';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { buildLoginUrlWithReturn } from '../../lib/return-url';
import { accountApi } from '../../services/account.service';
import { shoppingApi } from '../../services/shopping.service';
import { useToastStore } from '../../stores/toast.store';
import { useMyAddresses } from '../account/useAccount';
import { useAuthSession } from '../auth/useAuth';
import {
    buildCheckoutFingerprint,
    classifyCheckoutError,
    createCheckoutIdempotencyKey,
    validateCheckoutInput,
} from './checkout-domain';

export type CheckoutPaymentChoice = 'ONLINE' | 'COD';

export function useCheckoutController() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated && session.user);

    const [address, setAddress] = useState('');
    const [country, setCountry] = useState('Vietnam');
    const [postalCode, setPostalCode] = useState('');
    const [customerNote, setCustomerNote] = useState('');
    const onlinePaymentAvailable = Boolean(
        session?.paymentProviders?.vnpayEnabled || session?.paymentProviders?.mockEnabled,
    );
    const defaultToCod = Boolean(
        session &&
        (!onlinePaymentAvailable ||
            session.paymentProviders?.defaultProvider === PaymentProviderCode.COD),
    );
    const [paymentChoice, setPaymentChoice] = useState<CheckoutPaymentChoice>('ONLINE');
    const syncedDefaultPaymentRef = useRef(false);

    useEffect(() => {
        if (!session || syncedDefaultPaymentRef.current) return;
        syncedDefaultPaymentRef.current = true;
        if (defaultToCod) {
            setPaymentChoice('COD');
        }
    }, [session, defaultToCod]);
    const [couponInput, setCouponInput] = useState('');
    const [appliedCouponCode, setAppliedCouponCode] = useState('');
    const [couponFeedback, setCouponFeedback] = useState<{
        valid: boolean;
        text: string;
    } | null>(null);
    const [validatingCoupon, setValidatingCoupon] = useState(false);

    const [selectedAddressId, setSelectedAddressId] = useState<string>('');
    const [saveToAddressBook, setSaveToAddressBook] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [priceChangedNotice, setPriceChangedNotice] = useState<string | null>(null);
    const prefilledDefaultRef = useRef(false);

    const { data: savedAddresses = [] } = useMyAddresses(isAuthenticated);

    useEffect(() => {
        if (prefilledDefaultRef.current || savedAddresses.length === 0) {
            return;
        }
        const defaultAddr = savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0];
        if (defaultAddr && !address.trim()) {
            prefilledDefaultRef.current = true;
            setSelectedAddressId(defaultAddr.id);
            setAddress(defaultAddr.address);
            setCountry(defaultAddr.country || 'Vietnam');
            setPostalCode(defaultAddr.postalCode || '');
        }
    }, [savedAddresses, address]);

    const applySavedAddress = (addr: UserAddressDto) => {
        setSelectedAddressId(addr.id);
        setAddress(addr.address);
        setCountry(addr.country || 'Vietnam');
        setPostalCode(addr.postalCode || '');
        setSaveToAddressBook(false);
    };

    // Authoritative checkout quote directly from backend (shipping fee, coupon discount, FX rate, VND totals)
    const {
        data: quote,
        isLoading: quoteLoading,
        isFetching: quoteFetching,
        isError: quoteError,
        error: quoteErrorDetail,
        refetch: refetchQuote,
    } = useQuery({
        queryKey: [...QUERY_KEYS.checkoutQuote, country, appliedCouponCode],
        queryFn: () => shoppingApi.getCheckoutQuote(country, appliedCouponCode || undefined),
        enabled: isAuthenticated,
        placeholderData: (prev) => prev,
    });

    const applyCoupon = async () => {
        const trimmed = couponInput.trim().toUpperCase();
        if (!trimmed) {
            setCouponFeedback({ valid: false, text: 'Vui lòng nhập mã giảm giá.' });
            return;
        }
        setValidatingCoupon(true);
        try {
            const res = await shoppingApi.validateCoupon(trimmed, quote?.subtotalUsd);
            if (res.valid) {
                setAppliedCouponCode(res.code);
                setCouponInput(res.code);
                setCouponFeedback({ valid: true, text: res.message });
                showToast('success', res.message);
            } else {
                setAppliedCouponCode('');
                setCouponFeedback({ valid: false, text: res.message });
            }
        } catch {
            setCouponFeedback({ valid: false, text: 'Không thể kiểm tra mã giảm giá lúc này.' });
        } finally {
            setValidatingCoupon(false);
        }
    };

    const removeCoupon = () => {
        setAppliedCouponCode('');
        setCouponInput('');
        setCouponFeedback(null);
    };

    // Synchronous lock prevents duplicate orders on rapid double-clicks within the same render tick
    const inFlightRef = useRef(false);
    const idempotencyKeyRef = useRef<string>(createCheckoutIdempotencyKey());
    const lastFingerprintRef = useRef<string>('');

    useEffect(() => {
        if (!sessionLoading && !isAuthenticated) {
            router.replace(buildLoginUrlWithReturn('/cart/checkout'));
        }
    }, [sessionLoading, isAuthenticated, router]);

    const items = quote?.items ?? [];

    const currentFingerprint = useMemo(
        () =>
            buildCheckoutFingerprint({
                address,
                country,
                postalCode,
                couponCode: appliedCouponCode,
                customerNote,
                paymentMethod: paymentChoice,
                totalUsd: quote?.totalUsd ?? '0.00',
                items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
            }),
        [
            address,
            country,
            postalCode,
            appliedCouponCode,
            customerNote,
            paymentChoice,
            quote?.totalUsd,
            items,
        ],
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
            if (saveToAddressBook && session?.user) {
                await accountApi
                    .createMyAddress({
                        label: 'Địa chỉ thanh toán',
                        recipientName: session.user.fullname,
                        address: address.trim(),
                        country,
                        postalCode: postalCode.trim(),
                        isDefault: savedAddresses.length === 0,
                    })
                    .then(() => queryClient.invalidateQueries({ queryKey: QUERY_KEYS.myAddresses }))
                    .catch(() => {
                        // non-blocking convenience save
                    });
            }

            const result = await shoppingApi.checkout(
                {
                    address: address.trim(),
                    country,
                    postalCode: postalCode.trim(),
                    provider: paymentChoice === 'COD' ? PaymentProviderCode.COD : undefined,
                    couponCode: appliedCouponCode || undefined,
                    customerNote: customerNote.trim() || undefined,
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

            if (paymentChoice === 'COD') {
                showToast('success', `Đặt hàng COD thành công (${result.order.orderCode})!`);
            }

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
        customerNote,
        setCustomerNote,
        onlinePaymentAvailable,
        paymentChoice,
        setPaymentChoice,
        couponInput,
        setCouponInput,
        appliedCouponCode,
        couponFeedback,
        validatingCoupon,
        applyCoupon,
        removeCoupon,
        setAddress: (val: string) => {
            setSelectedAddressId('');
            setAddress(val);
        },
        setCountry,
        setPostalCode,
        savedAddresses,
        selectedAddressId,
        applySavedAddress,
        saveToAddressBook,
        setSaveToAddressBook,
        isSubmitting,
        priceChangedNotice,
        todayFormatted,
        submitCheckout,
    };
}
