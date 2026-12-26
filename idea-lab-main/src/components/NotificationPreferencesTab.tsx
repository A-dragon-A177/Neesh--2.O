import React, { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Loader2, Shield, Mail } from 'lucide-react';
import apiClient from '@/lib/api';
import { toast } from 'sonner';

interface PrefState {
  commentsReplies: boolean;
  reviewsRatings: boolean;
  leadsAccess: boolean;
  accessMessages: boolean;
  huddlesUpdates: boolean;
  gradeChanges: boolean;
  marketingDigest: boolean;
  accountPaymentCase: boolean;
}

const OPTIONAL_ITEMS: Array<{ key: keyof Omit<PrefState, 'accountPaymentCase'>; label: string; desc: string }> = [
  { key: 'commentsReplies', label: 'Comments & Replies', desc: 'Open discussion comments and 1-level replies on your Sparks' },
  { key: 'reviewsRatings', label: 'Explorer Reviews & Ratings', desc: 'New Explorer reviews, founder ratings, and Spotlight unlocks' },
  { key: 'leadsAccess', label: 'Leads & Access Requests', desc: 'New Spotlight interest and access request decisions' },
  { key: 'accessMessages', label: 'Access Chat Messages', desc: 'Messages inside private 1:1 chats for accepted Spotlights' },
  { key: 'huddlesUpdates', label: 'Huddle Session Updates', desc: 'Offers, reminders, closing notes, and session alerts' },
  { key: 'gradeChanges', label: 'Grade Updates', desc: 'Promotions and evaluation results' },
  { key: 'marketingDigest', label: 'Product & Community Digest', desc: 'Periodic highlights and product improvements' },
];

export const NotificationPreferencesTab: React.FC = () => {
  const [prefs, setPrefs] = useState<PrefState | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<PrefState>('/api/notification-preferences')
      .then((d) => setPrefs(d))
      .catch((e: any) => setErrorMsg(e?.message || 'Failed to load email preferences.'))
      .finally(() => setLoading(false));
  }, []);

  const handleToggle = async (key: keyof Omit<PrefState, 'accountPaymentCase'>, val: boolean) => {
    if (!prefs) return;
    const prev = prefs;
    setPrefs({ ...prefs, [key]: val });
    setSavingKey(key);
    try {
      const updated = await apiClient.put<PrefState>('/api/notification-preferences', { [key]: val });
      setPrefs(updated);
      toast.success('Notification preference saved');
    } catch (e: any) {
      setPrefs(prev);
      toast.error(e?.message || 'Failed to save preference');
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading preferences...
      </div>
    );
  }

  if (errorMsg || !prefs) {
    return (
      <div className="p-6 border border-destructive/30 rounded-lg bg-destructive/5 text-xs text-destructive">
        {errorMsg || 'Unable to load preferences.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-card border border-border/50 rounded-lg p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Mail className="w-5 h-5 text-[#0E7C86] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-foreground">Email Notifications</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Choose which activity emails you receive. Every email includes an unsubscribe link.
            </p>
          </div>
        </div>

        <div className="divide-y divide-border/40">
          {OPTIONAL_ITEMS.map((item) => (
            <div key={item.key} className="py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-foreground">{item.label}</div>
                <div className="text-xs text-muted-foreground">{item.desc}</div>
              </div>
              <Switch
                checked={Boolean(prefs[item.key])}
                disabled={savingKey === item.key}
                onCheckedChange={(checked) => handleToggle(item.key, checked)}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 flex items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Shield className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-bold text-slate-900">Account, Payment &amp; Case Notices</div>
            <div className="text-xs text-slate-600 mt-0.5">
              Security alerts, Huddle payment confirmations, refunds, rating warnings, and safety case decisions cannot be switched off.
            </div>
          </div>
        </div>
        <Switch checked={true} disabled aria-label="Account, Payment & Case emails always enabled" />
      </div>
    </div>
  );
};
