import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Loader2, ExternalLink } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import apiClient from '@/lib/api';

interface InAppNotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export const NotificationBell: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<InAppNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      setLoading(true);
      setErrorMsg(null);
      const data = await apiClient.get<{ notifications: InAppNotificationItem[]; unreadCount: number }>(
        '/api/notifications?limit=25'
      );
      setNotifications(data?.notifications || []);
      setUnreadCount(Number(data?.unreadCount || 0));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    loadNotifications();
  }, [user, loadNotifications]);

  if (!user) return null;

  const handleMarkAllRead = async () => {
    try {
      await apiClient.post('/api/notifications/read-all', {});
      setNotifications((prev) =>
        prev.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() }))
      );
      setUnreadCount(0);
    } catch {
      // ignore non-critical error
    }
  };

  const handleOpenItem = async (item: InAppNotificationItem) => {
    if (!item.readAt) {
      apiClient.post(`/api/notifications/${item.id}/read`, {}).catch(() => {});
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, readAt: new Date().toISOString() } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setOpen(false);
    if (item.link) {
      navigate(item.link);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications();
        }}
        aria-label="Notifications"
        className="relative w-9 h-9 rounded-sm border border-slate-200 bg-white hover:border-[#85CED1] flex items-center justify-center text-slate-700 transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#0E7C86] text-white text-[10px] font-extrabold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-[80]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-16 sm:top-11 sm:w-80 bg-white border border-slate-200 rounded-sm shadow-2xl z-[90] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0E7C86] hover:underline"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {loading && notifications.length === 0 ? (
              <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#0E7C86]" /> Loading...
              </div>
            ) : errorMsg ? (
              <div className="p-4 text-xs text-red-600 text-center space-y-2">
                <p>{errorMsg}</p>
                <button
                  type="button"
                  onClick={loadNotifications}
                  className="px-3 py-1 bg-slate-900 text-white rounded-sm font-bold"
                >
                  Retry
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No notifications yet. Activity on your Sparks, leads, and Huddles will appear here.
              </div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleOpenItem(n)}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex flex-col gap-1 ${
                    n.readAt ? 'bg-white' : 'bg-[#E6F7F8]/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-slate-950 line-clamp-1">{n.title}</span>
                    {!n.readAt && (
                      <span className="w-2 h-2 rounded-full bg-[#0E7C86] shrink-0 mt-1" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-2">{n.body}</p>
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span>{new Date(n.createdAt).toLocaleDateString()}</span>
                    {n.link && <ExternalLink className="w-3 h-3 text-[#0E7C86]" />}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
        </>
      )}
    </div>
  );
};
