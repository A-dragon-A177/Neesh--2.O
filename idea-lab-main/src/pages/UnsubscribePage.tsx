import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PublicPage } from '@/components/PublicPage';
import { useSeo } from '@/components/SeoHead';
import { Button } from '@/components/ui/button';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import apiClient from '@/lib/api';

export const UnsubscribePage: React.FC = () => {
  useSeo({
    title: 'Email settings | Neesh AI',
    description: 'Stop getting emails from Neesh.',
    path: '/unsubscribe',
    noindex: true,
  });
  const [params] = useSearchParams();
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const token = params.get('token') || '';
    const category = params.get('category') || '';
    if (!token || !category) {
      setStatus('error');
      setMessage('Invalid unsubscribe link.');
      return;
    }

    apiClient
      .post<{ message: string }>('/api/public/unsubscribe', { token, category }, { skipAuth: true })
      .then((res) => {
        setStatus('ok');
        setMessage(res?.message || 'You have been unsubscribed from these emails.');
      })
      .catch((err: any) => {
        setStatus('error');
        setMessage(err?.message || 'Unable to process unsubscribe request.');
      });
  }, [params]);

  return (
    <PublicPage narrow>
      <div className="hero-card mx-auto max-w-lg space-y-4 rounded-3xl border border-border px-6 py-12 text-center" role="status">
        {status === 'loading' ? (
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-link" aria-hidden="true" />
        ) : status === 'ok' ? (
          <CheckCircle2 className="mx-auto h-10 w-10 text-icon" aria-hidden="true" />
        ) : (
          <AlertCircle className="mx-auto h-10 w-10 text-destructive" aria-hidden="true" />
        )}
        <h1 className="text-3xl font-extrabold tracking-tight">
          Your <span className="text-link">Emails</span>
        </h1>
        <p className="text-base text-muted-foreground">{message || 'Updating your choice...'}</p>
        <Button asChild variant="outline">
          <Link to="/profile">Change all email settings</Link>
        </Button>
      </div>
    </PublicPage>
  );
};

export default UnsubscribePage;
