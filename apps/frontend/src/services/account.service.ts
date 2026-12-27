import {
    AdminContactMessageDto,
    CreateUserAddressPayload,
    UpdateMyProfilePayload,
    UpdateUserAddressPayload,
    UserAddressDto,
    UserDto,
} from '@webshop/contracts';
import { apiFetch } from '../lib/api-client';

export const accountApi = {
    getMyProfile: () => apiFetch<UserDto>('/users/me/profile', { cache: 'no-store' }),

    updateMyProfile: (payload: UpdateMyProfilePayload) =>
        apiFetch<UserDto>('/users/me/profile', {
            method: 'PATCH',
            body: payload,
        }),

    listMyAddresses: () => apiFetch<UserAddressDto[]>('/users/me/addresses', { cache: 'no-store' }),

    createMyAddress: (payload: CreateUserAddressPayload) =>
        apiFetch<UserAddressDto>('/users/me/addresses', {
            method: 'POST',
            body: payload,
        }),

    updateMyAddress: (addressId: string, payload: UpdateUserAddressPayload) =>
        apiFetch<UserAddressDto>(`/users/me/addresses/${encodeURIComponent(addressId)}`, {
            method: 'PATCH',
            body: payload,
        }),

    deleteMyAddress: (addressId: string) =>
        apiFetch<{ deleted: boolean }>(`/users/me/addresses/${encodeURIComponent(addressId)}`, {
            method: 'DELETE',
        }),

    listMyContacts: () =>
        apiFetch<AdminContactMessageDto[]>('/notifications/my-contacts', { cache: 'no-store' }),
};
