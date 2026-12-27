'use client';

import React, { useEffect, useId, useRef, useState } from 'react';

export function HeaderSearchDropdown({
    keyword,
    onKeywordChange,
    onSubmit,
}: {
    keyword: string;
    onKeywordChange: (value: string) => void;
    onSubmit: (e: React.FormEvent) => void;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [openedByKeyboard, setOpenedByKeyboard] = useState(false);
    const [shouldFocusInput, setShouldFocusInput] = useState(false);
    const panelId = useId();
    const inputId = useId();
    const containerRef = useRef<HTMLLIElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!isOpen || !shouldFocusInput) return;
        const raf = requestAnimationFrame(() => {
            inputRef.current?.focus();
            setShouldFocusInput(false);
        });
        return () => cancelAnimationFrame(raf);
    }, [isOpen, shouldFocusInput]);

    useEffect(() => {
        if (!isOpen) return;
        const onDocPointerDown = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setIsOpen(false);
                setOpenedByKeyboard(false);
            }
        };
        document.addEventListener('mousedown', onDocPointerDown);
        return () => document.removeEventListener('mousedown', onDocPointerDown);
    }, [isOpen]);

    const openAndFocusInput = () => {
        setIsOpen(true);
        setOpenedByKeyboard(true);
        setShouldFocusInput(true);
    };

    const closeDropdown = (restoreFocus = false) => {
        setIsOpen(false);
        setOpenedByKeyboard(false);
        setShouldFocusInput(false);
        if (restoreFocus) {
            triggerRef.current?.focus();
        }
    };

    return (
        <li
            ref={containerRef}
            className={`navs-menu ${isOpen ? 'is-open' : ''}`}
            onPointerEnter={(e) => {
                if (e.pointerType !== 'touch') {
                    setIsOpen(true);
                }
            }}
            onPointerLeave={(e) => {
                if (e.pointerType !== 'touch' && !openedByKeyboard) {
                    setIsOpen(false);
                }
            }}
            onBlur={(e) => {
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) {
                    setIsOpen(false);
                    setOpenedByKeyboard(false);
                }
            }}
            onKeyDown={(e) => {
                if (e.key === 'Escape' && isOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    closeDropdown(true);
                }
            }}
        >
            <button
                ref={triggerRef}
                type="button"
                className="action-item action-btn-reset"
                aria-label="Tìm kiếm cửa hàng"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => {
                    if (isOpen && openedByKeyboard) {
                        closeDropdown(false);
                    } else {
                        openAndFocusInput();
                    }
                }}
                onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        openAndFocusInput();
                    }
                }}
            >
                <i className="zmdi zmdi-search icon" aria-hidden="true"></i>
            </button>

            <ul id={panelId} className="navs-dropdown">
                <li className="account">
                    <div className="search-form-wrap">
                        <div className="search-form">
                            <form
                                role="search"
                                onSubmit={(e) => {
                                    onSubmit(e);
                                    closeDropdown(false);
                                }}
                            >
                                <div className="form-group">
                                    <label htmlFor={inputId} className="visually-hidden">
                                        Tìm kiếm sản phẩm
                                    </label>
                                    <input
                                        ref={inputRef}
                                        id={inputId}
                                        className="form-control"
                                        type="search"
                                        name="keyword"
                                        enterKeyHint="search"
                                        value={keyword}
                                        tabIndex={isOpen ? 0 : -1}
                                        onChange={(e) => onKeywordChange(e.target.value)}
                                        placeholder="Search our store"
                                    />
                                    <button
                                        className="btn-search"
                                        type="submit"
                                        tabIndex={isOpen ? 0 : -1}
                                    >
                                        Search
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </li>
            </ul>
        </li>
    );
}

export function HeaderMobileSearchForm({
    keyword,
    onKeywordChange,
    onSubmit,
}: {
    keyword: string;
    onKeywordChange: (value: string) => void;
    onSubmit: (e: React.FormEvent) => void;
}) {
    const mobileSearchId = useId();

    return (
        <div className="px-3 pb-3">
            <form role="search" onSubmit={onSubmit}>
                <div className="input-group">
                    <label htmlFor={mobileSearchId} className="visually-hidden">
                        Tìm kiếm sản phẩm
                    </label>
                    <input
                        id={mobileSearchId}
                        type="search"
                        className="form-control"
                        placeholder="Search our store"
                        enterKeyHint="search"
                        value={keyword}
                        onChange={(e) => onKeywordChange(e.target.value)}
                    />
                    <button className="btn btn-dark" type="submit" aria-label="Search">
                        <i className="zmdi zmdi-search" aria-hidden="true"></i>
                    </button>
                </div>
            </form>
        </div>
    );
}
