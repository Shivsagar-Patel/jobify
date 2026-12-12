'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import { format, formatDistanceToNow } from 'date-fns';
import { Send, Smile, LogOut, ArrowLeft, Wifi, WifiOff, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { toast } from 'sonner';
import '../chat-actions.css';

const EmojiPicker = dynamic(() => import('emoji-picker-react'), { ssr: false });
type Msg = { _id: string; sender: string; receiver: string; content: string; createdAt: string; read: boolean; delivered: boolean; clientMessageId?: string };

export default function ChatPage() {
  const router = useRouter();
  const [me, setMe] = useState<any>(null);
  const [peer, setPeer] = useState<any>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [value, setValue] = useState('');
  const [online, setOnline] = useState(false);
  const [typing, setTyping] = useState(false);
  const [connected, setConnected] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const socket = useRef<Socket | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    api.get('/api/auth/me').then(async response => {
      if (!alive) return;
      setMe(response.data.data.user);
      const other = await api.get('/api/users/chat-user');
      if (!alive) return;
      setPeer(other.data.data.user);
      setOnline(other.data.data.user?.isOnline || false);
      const history = await api.get('/api/messages?limit=60');
      if (!alive) return;
      setMsgs(history.data.data.messages);

      const client = io(process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000', {
        withCredentials: true,
        transports: ['websocket', 'polling']
      });
      socket.current = client;
      client.on('connect', () => setConnected(true));
      client.on('disconnect', () => setConnected(false));
      client.on('connect_error', error => {
        setConnected(false);
        if (error.message === 'Unauthorized') router.replace('/private-login');
      });
      client.on('user_online', () => setOnline(true));
      client.on('user_offline', () => setOnline(false));
      client.on('user_typing', () => setTyping(true));
      client.on('user_stop_typing', () => setTyping(false));
      client.on('receive_message', (message: Msg) => {
        setMsgs(previous => previous.some(item => item._id === message._id || item.clientMessageId === message.clientMessageId) ? previous : [...previous, message]);
        if (message.receiver === response.data.data.user._id) client.emit('mark_read', { id: message._id });
      });
      client.on('message_read', ({ id }: { id: string }) => setMsgs(previous => previous.map(message => message._id === id ? { ...message, read: true } : message)));
      client.on('message_delivered', ({ id }: { id: string }) => setMsgs(previous => previous.map(message => message._id === id ? { ...message, delivered: true } : message)));
      client.on('message_deleted', ({ id }: { id: string }) => setMsgs(previous => previous.filter(message => message._id !== id)));
      client.on('conversation_cleared', () => setMsgs([]));
    }).catch(() => router.replace('/private-login'));
    return () => { alive = false; socket.current?.disconnect(); };
  }, [router]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, typing]);

  const send = useCallback(() => {
    const content = value.trim();
    if (!content || !socket.current) return;
    const clientMessageId = crypto.randomUUID();
    const optimistic: Msg = { _id: clientMessageId, sender: me?._id, receiver: peer?._id, content, createdAt: new Date().toISOString(), read: false, delivered: false, clientMessageId };
    setMsgs(previous => [...previous, optimistic]);
    setValue('');
    setEmoji(false);
    socket.current.emit('send_message', { content, clientMessageId }, (ack: any) => {
      if (!ack?.success) {
        setMsgs(previous => previous.filter(message => message.clientMessageId !== clientMessageId));
        toast.error('Message was not sent. Please try again.');
        return;
      }
      setMsgs(previous => previous.map(message => message.clientMessageId === clientMessageId ? ack.message : message));
    });
  }, [value, me, peer]);

  async function deleteMessage(id: string) {
    try {
      await api.delete(`/api/messages/${id}`);
      setMsgs(previous => previous.filter(message => message._id !== id));
      toast.success('Message deleted');
    } catch { toast.error('Could not delete this message'); }
  }

  async function clearConversation() {
    if (!window.confirm('Permanently delete all messages in this conversation for both participants? This cannot be undone.')) return;
    try {
      await api.delete('/api/messages/conversation');
      setMsgs([]);
      toast.success('Conversation permanently deleted');
    } catch { toast.error('Could not delete the conversation'); }
  }

  if (!me) return <div className="container" style={{ padding: 40 }}>Loading your account…</div>;
  const myId = me._id || me.id;

  return <main className="chat-layout">
    <aside className="chat-side">
      <a className="text-btn" href="/"><ArrowLeft size={15}/> Jobify</a>
      <h2 style={{ marginTop: 38 }}>Messages</h2>
      <div style={{ display: 'flex', gap: 13, alignItems: 'center', padding: '18px 10px', background: '#f6f8fc', borderRadius: 13, marginTop: 20 }}>
        <span className="company-mark" style={{ borderRadius: '50%' }}>{peer?.username?.[0]?.toUpperCase() || '?'}</span>
        <div><b>{peer?.username || 'Team member'}</b><small className="muted" style={{ display: 'block', marginTop: 5 }}>{online ? 'Online' : peer?.lastSeen ? `Last seen ${formatDistanceToNow(new Date(peer.lastSeen), { addSuffix: true })}` : 'Offline'}</small></div>
      </div>
    </aside>
    <section className="chat-main">
      <header className="chat-header">
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span className="company-mark" style={{ borderRadius: '50%', width: 40, height: 40 }}>{peer?.username?.[0]?.toUpperCase() || '?'}</span>
          <div><b>{peer?.username || 'Team member'}</b><small className="muted" style={{ display: 'block', marginTop: 4 }}>{typing ? 'typing…' : online ? 'Online' : 'Offline'}</small></div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, color: connected ? '#338361' : '#c06b57' }}>{connected ? <Wifi size={15}/> : <WifiOff size={15}/>} {connected ? 'Connected' : 'Reconnecting'}</div>
        <button className="icon-btn" aria-label="Permanently delete conversation" title="Delete conversation" onClick={clearConversation}><Trash2 size={17}/></button>
        <button className="text-btn" aria-label="Sign out" onClick={async () => { await api.post('/api/auth/logout'); socket.current?.disconnect(); router.replace('/private-login'); }}><LogOut size={17}/></button>
      </header>
      <div className="chat-messages">
        {msgs.length === 0 && <div style={{ margin: 'auto', textAlign: 'center' }}><div className="category-icon" style={{ margin: 'auto' }}><Smile/></div><h3>Your conversation starts here</h3><p className="muted">Send a message to say hello.</p></div>}
        {msgs.map(message => {
          const mine = message.sender === myId;
          return <div className={`message-row ${mine ? 'mine' : ''}`} key={message._id}>
            <div className={`bubble ${mine ? 'mine' : ''}`}>{message.content}<time>{format(new Date(message.createdAt), 'p')}{mine ? (message.read ? ' · Read' : message.delivered ? ' · Delivered' : ' · Sent') : ''}</time></div>
            {message.clientMessageId !== message._id && <button className="icon-btn message-delete" aria-label="Permanently delete message" title="Delete message" onClick={() => deleteMessage(message._id)}><Trash2 size={14}/></button>}
          </div>;
        })}
        {typing && <div className="bubble muted">Typing…</div>}
        <div ref={bottom}/>
      </div>
      <form className="chat-compose" onSubmit={event => { event.preventDefault(); send(); }}>
        <button type="button" className="text-btn" aria-label="Choose emoji" onClick={() => setEmoji(open => !open)}><Smile/></button>
        <input value={value} onChange={event => { setValue(event.target.value); socket.current?.emit('typing'); if (typingTimer.current) clearTimeout(typingTimer.current); typingTimer.current = setTimeout(() => socket.current?.emit('stop_typing'), 800); }} placeholder="Write a message…" maxLength={4000}/>
        <button className="btn" aria-label="Send message" disabled={!value.trim()}><Send size={17}/></button>
        {emoji && <div style={{ position: 'absolute', bottom: 80 }}><EmojiPicker onEmojiClick={(item: any) => setValue(previous => previous + item.emoji)}/></div>}
      </form>
    </section>
  </main>;
}
