import { create } from 'zustand';

export type ToastIcon = 'success' | 'error' | 'warning' | 'info';

export interface ToastPopupState {
    id: number;
    icon: ToastIcon;
    title: string;
    description?: string;
}

interface ToastStore {
    activeToast: ToastPopupState | null;
    showToast: (icon: ToastIcon, title: string, description?: string, durationMs?: number) => void;
    dismissToast: () => void;
}

let timerHandle: ReturnType<typeof setTimeout> | null = null;

export const useToastStore = create<ToastStore>((set) => ({
    activeToast: null,
    showToast: (icon, title, description, durationMs = 2000) => {
        if (timerHandle) {
            clearTimeout(timerHandle);
        }
        const id = Date.now();
        set({ activeToast: { id, icon, title, description } });
        timerHandle = setTimeout(() => {
            set((curr) => (curr.activeToast?.id === id ? { activeToast: null } : curr));
        }, durationMs);
    },
    dismissToast: () => {
        if (timerHandle) {
            clearTimeout(timerHandle);
        }
        set({ activeToast: null });
    },
}));
