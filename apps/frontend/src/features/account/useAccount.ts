'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    CreateUserAddressPayload,
    UpdateMyProfilePayload,
    UpdateUserAddressPayload,
} from '@webshop/contracts';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { ApiClientError } from '../../lib/api-client';
import { accountApi } from '../../services/account.service';
import { catalogApi } from '../../services/catalog.service';
import { useToastStore } from '../../stores/toast.store';

export function useMyAddresses(enabled = true) {
    return useQuery({
        queryKey: QUERY_KEYS.myAddresses,
        queryFn: () => accountApi.listMyAddresses(),
        enabled,
        staleTime: 30_000,
    });
}

export function useMyContacts(enabled = true) {
    return useQuery({
        queryKey: QUERY_KEYS.myContacts,
        queryFn: () => accountApi.listMyContacts(),
        enabled,
        staleTime: 30_000,
    });
}

export function useAccountActions() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const updateProfileMutation = useMutation({
        mutationFn: async (params: {
            payload: UpdateMyProfilePayload;
            avatarFile?: File | null;
        }) => {
            let avatarMediaId = params.payload.avatarMediaId;
            if (params.avatarFile) {
                const uploaded = await catalogApi.uploadMedia(params.avatarFile, 'AVATAR');
                avatarMediaId = uploaded.id;
            }
            return accountApi.updateMyProfile({
                ...params.payload,
                ...(avatarMediaId !== undefined ? { avatarMediaId } : {}),
            });
        },
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: QUERY_KEYS.session }),
                queryClient.invalidateQueries({ queryKey: QUERY_KEYS.myContacts }),
            ]);
            showToast('success', 'Đã cập nhật hồ sơ cá nhân thành công!');
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể cập nhật hồ sơ cá nhân.',
            );
        },
    });

    const createAddressMutation = useMutation({
        mutationFn: (payload: CreateUserAddressPayload) => accountApi.createMyAddress(payload),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.myAddresses });
            showToast('success', 'Đã thêm địa chỉ giao hàng mới!');
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể thêm địa chỉ giao hàng.',
            );
        },
    });

    const updateAddressMutation = useMutation({
        mutationFn: ({
            addressId,
            payload,
        }: {
            addressId: string;
            payload: UpdateUserAddressPayload;
        }) => accountApi.updateMyAddress(addressId, payload),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.myAddresses });
            showToast('success', 'Đã cập nhật địa chỉ giao hàng!');
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể cập nhật địa chỉ.',
            );
        },
    });

    const deleteAddressMutation = useMutation({
        mutationFn: (addressId: string) => accountApi.deleteMyAddress(addressId),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.myAddresses });
            showToast('success', 'Đã xóa địa chỉ khỏi sổ địa chỉ!');
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể xóa địa chỉ.',
            );
        },
    });

    return {
        updateProfileMutation,
        createAddressMutation,
        updateAddressMutation,
        deleteAddressMutation,
    };
}
