import { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Mail, Shield } from 'lucide-react';
import { CardSkeletons, Notice, SectionTitle } from '@/components/feed/FeedParts';
import { PhoneNotifications } from '@/components/PhoneNotifications';
import { panel } from '@/components/PublicPage';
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
  { key: 'commentsReplies', label: 'Comments', desc: 'Comments and replies on your Sparks' },
  { key: 'reviewsRatings', label: 'Answers and ratings', desc: 'New answers, new ratings, and when a Spotlight opens' },
  { key: 'leadsAccess', label: 'Leads', desc: 'People who are interested, and replies to access requests' },
  { key: 'accessMessages', label: 'Private chats', desc: 'New messages in your private chats' },
  { key: 'huddlesUpdates', label: 'Huddles', desc: 'Offers, reminders and closing notes' },
  { key: 'gradeChanges', label: 'Grade', desc: 'When your grade changes' },
  { key: 'marketingDigest', label: 'News from Neesh', desc: 'What is new, now and then' },
];

export const NotificationPreferencesTab = () => {
  const [prefs, setPrefs] = useState<PrefState | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<PrefState>('/api/notification-preferences')
      .then((d) => setPrefs(d))
      .catch((e: any) => setErrorMsg(e?.message || 'We could not load your email settings.'))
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
      toast.success('Saved.');
    } catch (e: any) {
      setPrefs(prev);
      toast.error(e?.message || 'We could not save it. Please try again.');
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) return <CardSkeletons count={1} label="Loading your email settings" />;

  if (errorMsg || !prefs) return <Notice role="alert" title="Email settings did not load" text={errorMsg || 'Please try again.'} />;

  return (
    <div className="space-y-6">
    <PhoneNotifications />
    <section aria-labelledby="email-title" className={panel}>
      <SectionTitle icon={Mail} id="email-title">
        Emails you get
      </SectionTitle>
      <p className="mt-2 text-[15px] text-muted-foreground">You can also stop them from any email.</p>
      <ul className="mt-4 divide-y divide-border">
        {OPTIONAL_ITEMS.map((item) => (
          <li key={item.key}>
            <label className="flex min-h-16 cursor-pointer items-center justify-between gap-4 py-3">
              <span className="min-w-0">
                <span className="block font-bold">{item.label}</span>
                <span className="block text-[15px] text-muted-foreground">{item.desc}</span>
              </span>
              <Switch aria-label={item.label} checked={Boolean(prefs[item.key])} disabled={savingKey === item.key} onCheckedChange={(checked) => handleToggle(item.key, checked)} />
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-start gap-3 rounded-2xl border border-link/25 bg-tint p-4">
        <Shield className="mt-0.5 h-5 w-5 shrink-0 text-icon" aria-hidden="true" />
        <p className="text-[15px] leading-relaxed">
          <strong>Always on:</strong> sign-in alerts, payments, refunds and safety decisions.
        </p>
      </div>
    </section>
    </div>
  );
};
