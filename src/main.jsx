import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CheckCheck, Cloud, Copy, LogOut, MessageCircle, Moon, Paperclip, Send, Shield, Sparkles, Trash2, UserRound } from 'lucide-react';
import {
  clearFirebaseConfig,
  connectFirebase,
  deleteMessage,
  getSavedFirebaseConfig,
  saveFirebaseConfig,
  sendMessage,
  setTyping,
  subscribeToRoom,
  subscribeTyping,
} from './firebase';
import './styles.css';

const emptyConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

function makeRoomId(value) {
  return value.trim().toLowerCase().replace(/[^a-z0-9а-яё_-]+/gi, '-').replace(/^-+|-+$/g, '') || 'duo-room';
}

function timeLabel(timestamp) {
  const date = timestamp?.toDate?.() ?? new Date();
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(date);
}

function App() {
  const [config, setConfig] = useState(() => getSavedFirebaseConfig() ?? emptyConfig);
  const [cloud, setCloud] = useState(null);
  const [status, setStatus] = useState('Добавьте Firebase config и подключитесь');
  const [name, setName] = useState(() => localStorage.getItem('duochat.name') || 'Я');
  const [roomInput, setRoomInput] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('room') || localStorage.getItem('duochat.room') || 'best-friends');
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [typing, setTypingState] = useState([]);
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef(null);
  const roomId = useMemo(() => makeRoomId(roomInput), [roomInput]);

  useEffect(() => {
    localStorage.setItem('duochat.name', name);
    localStorage.setItem('duochat.room', roomInput);
  }, [name, roomInput]);

  useEffect(() => {
    if (!cloud?.db) return undefined;
    setStatus(`Онлайн в комнате ${roomId}`);
    const unsubMessages = subscribeToRoom(cloud.db, roomId, setMessages, (error) => setStatus(error.message));
    const unsubTyping = subscribeTyping(cloud.db, roomId, setTypingState);
    return () => {
      unsubMessages();
      unsubTyping();
    };
  }, [cloud, roomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!cloud?.db || !cloud?.auth?.currentUser) return undefined;
    const id = window.setTimeout(() => {
      setTyping(cloud.db, roomId, cloud.auth.currentUser.uid, { name, isTyping: text.length > 0 }).catch(() => {});
    }, 250);
    return () => window.clearTimeout(id);
  }, [cloud, roomId, name, text]);

  async function handleConnect(event) {
    event.preventDefault();
    setBusy(true);
    setStatus('Подключаемся к Firebase…');
    try {
      const preparedConfig = Object.fromEntries(Object.entries(config).map(([key, value]) => [key, value.trim()]));
      const instance = await connectFirebase(preparedConfig);
      saveFirebaseConfig(preparedConfig);
      setCloud(instance);
      setStatus('Подключено. Можно писать ✨');
    } catch (error) {
      setStatus(`Ошибка подключения: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSend(event) {
    event.preventDefault();
    const body = text.trim();
    if (!body || !cloud?.db) return;
    setText('');
    await sendMessage(cloud.db, roomId, {
      text: body,
      authorName: name.trim() || 'Без имени',
      uid: cloud.auth.currentUser.uid,
    });
  }

  function copyInvite() {
    const invite = `${window.location.origin}${window.location.pathname}#room=${roomId}`;
    navigator.clipboard?.writeText(invite);
    setStatus('Ссылка на комнату скопирована');
  }

  const me = cloud?.auth?.currentUser?.uid;
  const otherTyping = typing.filter((item) => item.id !== me && item.isTyping).map((item) => item.name).join(', ');

  if (!cloud) {
    return <main className="setup-shell">
      <section className="hero-card">
        <div className="logo"><MessageCircle /><span>DuoChat</span></div>
        <h1>Красивый браузерный мессенджер на двоих</h1>
        <p>Работает через бесплатный тариф Firebase: анонимный вход, Firestore realtime-сообщения и отдельная приватная комната по коду.</p>
        <div className="feature-grid">
          <span><Cloud /> Облако</span><span><Shield /> Код комнаты</span><span><Sparkles /> Telegram-style UI</span>
        </div>
      </section>
      <form className="config-card" onSubmit={handleConnect}>
        <h2>Firebase config</h2>
        <p>Создайте бесплатный проект Firebase, включите Authentication → Anonymous и Firestore Database, затем вставьте web app config.</p>
        <div className="fields">
          {Object.keys(emptyConfig).map((field) => <label key={field}>{field}<input value={config[field]} onChange={(e) => setConfig({ ...config, [field]: e.target.value })} placeholder={field} required /></label>)}
        </div>
        <label>Ваше имя<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Код комнаты<input value={roomInput} onChange={(e) => setRoomInput(e.target.value)} /></label>
        <button disabled={busy}>{busy ? 'Подключение…' : 'Запустить чат'}</button>
        <small>{status}</small>
      </form>
    </main>;
  }

  return <main className="chat-shell">
    <aside className="sidebar">
      <div className="logo"><MessageCircle /><span>DuoChat</span></div>
      <div className="profile-card"><UserRound /><div><strong>{name}</strong><small>{status}</small></div></div>
      <label>Ваше имя<input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Комната<input value={roomInput} onChange={(e) => setRoomInput(e.target.value)} /></label>
      <button className="ghost" onClick={copyInvite}><Copy size={17} /> Скопировать приглашение</button>
      <button className="ghost" onClick={() => { clearFirebaseConfig(); window.location.reload(); }}><LogOut size={17} /> Сменить Firebase</button>
      <div className="hint"><Moon /> Данные хранятся в вашем Firebase-проекте. Правила доступа настройте под свои нужды.</div>
    </aside>
    <section className="chat-card">
      <header className="chat-header"><div className="avatar">DC</div><div><h2>Комната: {roomId}</h2><p>{otherTyping ? `${otherTyping} печатает…` : 'Realtime-чат для двух собеседников'}</p></div></header>
      <div className="messages">
        {messages.map((message) => {
          const mine = message.uid === me;
          return <article className={`bubble ${mine ? 'mine' : ''}`} key={message.id}>
            <div className="bubble-top"><strong>{message.authorName}</strong><span>{timeLabel(message.createdAt)}</span></div>
            <p>{message.text}</p>
            <div className="bubble-actions"><CheckCheck size={15} />{mine && <button aria-label="Удалить" onClick={() => deleteMessage(cloud.db, roomId, message.id)}><Trash2 size={14} /></button>}</div>
          </article>;
        })}
        <div ref={bottomRef} />
      </div>
      <form className="composer" onSubmit={handleSend}>
        <button type="button" aria-label="Вложение"><Paperclip /></button>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Напишите сообщение…" />
        <button type="submit"><Send /></button>
      </form>
    </section>
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
