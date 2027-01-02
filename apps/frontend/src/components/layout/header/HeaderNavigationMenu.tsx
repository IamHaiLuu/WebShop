'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { CategoryDto } from '@webshop/contracts';
import { withBasePath } from '../../../lib/base-path';
import { HeaderMobileSearchForm } from './HeaderSearch';

function focusMenuItemAtIndex(container: HTMLElement | null, targetIndex: number) {
    if (!container) return;
    const links = Array.from(
        container.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
    );
    if (links.length === 0) return;
    const normalized = ((targetIndex % links.length) + links.length) % links.length;
    links[normalized]?.focus();
}

function scheduleFocusAfterPaint(callback: () => void): () => void {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(callback);
    });
    return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
    };
}

export function HeaderMainMenu({
    pathname,
    activeCategoryId,
    categories,
}: {
    pathname: string | null;
    activeCategoryId?: string | null;
    categories: CategoryDto[];
}) {
    const [catOpen, setCatOpen] = useState(false);
    const [pinnedByKeyboard, setPinnedByKeyboard] = useState(false);
    const [pendingFocusIdx, setPendingFocusIdx] = useState<number | null>(null);
    const submenuId = useId();
    const itemRef = useRef<HTMLLIElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const submenuRef = useRef<HTMLUListElement>(null);

    const isHomeActive = (pathname === '/' || pathname === '/index') && !activeCategoryId;
    const isAboutActive = pathname === '/about';
    const isContactActive = pathname === '/contact';

    useEffect(() => {
        if (!catOpen || pendingFocusIdx === null) return;
        const idx = pendingFocusIdx;
        return scheduleFocusAfterPaint(() => {
            focusMenuItemAtIndex(submenuRef.current, idx);
            setPendingFocusIdx(null);
        });
    }, [catOpen, pendingFocusIdx]);

    useEffect(() => {
        if (!catOpen) return;
        const onDocPointerDown = (e: MouseEvent) => {
            if (itemRef.current && !itemRef.current.contains(e.target as Node)) {
                setCatOpen(false);
                setPinnedByKeyboard(false);
            }
        };
        document.addEventListener('mousedown', onDocPointerDown);
        return () => document.removeEventListener('mousedown', onDocPointerDown);
    }, [catOpen]);

    const openSubmenuKeyboard = (targetIdx = 0) => {
        setCatOpen(true);
        setPinnedByKeyboard(true);
        setPendingFocusIdx(targetIdx);
    };

    const closeSubmenu = (restoreFocus = false) => {
        setCatOpen(false);
        setPinnedByKeyboard(false);
        setPendingFocusIdx(null);
        if (restoreFocus) {
            triggerRef.current?.focus();
        }
    };

    return (
        <nav className="header-navigation-area" aria-label="Primary">
            <ul className="main-menu nav position-relative">
                <li className={isHomeActive ? 'active' : ''}>
                    <Link href="/" aria-current={isHomeActive ? 'page' : undefined}>
                        Home
                    </Link>
                </li>

                <li
                    ref={itemRef}
                    className={`has-submenu ${catOpen ? 'is-open' : ''} ${activeCategoryId ? 'active' : ''}`}
                    onPointerEnter={(e) => {
                        if (e.pointerType !== 'touch') {
                            setCatOpen(true);
                        }
                    }}
                    onPointerLeave={(e) => {
                        if (e.pointerType !== 'touch' && !pinnedByKeyboard) {
                            setCatOpen(false);
                        }
                    }}
                    onBlur={(e) => {
                        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) {
                            setCatOpen(false);
                            setPinnedByKeyboard(false);
                        }
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Escape' && catOpen) {
                            e.preventDefault();
                            e.stopPropagation();
                            closeSubmenu(true);
                        }
                    }}
                >
                    <button
                        ref={triggerRef}
                        type="button"
                        className="nav-submenu-trigger"
                        aria-expanded={catOpen}
                        aria-controls={submenuId}
                        onClick={() => {
                            if (catOpen && pinnedByKeyboard) {
                                closeSubmenu(false);
                            } else {
                                openSubmenuKeyboard(0);
                            }
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                openSubmenuKeyboard(0);
                            } else if (e.key === 'ArrowUp' && categories.length > 0) {
                                e.preventDefault();
                                openSubmenuKeyboard(categories.length - 1);
                            }
                        }}
                    >
                        Category
                    </button>
                    <ul
                        ref={submenuRef}
                        id={submenuId}
                        className="submenu-nav"
                        onKeyDown={(e) => {
                            const items = Array.from(
                                submenuRef.current?.querySelectorAll<HTMLElement>('a[href]') ?? [],
                            );
                            const currentIndex = items.indexOf(
                                document.activeElement as HTMLElement,
                            );
                            if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                focusMenuItemAtIndex(submenuRef.current, currentIndex + 1);
                            } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                focusMenuItemAtIndex(submenuRef.current, currentIndex - 1);
                            } else if (e.key === 'Home') {
                                e.preventDefault();
                                focusMenuItemAtIndex(submenuRef.current, 0);
                            } else if (e.key === 'End') {
                                e.preventDefault();
                                focusMenuItemAtIndex(submenuRef.current, items.length - 1);
                            }
                        }}
                    >
                        {categories.map((c) => {
                            const isCurrentCat = activeCategoryId === c.id;
                            return (
                                <li key={c.id} className={isCurrentCat ? 'active' : ''}>
                                    <Link
                                        href={`/index?cid=${encodeURIComponent(c.id)}`}
                                        tabIndex={catOpen ? 0 : -1}
                                        aria-current={isCurrentCat ? 'page' : undefined}
                                        onClick={() => closeSubmenu(false)}
                                    >
                                        {c.name}
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                </li>

                <li className={isAboutActive ? 'active' : ''}>
                    <Link href="/about" aria-current={isAboutActive ? 'page' : undefined}>
                        About
                    </Link>
                </li>

                <li className={isContactActive ? 'active' : ''}>
                    <Link href="/contact" aria-current={isContactActive ? 'page' : undefined}>
                        Contact
                    </Link>
                </li>
            </ul>
        </nav>
    );
}

export function HeaderAccountMenu({
    isAuthenticated,
    isAdminOrStaff,
    onLogout,
}: {
    isAuthenticated: boolean;
    isAdminOrStaff: boolean;
    onLogout: (e: React.MouseEvent) => void;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [pinnedByKeyboard, setPinnedByKeyboard] = useState(false);
    const [shouldFocusFirst, setShouldFocusFirst] = useState(false);
    const dropdownId = useId();
    const containerRef = useRef<HTMLLIElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const listRef = useRef<HTMLUListElement>(null);

    useEffect(() => {
        if (!isOpen || !shouldFocusFirst) return;
        return scheduleFocusAfterPaint(() => {
            focusMenuItemAtIndex(listRef.current, 0);
            setShouldFocusFirst(false);
        });
    }, [isOpen, shouldFocusFirst]);

    useEffect(() => {
        if (!isOpen) return;
        const onDocPointerDown = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setIsOpen(false);
                setPinnedByKeyboard(false);
            }
        };
        document.addEventListener('mousedown', onDocPointerDown);
        return () => document.removeEventListener('mousedown', onDocPointerDown);
    }, [isOpen]);

    const openAndFocusFirst = () => {
        setIsOpen(true);
        setPinnedByKeyboard(true);
        setShouldFocusFirst(true);
    };

    const closeMenu = (restoreFocus = false) => {
        setIsOpen(false);
        setPinnedByKeyboard(false);
        setShouldFocusFirst(false);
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
                if (e.pointerType !== 'touch' && !pinnedByKeyboard) {
                    setIsOpen(false);
                }
            }}
            onBlur={(e) => {
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) {
                    setIsOpen(false);
                    setPinnedByKeyboard(false);
                }
            }}
            onKeyDown={(e) => {
                if (e.key === 'Escape' && isOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    closeMenu(true);
                }
            }}
        >
            <button
                ref={triggerRef}
                type="button"
                className="action-item action-btn-reset"
                aria-label="Account menu"
                aria-expanded={isOpen}
                aria-controls={dropdownId}
                onClick={() => {
                    if (isOpen && pinnedByKeyboard) {
                        closeMenu(false);
                    } else {
                        openAndFocusFirst();
                    }
                }}
                onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        openAndFocusFirst();
                    }
                }}
            >
                <i className="zmdi zmdi-lock-outline icon" aria-hidden="true"></i>
            </button>

            <ul
                id={dropdownId}
                className="navs-dropdown"
                onKeyDown={(e) => {
                    const items = Array.from(
                        listRef.current?.querySelectorAll<HTMLElement>('a[href]') ?? [],
                    );
                    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        focusMenuItemAtIndex(listRef.current, currentIndex + 1);
                    } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        focusMenuItemAtIndex(listRef.current, currentIndex - 1);
                    }
                }}
            >
                <li className="account">
                    <ul ref={listRef}>
                        {!isAuthenticated ? (
                            <>
                                <li>
                                    <Link
                                        href="/auth/login/form"
                                        tabIndex={isOpen ? 0 : -1}
                                        onClick={() => closeMenu(false)}
                                    >
                                        Login
                                    </Link>
                                </li>
                                <li>
                                    <Link
                                        href="/auth/register"
                                        tabIndex={isOpen ? 0 : -1}
                                        onClick={() => closeMenu(false)}
                                    >
                                        Register
                                    </Link>
                                </li>
                                <li>
                                    <Link
                                        href="/auth/forgot-password"
                                        tabIndex={isOpen ? 0 : -1}
                                        onClick={() => closeMenu(false)}
                                    >
                                        Forgot Password?
                                    </Link>
                                </li>
                                <li>
                                    <Link
                                        href="/order/track"
                                        tabIndex={isOpen ? 0 : -1}
                                        onClick={() => closeMenu(false)}
                                    >
                                        Track Order
                                    </Link>
                                </li>
                            </>
                        ) : (
                            <>
                                {isAdminOrStaff && (
                                    <li>
                                        <a
                                            href={withBasePath('/admin')}
                                            tabIndex={isOpen ? 0 : -1}
                                            onClick={() => closeMenu(false)}
                                        >
                                            Adminstrator
                                        </a>
                                    </li>
                                )}
                                <li>
                                    <Link
                                        href="/account"
                                        tabIndex={isOpen ? 0 : -1}
                                        onClick={() => closeMenu(false)}
                                    >
                                        My Account
                                    </Link>
                                </li>
                                <li>
                                    <Link
                                        href="/favorites"
                                        tabIndex={isOpen ? 0 : -1}
                                        onClick={() => closeMenu(false)}
                                    >
                                        Favorites
                                    </Link>
                                </li>
                                <li>
                                    <Link
                                        href="/order/list"
                                        tabIndex={isOpen ? 0 : -1}
                                        onClick={() => closeMenu(false)}
                                    >
                                        Your Order
                                    </Link>
                                </li>
                                <li>
                                    <Link
                                        href="/auth/change-password"
                                        tabIndex={isOpen ? 0 : -1}
                                        onClick={() => closeMenu(false)}
                                    >
                                        Change Password
                                    </Link>
                                </li>
                                <li>
                                    <a
                                        href="/auth/logout"
                                        tabIndex={isOpen ? 0 : -1}
                                        onClick={(e) => {
                                            closeMenu(false);
                                            onLogout(e);
                                        }}
                                    >
                                        Logout
                                    </a>
                                </li>
                            </>
                        )}
                    </ul>
                </li>
            </ul>
        </li>
    );
}

