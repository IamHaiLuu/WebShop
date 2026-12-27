'use client';

import React, { useState } from 'react';

export type PasswordInputFieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>;

export const PasswordInputField = React.forwardRef<HTMLInputElement, PasswordInputFieldProps>(
    function PasswordInputField({ className = 'form-control', style, ...rest }, ref) {
        const [visible, setVisible] = useState(false);

        return (
            <div className="position-relative">
                <input
                    ref={ref}
                    {...rest}
                    type={visible ? 'text' : 'password'}
                    className={className}
                    style={{ ...style, paddingRight: '42px' }}
                />
                <button
                    type="button"
                    className="btn btn-link position-absolute top-50 end-0 translate-middle-y text-secondary text-decoration-none px-2 py-1"
                    style={{ zIndex: 2 }}
                    aria-pressed={visible}
                    aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setVisible((v) => !v)}
                >
                    <i className={visible ? 'fa fa-eye-slash' : 'fa fa-eye'} aria-hidden="true"></i>
                </button>
            </div>
        );
    },
);
