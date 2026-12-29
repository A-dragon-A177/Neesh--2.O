import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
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

export const NotificationBell = () => {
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
      setErrorMsg(err?.message || 'We could not load your notifications.');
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
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} new` : 'Notifications'}
        aria-expanded={open}
        className="relative flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-foreground transition-colors hover:bg-secondary/70"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-xs font-extrabold text-brand-foreground">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[80]" onClick={() => setOpen(false)} aria-hidden="true" />
          <div
            role="dialog"
            aria-label="Notifications"
            onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
            className="fixed left-3 right-3 top-[calc(4rem+env(safe-area-inset-top))] z-[90] overflow-hidden rounded-2xl border border-border bg-card shadow-lg sm:absolute sm:left-auto sm:right-0 sm:top-12 sm:w-96"
          >
            <div className="flex min-h-14 items-center justify-between gap-2 border-b border-border bg-tint px-4">
              <h2 className="font-extrabold">Notifications</h2>
              {unreadCount > 0 && (
                <button type="button" onClick={handleMarkAllRead} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-link hover:underline">
                  <CheckCheck className="h-4 w-4" aria-hidden="true" /> Mark all as read
                </button>
              )}
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              {loading && notifications.length === 0 ? (
                <p role="status" className="flex items-center justify-center gap-2 p-6 text-[15px] text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-link" aria-hidden="true" /> Loading
                </p>
              ) : errorMsg ? (
                <div role="alert" className="space-y-3 p-6 text-center text-[15px]">
                  <p>{errorMsg}</p>
                  <Button variant="outline" onClick={loadNotifications}>
                    Try again
                  </Button>
                </div>
              ) : notifications.length === 0 ? (
                <p className="p-6 text-center text-[15px] leading-relaxed text-muted-foreground">Nothing yet. We tell you here when someone answers or writes to you.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {notifications.map((n) => (
                    <li key={n.id}>
                      <button type="button" onClick={() => handleOpenItem(n)} className={cn('flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-tint', !n.readAt && 'bg-brand-soft/60')}>
                        <span className="flex items-start justify-between gap-3">
                          <span className="font-bold">{n.title}</span>
                          {!n.readAt && (
                            <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-link">
                              <span className="sr-only">New</span>
                            </span>
                          )}
                        </span>
                        <span className="line-clamp-2 text-sm">{n.body}</span>
                        <span className="text-sm text-muted-foreground">{new Date(n.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
