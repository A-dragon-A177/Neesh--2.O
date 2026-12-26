import React, { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import apiClient from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { Send, Loader2, Ban, Lock, MessageCircle } from 'lucide-react';
import { ReportButton } from '@/components/safety/ReportButton';

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
}

interface ChatInfo {
  id: string;
  projectTitle: string;
  founderId: string;
  explorerUserId: string;
  founderName: string;
  explorerName: string;
  status: 'OPEN' | 'CLOSED' | 'BLOCKED';
}

export const AccessChatPanel: React.FC<{ chatId: string }> = ({ chatId }) => {
  const { user } = useAuth();
  const [chat, setChat] = useState<ChatInfo | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadChat = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const data = await apiClient.get<{ chat: ChatInfo; messages: ChatMessage[] }>(
        `/api/access-chats/${chatId}`
      );
      setChat(data.chat);
      setMessages(data.messages || []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load private chat.');
    } finally {
      setLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    loadChat();
  }, [loadChat]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || sending) return;
    setSending(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.post<{ message: ChatMessage }>(
        `/api/access-chats/${chatId}/messages`,
        { body: body.trim() }
      );
      setMessages((prev) => [...prev, res.message]);
      setBody('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleAction = async (mode: 'close' | 'block') => {
    setErrorMsg(null);
    try {
      const res = await apiClient.post<{ chat: ChatInfo }>(`/api/access-chats/${chatId}/${mode}`, {});
      setChat((prev) => (prev ? { ...prev, status: res.chat.status } : prev));
    } catch (err: any) {
      setErrorMsg(err?.message || `Failed to ${mode} chat.`);
    }
  };

  if (loading) {
    return (
      <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#0E7C86]" /> Loading conversation...
      </div>
    );
  }

  return (
    <div className="border border-slate-200 rounded-sm bg-white overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageCircle className="w-4 h-4 text-[#0E7C86]" />
          <div>
            <div className="text-xs font-extrabold text-slate-950">{chat?.projectTitle || 'Private Access Chat'}</div>
            <div className="text-[11px] text-slate-500">
              {chat?.founderName} &amp; {chat?.explorerName} · Status: <strong>{chat?.status}</strong>
            </div>
          </div>
        </div>
        {chat?.status === 'OPEN' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleAction('close')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700"
            >
              <Lock className="w-3 h-3" /> Close
            </button>
            <button
              type="button"
              onClick={() => handleAction('block')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-bold text-rose-700"
            >
              <Ban className="w-3 h-3" /> Block
            </button>
          </div>
        )}
      </div>

      {errorMsg && <div className="px-4 py-2 bg-red-50 text-red-700 text-xs">{errorMsg}</div>}

      <div className="max-h-64 overflow-y-auto p-4 space-y-3 bg-slate-50/40">
        {messages.length === 0 ? (
          <div className="text-center py-6 text-xs text-slate-500">
            No messages yet. Say hello to start coordinating.
          </div>
        ) : (
          messages.map((m) => {
            const mine = Boolean(user && m.senderId === user.id);
            return (
              <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] px-3 py-2 rounded-sm text-xs ${
                    mine
                      ? 'bg-[#0E7C86] text-white'
                      : 'bg-white border border-slate-200 text-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] opacity-80 font-bold mb-0.5">
                    <span>{m.senderName}</span>
                    {!mine && <ReportButton targetType="CHAT" targetId={m.id} blockUserId={m.senderId} />}
                  </div>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {chat?.status === 'OPEN' ? (
        <form onSubmit={handleSend} className="p-3 border-t border-slate-200 flex gap-2 bg-white">
          <input
            type="text"
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write a message..."
            className="flex-1 bg-slate-50 border border-slate-200 rounded-sm px-3 py-2 text-xs text-slate-900"
          />
          <Button
            type="submit"
            size="sm"
            disabled={sending || !body.trim()}
            className="bg-slate-950 hover:bg-slate-800 text-white rounded-sm text-xs"
          >
            <Send className="w-3.5 h-3.5" />
          </Button>
        </form>
      ) : (
        <div className="px-4 py-2.5 bg-slate-100 text-slate-600 text-[11px] font-semibold text-center">
          This conversation is {chat?.status.toLowerCase()}.
        </div>
      )}
    </div>
  );
};
