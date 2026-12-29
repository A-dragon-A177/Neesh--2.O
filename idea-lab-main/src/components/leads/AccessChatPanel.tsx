import React, { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import apiClient from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { CardSkeletons, Tag } from '@/components/feed/FeedParts';
import { ChatBubble, ChatInput, ChatRoom } from '@/components/chat/ChatParts';
import { timeAgo } from '@/lib/timeAgo';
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
      setErrorMsg(err?.message || 'Could not load this chat.');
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
      setErrorMsg(err?.message || 'Could not send. Please try again.');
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
      setErrorMsg(err?.message || `Could not ${mode} this chat.`);
    }
  };

  if (loading) return <CardSkeletons count={1} label="Loading chat" />;

  const partner = user?.id === chat?.founderId ? chat?.explorerName : chat?.founderName;
  const open = chat?.status === 'OPEN';

  return (
    <ChatRoom
      title={partner || 'Private chat'}
      subtitle={chat?.projectTitle}
      aside={
        open ? (
          <div className="flex gap-1">
            <Button type="button" variant="ghost" onClick={() => handleAction('close')}>
              Close
            </Button>
            <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => handleAction('block')}>
              Block
            </Button>
          </div>
        ) : (
          chat && <Tag>{chat.status === 'BLOCKED' ? 'Blocked' : 'Closed'}</Tag>
        )
      }
      empty={chat && messages.length === 0 ? 'No messages yet. Say hello.' : undefined}
      count={messages.length}
      error={errorMsg}
      footer={
        open ? (
          <ChatInput value={body} onChange={setBody} onSubmit={handleSend} sending={sending} />
        ) : chat ? (
          <p className="text-center text-sm text-muted-foreground">This chat is {chat.status.toLowerCase()}.</p>
        ) : (
          <Button type="button" variant="secondary" onClick={loadChat}>
            Try again
          </Button>
        )
      }
    >
      {messages.map((m) => {
        const mine = Boolean(user && m.senderId === user.id);
        return (
          <ChatBubble
            key={m.id}
            mine={mine}
            name={mine ? 'You' : m.senderName}
            time={timeAgo(m.createdAt)}
            action={!mine && <ReportButton targetType="CHAT" targetId={m.id} blockUserId={m.senderId} />}
          >
            {m.body}
          </ChatBubble>
        );
      })}
    </ChatRoom>
  );
};
