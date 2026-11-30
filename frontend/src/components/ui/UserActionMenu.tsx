import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  History,
  KeyRound,
  Laptop,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import { User } from '../../types';
import { getInitials } from '../../utils/contentParsers';

export type UserMenuActionId =
  | 'edit_profile'
  | 'institutional_info'
  | 'reset_password'
  | 'active_sessions'
  | 'activity_history'
  | 'toggle_status'
  | 'delete_account';

interface UserActionMenuProps {
  open: boolean;
  user: User | null;
  isSelf: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  onAction: (action: UserMenuActionId, user: User) => void;
}

interface MenuItemDef {
  id: UserMenuActionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  disabled?: boolean;
  destructive?: boolean;
  hint?: string;
}

export function UserActionMenu({
  open,
  user,
  isSelf,
  anchorEl,
  onClose,
  onAction,
}: UserActionMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 640
  );
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: -9999,
    left: -9999,
  });

  // Track responsive mobile bottom-sheet breakpoint (< 640px)
  useEffect(() => {
    const checkViewport = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  // Automatic viewport-aware desktop positioning
  useLayoutEffect(() => {
    if (!open || !anchorEl || isMobile) return;

    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const menuWidth = 256;
      const estimatedHeight = menuRef.current?.offsetHeight || 396;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 8;

      const spaceBelow = vh - rect.bottom - margin;
      const spaceAbove = rect.top - margin;

      let top = rect.bottom + 4;
      if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
        top = Math.max(margin, rect.top - estimatedHeight - 4);
      } else if (top + estimatedHeight > vh - margin) {
        top = Math.max(margin, vh - estimatedHeight - margin);
      }

      let left = rect.right - menuWidth;
      if (left < margin) left = margin;
      if (left + menuWidth > vw - margin) left = vw - menuWidth - margin;

      setCoords({ top, left });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, anchorEl, isMobile, user?.username]);

  // Focus first enabled item on open, handle outside-click & Escape focus return
  useEffect(() => {
    if (!open) return;

    const raf = requestAnimationFrame(() => {
      const first = menuRef.current?.querySelector<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)'
      );
      first?.focus();
    });

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        anchorEl?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, anchorEl, onClose]);

  if (!open || !user) return null;

  const isActive = user.active !== false;

  const groups: Array<{ heading: string; items: MenuItemDef[] }> = [
    {
      heading: 'Profile',
      items: [
        { id: 'edit_profile', label: 'Edit Profile', icon: UserCog },
        { id: 'institutional_info', label: 'Institutional Info', icon: Building2 },
      ],
    },
    {
      heading: 'Security',
      items: [
        { id: 'reset_password', label: 'Reset Password', icon: KeyRound },
        { id: 'active_sessions', label: 'Active Sessions', icon: Laptop },
        { id: 'activity_history', label: 'Activity History', icon: History },
      ],
    },
    {
      heading: 'Account Control',
      items: [
        {
          id: 'toggle_status',
          label: isActive ? 'Deactivate Account' : 'Activate Account',
          icon: isActive ? ShieldOff : ShieldCheck,
          disabled: isSelf,
          destructive: isActive && !isSelf,
          hint: isSelf ? 'Protected' : undefined,
        },
        {
          id: 'delete_account',
          label: 'Delete Account',
          icon: Trash2,
          disabled: isSelf,
          destructive: true,
          hint: isSelf ? 'Protected' : undefined,
        },
      ],
    },
  ];

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []
    );
    if (!items.length) return;
    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(currentIdx + 1) % items.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(currentIdx - 1 + items.length) % items.length].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1].focus();
    }
  };

  const triggerAction = (item: MenuItemDef) => {
    if (item.disabled) return;
    onClose();
    onAction(item.id, user);
  };

  const menuContent = (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${user.username}`}
      onKeyDown={handleMenuKeyDown}
      style={isMobile ? undefined : { top: coords.top, left: coords.left }}
      className={
        isMobile
          ? 'fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-line bg-surface p-3 pb-6 shadow-2xl'
          : 'fixed z-50 w-64 rounded-lg border border-line bg-surface p-1.5 shadow-lg'
      }
    >
      {isMobile && (
        <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-line" aria-hidden="true" />
      )}

      {/* Compact User Identity Header */}
      <div className="mb-1 flex items-center gap-3 border-b border-line px-2.5 py-2">
        <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-line bg-bg">
          {user.profile_photo_url ? (
            <img
              src={user.profile_photo_url}
              alt={user.full_name || user.username}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="grid h-full w-full place-items-center bg-accent/12 font-mono text-[11px] font-bold text-accent-text">
              {getInitials(user.full_name || user.username)}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-ink">
            {user.full_name || user.username}
          </div>
          <div className="flex items-center gap-1.5 truncate text-xs text-muted">
            <span className="truncate font-mono">@{user.username}</span>
            <span aria-hidden="true">·</span>
            <span className="uppercase">{user.role}</span>
          </div>
        </div>
        {isMobile && (
          <button
            type="button"
            onClick={() => {
              onClose();
              anchorEl?.focus();
            }}
            aria-label="Close actions menu"
            className="rounded-lg p-2 text-muted hover:bg-bg hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Grouped Action Items */}
      <div className="flex flex-col">
        {groups.map((group, gIdx) => (
          <div
            key={group.heading}
            className={gIdx > 0 ? 'mt-1 border-t border-line pt-1' : ''}
            role="group"
            aria-label={group.heading}
          >
            <div className="px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
              {group.heading}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => triggerAction(item)}
                  className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 text-left text-[13px] font-medium transition-colors ${
                    isMobile ? 'min-h-11' : 'min-h-9'
                  } ${
                    item.disabled
                      ? 'cursor-not-allowed opacity-45 text-muted'
                      : item.destructive
                      ? 'text-red-600 dark:text-red-400 hover:bg-red-500/8 focus-visible:bg-red-500/8'
                      : 'text-ink hover:bg-bg focus-visible:bg-bg'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.hint && (
                    <span className="shrink-0 font-mono text-[10px] text-muted">{item.hint}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );

  return createPortal(
    isMobile ? (
      <div
        className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px]"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
            anchorEl?.focus();
          }
        }}
      >
        {menuContent}
      </div>
    ) : (
      menuContent
    ),
    document.body
  );
}
