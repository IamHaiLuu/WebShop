'use client';

import React from 'react';
import { useToastStore } from '../../stores/toast.store';

export function SweetToastOverlay() {
    const activeToast = useToastStore((s) => s.activeToast);
    const dismissToast = useToastStore((s) => s.dismissToast);

    return (
        <div role="region" aria-label="Notifications">
            <div
                aria-live="polite"
                style={{
                    position: 'absolute',
                    width: 1,
                    height: 1,
                    overflow: 'hidden',
                    clip: 'rect(0,0,0,0)',
                }}
            >
                {activeToast ? activeToast.title : ''}
            </div>
            {activeToast && (
                <div
                    onClick={dismissToast}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        backgroundColor: 'rgba(0, 0, 0, 0.35)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: 100000,
                        padding: '16px',
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            backgroundColor: '#fff',
                            borderRadius: '8px',
                            padding: '28px 32px',
                            maxWidth: '420px',
                            width: '100%',
                            textAlign: 'center',
                            boxShadow: '0 10px 35px rgba(0, 0, 0, 0.2)',
                        }}
                    >
                        <div style={{ marginBottom: '14px', fontSize: '48px', lineHeight: 1 }}>
                            {activeToast.icon === 'success' && (
                                <span style={{ color: '#5dd099' }}>✓</span>
                            )}
                            {activeToast.icon === 'error' && (
                                <span style={{ color: '#f96e5b' }}>✕</span>
                            )}
                            {activeToast.icon === 'warning' && (
                                <span style={{ color: '#f8c955' }}>!</span>
                            )}
                            {activeToast.icon === 'info' && (
                                <span style={{ color: '#33cdff' }}>i</span>
                            )}
                        </div>
                        <h4
                            style={{
                                fontSize: '20px',
                                fontWeight: 500,
                                color: '#343434',
                                margin: '0 0 8px',
                            }}
                        >
                            {activeToast.title}
                        </h4>
                        {activeToast.description && (
                            <p style={{ fontSize: '14px', color: '#666', margin: '0 0 12px' }}>
                                {activeToast.description}
                            </p>
                        )}
                        <button
                            type="button"
                            onClick={dismissToast}
                            aria-label="Đóng thông báo"
                            style={{
                                marginTop: '8px',
                                backgroundColor: '#f3f4f6',
                                border: 'none',
                                borderRadius: '4px',
                                padding: '6px 18px',
                                fontSize: '13px',
                                color: '#444',
                                cursor: 'pointer',
                            }}
                        >
                            Đóng
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