export function HeaderMobileDrawer({
    isOpen,
    onClose,
    categories,
    cartCount,
    isAuthenticated,
    isAdminOrStaff,
    searchKeyword,
    onSearchKeywordChange,
    onSearchSubmit,
    onLogout,
    returnFocusRef,
}: {
    isOpen: boolean;
    onClose: () => void;
    categories: CategoryDto[];
    cartCount: number;
    isAuthenticated: boolean;
    isAdminOrStaff: boolean;
    searchKeyword: string;
    onSearchKeywordChange: (value: string) => void;
    onSearchSubmit: (e: React.FormEvent) => void;
    onLogout: (e: React.MouseEvent) => void;
    returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}) {
    const [mobileCatOpen, setMobileCatOpen] = useState(false);
    const closeBtnRef = useRef<HTMLButtonElement>(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const mobileCatListId = useId();

    useEffect(() => {
        if (!isOpen) return;
        let timerId: ReturnType<typeof setTimeout> | null = null;
        const rafId = requestAnimationFrame(() => {
            timerId = setTimeout(() => {
                closeBtnRef.current?.focus();
            }, 50);
        });
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                onCloseRef.current();
                returnFocusRef?.current?.focus();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => {
            cancelAnimationFrame(rafId);
            if (timerId !== null) clearTimeout(timerId);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [isOpen, returnFocusRef]);

    const handleCloseWithFocus = () => {
        onClose();
        returnFocusRef?.current?.focus();
    };

    return (
        <aside
            className={`off-canvas-wrapper ${isOpen ? 'active' : ''}`}
            aria-label="Mobile navigation"
            aria-hidden={!isOpen}
            inert={!isOpen}
        >
            <div className="off-canvas-inner">
                <div className="off-canvas-overlay" onClick={handleCloseWithFocus}></div>
                <div className="off-canvas-content">
                    <div className="off-canvas-header">
                        <div className="close-action">
                            <button
                                ref={closeBtnRef}
                                className="btn-menu-close"
                                type="button"
                                onClick={handleCloseWithFocus}
                            >
                                menu <i className="fa fa-chevron-left" aria-hidden="true"></i>
                            </button>
                        </div>
                    </div>

                    <div className="off-canvas-item">
                        <HeaderMobileSearchForm
                            keyword={searchKeyword}
                            onKeywordChange={onSearchKeywordChange}
                            onSubmit={onSearchSubmit}
                        />
                        <nav className="res-mobile-menu menu-active-one" aria-label="Mobile menu">
                            <div className="slicknav_menu">
                                <ul className="slicknav_nav">
                                    <li>
                                        <Link href="/" onClick={onClose}>
                                            Home
                                        </Link>
                                    </li>
                                    <li
                                        className={`slicknav_parent ${
                                            mobileCatOpen ? 'slicknav_open' : 'slicknav_collapsed'
                                        }`}
                                    >
                                        <button
                                            type="button"
                                            className="slicknav_item slicknav_btn_item"
                                            aria-expanded={mobileCatOpen}
                                            aria-controls={mobileCatListId}
                                            onClick={() => setMobileCatOpen((prev) => !prev)}
                                        >
                                            Category
                                            <span className="slicknav_arrow" aria-hidden="true">
                                                <i
                                                    className={`fa ${
                                                        mobileCatOpen ? 'fa-minus' : 'fa-plus'
                                                    }`}
                                                ></i>
                                            </span>
                                        </button>
                                        {mobileCatOpen && (
                                            <ul id={mobileCatListId}>
                                                {categories.map((c) => (
                                                    <li key={c.id}>
                                                        <Link
                                                            href={`/index?cid=${encodeURIComponent(c.id)}`}
                                                            onClick={onClose}
                                                        >
                                                            {c.name}
                                                        </Link>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </li>
                                    <li>
                                        <Link href="/about" onClick={onClose}>
                                            About
                                        </Link>
                                    </li>
                                    <li>
                                        <Link href="/contact" onClick={onClose}>
                                            Contact
                                        </Link>
                                    </li>
                                    <li>
                                        <Link href="/cart/view" onClick={onClose}>
                                            Shopping Cart ({cartCount})
                                        </Link>
                                    </li>
                                    <li>
                                        <Link href="/favorites" onClick={onClose}>
                                            Favorites
                                        </Link>
                                    </li>
                                    <li>
                                        <Link href="/order/track" onClick={onClose}>
                                            Track Order
                                        </Link>
                                    </li>
                                    {!isAuthenticated ? (
                                        <>
                                            <li>
                                                <Link href="/auth/login/form" onClick={onClose}>
                                                    Login
                                                </Link>
                                            </li>
                                            <li>
                                                <Link href="/auth/register" onClick={onClose}>
                                                    Register
                                                </Link>
                                            </li>
                                        </>
                                    ) : (
                                        <>
                                            {isAdminOrStaff && (
                                                <li>
                                                    <a href={withBasePath('/admin')}>
                                                        Adminstrator
                                                    </a>
                                                </li>
                                            )}
                                            <li>
                                                <Link href="/account" onClick={onClose}>
                                                    My Account
                                                </Link>
                                            </li>
                                            <li>
                                                <Link href="/order/list" onClick={onClose}>
                                                    Your Order
                                                </Link>
                                            </li>
                                            <li>
                                                <Link
                                                    href="/auth/change-password"
                                                    onClick={onClose}
                                                >
                                                    Change Password
                                                </Link>
                                            </li>
                                            <li>
                                                <a href="/auth/logout" onClick={onLogout}>
                                                    Logout
                                                </a>
                                            </li>
                                        </>
                                    )}
                                </ul>
                            </div>
                        </nav>
                    </div>
                </div>
            </div>
        </aside>
    );
}
