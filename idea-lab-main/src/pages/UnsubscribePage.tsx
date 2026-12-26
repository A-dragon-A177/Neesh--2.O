import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import FooterSection from '@/components/sections/FooterSection';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import apiClient from '@/lib/api';

export const UnsubscribePage: React.FC = () => {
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
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      <Navbar />
      <main className="flex-1 pt-28 pb-20 px-4 max-w-lg mx-auto w-full flex items-center justify-center">
        <div className="border border-slate-200 rounded-sm p-8 bg-white shadow-sm text-center space-y-4 w-full">
          {status === 'loading' ? (
            <Loader2 className="w-8 h-8 animate-spin text-[#0E7C86] mx-auto" />
          ) : status === 'ok' ? (
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
          ) : (
            <AlertCircle className="w-10 h-10 text-amber-600 mx-auto" />
          )}
          <h1 className="text-xl font-extrabold text-slate-950">Email Notification Preferences</h1>
          <p className="text-sm text-slate-600">{message || 'Updating preferences...'}</p>
          <div className="pt-2">
            <Link to="/profile" className="text-xs font-extrabold text-[#0E7C86] hover:underline">
              Manage all notification settings →
            </Link>
          </div>
        </div>
      </main>
      <FooterSection />
    </div>
  );
};

export default UnsubscribePage;
