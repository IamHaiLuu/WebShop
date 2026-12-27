'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProductDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { handleProductImageError, resolveBackendThumbnailUrl } from '../../../lib/media-url';
import { catalogApi } from '../../../services/catalog.service';

const RECENT_SEARCH_STORAGE_KEY = 'julie_recent_searches_v1';
const MAX_RECENT_SEARCHES = 5;

function loadRecentSearches(): string[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(RECENT_SEARCH_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .slice(0, MAX_RECENT_SEARCHES);
    } catch {
        return [];
    }
}

export function saveRecentSearch(term: string): string[] {
    const clean = term.trim();
    if (!clean || typeof window === 'undefined') return loadRecentSearches();
    const existing = loadRecentSearches().filter(
        (item) => item.toLowerCase() !== clean.toLowerCase(),
    );
    const next = [clean, ...existing].slice(0, MAX_RECENT_SEARCHES);
    try {
        window.localStorage.setItem(RECENT_SEARCH_STORAGE_KEY, JSON.stringify(next));
    } catch {
        // ignore storage quota errors
    }
    return next;
}

export function HeaderSearchDropdown({
    keyword,
    onKeywordChange,
    onSubmit,
}: {
    keyword: string;
    onKeywordChange: (value: string) => void;
    onSubmit: (e: React.FormEvent) => void;
}) {
    const router = useRouter();
    const [isOpen, setIsOpen] = useState(false);
    const [openedByKeyboard, setOpenedByKeyboard] = useState(false);
    const [shouldFocusInput, setShouldFocusInput] = useState(false);
    const [suggestions, setSuggestions] = useState<ProductDto[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [recentSearches, setRecentSearches] = useState<string[]>([]);

    const panelId = useId();
    const inputId = useId();
    const listboxId = useId();
    const containerRef = useRef<HTMLLIElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!isOpen) return;
        setRecentSearches(loadRecentSearches());
    }, [isOpen]);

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

    useEffect(() => {
        const trimmed = keyword.trim();
        if (!isOpen || trimmed.length < 2) {
            setSuggestions([]);
            setIsSearching(false);
            setActiveIndex(-1);
            return;
        }

        const controller = new AbortController();
        setIsSearching(true);
        const timer = window.setTimeout(async () => {
            try {
                const res = await catalogApi.getProducts(
                    { keyword: trimmed, page: 1, limit: 5 },
                    { signal: controller.signal },
                );
                setSuggestions(res.items);
                setActiveIndex(-1);
            } catch {
                if (!controller.signal.aborted) {
                    setSuggestions([]);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setIsSearching(false);
                }
            }
        }, 220);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [keyword, isOpen]);

    const openAndFocusInput = () => {
        setIsOpen(true);
        setOpenedByKeyboard(true);
        setShouldFocusInput(true);
    };

    const closeDropdown = (restoreFocus = false) => {
        setIsOpen(false);
        setOpenedByKeyboard(false);
        setShouldFocusInput(false);
        setActiveIndex(-1);
        if (restoreFocus) {
            triggerRef.current?.focus();
        }
    };

    const handleFormSubmit = (e: React.FormEvent) => {
        if (activeIndex >= 0 && suggestions[activeIndex]) {
            e.preventDefault();
            const picked = suggestions[activeIndex];
            saveRecentSearch(keyword);
            closeDropdown(false);
            router.push(`/product/detail/${picked.id}`);
            return;
        }
        if (keyword.trim()) {
            setRecentSearches(saveRecentSearch(keyword));
        }
        onSubmit(e);
        closeDropdown(false);
    };

    const handleSelectRecent = (term: string) => {
        onKeywordChange(term);
        setRecentSearches(saveRecentSearch(term));
        closeDropdown(false);
        router.push(`/search?keyword=${encodeURIComponent(term)}`);
    };

    const clearRecentSearches = () => {
        try {
            window.localStorage.removeItem(RECENT_SEARCH_STORAGE_KEY);
        } catch {
            // ignore
        }
        setRecentSearches([]);
    };

    const trimmedKeyword = keyword.trim();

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

            <ul id={panelId} className="navs-dropdown" style={{ minWidth: '340px' }}>
                <li className="account">
                    <div className="search-form-wrap">
                        <div className="search-form">
                            <form role="search" onSubmit={handleFormSubmit}>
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
                                        role="combobox"
                                        aria-autocomplete="list"
                                        aria-expanded={suggestions.length > 0}
                                        aria-controls={listboxId}
                                        aria-activedescendant={
                                            activeIndex >= 0 && suggestions[activeIndex]
                                                ? `${listboxId}-opt-${suggestions[activeIndex].id}`
                                                : undefined
                                        }
                                        enterKeyHint="search"
                                        autoComplete="off"
                                        value={keyword}
                                        tabIndex={isOpen ? 0 : -1}
                                        onChange={(e) => onKeywordChange(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (suggestions.length === 0) return;
                                            if (e.key === 'ArrowDown') {
                                                e.preventDefault();
                                                setActiveIndex((idx) =>
                                                    idx + 1 < suggestions.length ? idx + 1 : 0,
                                                );
                                            } else if (e.key === 'ArrowUp') {
                                                e.preventDefault();
                                                setActiveIndex((idx) =>
                                                    idx - 1 >= 0 ? idx - 1 : suggestions.length - 1,
                                                );
                                            }
                                        }}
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

                            {trimmedKeyword.length >= 2 && (
                                <div className="live-search-panel">
                                    <div className="live-search-section-head">
                                        <span>Gợi ý sản phẩm</span>
                                        {isSearching && <span>Đang tìm...</span>}
                                    </div>
                                    {suggestions.length > 0 ? (
                                        <ul
                                            id={listboxId}
                                            role="listbox"
                                            className="live-search-list"
                                        >
                                            {suggestions.map((item, idx) => {
                                                const inStock = item.available && item.quantity > 0;
                                                return (
                                                    <li
                                                        key={item.id}
                                                        id={`${listboxId}-opt-${item.id}`}
                                                        role="option"
                                                        aria-selected={idx === activeIndex}
                                                    >
                                                        <Link
                                                            href={`/product/detail/${item.id}`}
                                                            className={`live-search-item ${idx === activeIndex ? 'is-active' : ''}`}
                                                            tabIndex={isOpen ? 0 : -1}
                                                            onClick={() => {
                                                                saveRecentSearch(keyword);
                                                                closeDropdown(false);
                                                            }}
                                                        >
                                                            <img
                                                                src={resolveBackendThumbnailUrl(
                                                                    item,
                                                                )}
                                                                alt=""
                                                                width={40}
                                                                height={40}
                                                                onError={handleProductImageError}
                                                            />
                                                            <div className="live-search-item-meta">
                                                                <span className="live-search-item-name">
                                                                    {item.name}
                                                                </span>
                                                                <div className="d-flex align-items-center justify-content-between gap-2">
                                                                    <span className="live-search-item-price">
                                                                        {formatUsdPrice(item.price)}
                                                                    </span>
                                                                    <span
                                                                        className="small text-muted"
                                                                        style={{ fontSize: '11px' }}
                                                                    >
                                                                        {inStock
                                                                            ? `Còn ${item.quantity}`
                                                                            : 'Hết hàng'}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </Link>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    ) : (
                                        !isSearching && (
                                            <div className="small text-muted py-1">
                                                Không tìm thấy sản phẩm khớp &ldquo;{trimmedKeyword}
                                                &rdquo;.
                                            </div>
                                        )
                                    )}
                                </div>
                            )}

                            {trimmedKeyword.length < 2 && recentSearches.length > 0 && (
                                <div className="live-search-panel">
                                    <div className="live-search-section-head">
                                        <span>Tìm kiếm gần đây</span>
                                        <button
                                            type="button"
                                            className="btn btn-link btn-sm p-0 text-muted text-decoration-none"
                                            style={{ fontSize: '11px' }}
                                            tabIndex={isOpen ? 0 : -1}
                                            onClick={clearRecentSearches}
                                        >
                                            Xóa
                                        </button>
                                    </div>
                                    <div className="live-search-recent-chips">
                                        {recentSearches.map((term) => (
                                            <button
                                                key={term}
                                                type="button"
                                                className="live-search-chip"
                                                tabIndex={isOpen ? 0 : -1}
                                                onClick={() => handleSelectRecent(term)}
                                            >
                                                {term}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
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
            <form
                role="search"
                onSubmit={(e) => {
                    if (keyword.trim()) {
                        saveRecentSearch(keyword);
                    }
                    onSubmit(e);
                }}
            >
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
