import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/api';
import type { AppNotification } from '../types';

export const NotificationBell: React.FC = () => {
  const { currentUser, token, mode } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  const load = () => {
    if (!currentUser) return;
    fetchNotifications(mode, token, currentUser)
      .then((res) => {
        setItems(res.notifications);
        setUnread(res.unreadCount);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 8000);
    const onRefresh = () => load();
    window.addEventListener('nexora:notifications-updated', onRefresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('nexora:notifications-updated', onRefresh);
    };
  }, [currentUser?.id, currentUser?.workspaceId, token, mode]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!currentUser) return null;

  const handleOpenItem = async (n: AppNotification) => {
    if (!n.isRead) {
      await markNotificationRead(n.id, mode, token, currentUser).catch(() => {});
      load();
    }
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  const handleMarkAll = async () => {
    await markAllNotificationsRead(mode, token, currentUser).catch(() => {});
    load();
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          load();
        }}
        aria-label="Notifications"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-nexora-navy transition"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white shadow-elevated overflow-hidden z-40">
          <div className="flex items-center justify-between bg-nexora-navy px-4 py-3 text-white">
            <div>
              <p className="text-xs font-bold">Notifications</p>
              <p className="text-[11px] text-slate-300">{unread} unread</p>
            </div>
            {unread > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[11px] font-semibold text-blue-200 hover:bg-white/20"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {items.slice(0, 8).map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => handleOpenItem(n)}
                className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 transition ${
                  n.isRead ? 'bg-white' : 'bg-blue-50/40'
                }`}
              >
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    n.isRead ? 'bg-slate-300' : 'bg-nexora-blue'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 truncate">{n.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">{n.message}</p>
                  <p className="mt-1 text-[10px] font-mono text-slate-400">
                    {new Date(n.createdAt).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
              </button>
            ))}
            {items.length === 0 && (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                No notifications yet. Activity alerts will appear here.
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/notifications');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-nexora-blue hover:underline"
            >
              <Mail className="h-3.5 w-3.5" />
              Open Gmail &amp; Notifications Center →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
