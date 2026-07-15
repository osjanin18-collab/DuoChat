import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bell, CheckCheck, Cloud, Copy, Download, FileText, LogOut, Menu, MessageCircle, Mic, Moon, Phone, PhoneCall, PhoneOff, PanelLeftClose, Paperclip, Send, Shield, Sparkles, Square, Trash2, UserRound, X } from 'lucide-react';
import {
  addCallCandidate,
  clearFirebaseConfig,
  connectFirebase,
  createCallOffer,
  deleteMessage,
  getFirebaseErrorHint,
  getSavedFirebaseConfig,
  endCall,
  saveFirebaseConfig,
  sendMessage,
  setCallAnswer,
  setTyping,
  subscribeCall,
  subscribeCallCandidates,
  subscribeToRoom,
  subscribeTyping,
  uploadChatFile,
} from './firebase';
import './styles.css';

const rtcConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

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

function formatSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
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
  const [uploading, setUploading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 920);
  const [recording, setRecording] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission));
  const [call, setCall] = useState(null);
  const [callState, setCallState] = useState('idle');
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const seenMessagesRef = useRef(new Set());
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const candidateUnsubscribeRef = useRef(null);
  const roomId = useMemo(() => makeRoomId(roomInput), [roomInput]);

  useEffect(() => {
    localStorage.setItem('duochat.name', name);
    localStorage.setItem('duochat.room', roomInput);
  }, [name, roomInput]);

  useEffect(() => {
    if (!cloud?.db) return undefined;
    setStatus(`Онлайн в комнате ${roomId}`);
    seenMessagesRef.current = new Set();
    const unsubMessages = subscribeToRoom(cloud.db, roomId, (nextMessages) => {
      const previous = seenMessagesRef.current;
      nextMessages.forEach((message) => {
        const isNew = !previous.has(message.id);
        const isMine = message.uid === cloud.auth.currentUser?.uid;
        if (isNew && !isMine && previous.size > 0) {
          showNotification(message);
        }
        previous.add(message.id);
      });
      setMessages(nextMessages);
    }, (error) => setStatus(getFirebaseErrorHint(error)));
    const unsubTyping = subscribeTyping(cloud.db, roomId, setTypingState);
    return () => {
      unsubMessages();
      unsubTyping();
    };
  }, [cloud, roomId]);

  useEffect(() => {
    if (!cloud?.db) return undefined;
    return subscribeCall(cloud.db, roomId, (nextCall) => {
      setCall(nextCall);
      if (!nextCall || nextCall.status === 'ended') {
        setCallState('idle');
        closePeerConnection();
      }
    });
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

  function showNotification(message) {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
    const body = message.type === 'voice' ? '🎙️ Голосовое сообщение' : message.type === 'file' ? `📎 ${message.fileName}` : message.text;
    new Notification(`DuoChat · ${message.authorName || 'Собеседник'}`, { body, tag: message.id });
  }

  async function requestNotifications() {
    if (typeof Notification === 'undefined') {
      setStatus('Этот браузер не поддерживает уведомления');
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    setStatus(permission === 'granted' ? 'Уведомления включены' : 'Уведомления не разрешены');
  }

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
      setStatus(`Ошибка подключения: ${getFirebaseErrorHint(error)}`);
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
      type: 'text',
      text: body,
      authorName: name.trim() || 'Без имени',
      uid: cloud.auth.currentUser.uid,
    });
  }

  async function handleFileSelect(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !cloud?.storage || !cloud?.db) return;
    setUploading(true);
    setStatus(`Загружаем файл: ${file.name}`);
    try {
      const uploaded = await uploadChatFile(cloud.storage, roomId, file, 'files');
      await sendMessage(cloud.db, roomId, {
        type: file.type.startsWith('audio/') ? 'voice' : 'file',
        text: '',
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type,
        fileUrl: uploaded.url,
        storagePath: uploaded.path,
        authorName: name.trim() || 'Без имени',
        uid: cloud.auth.currentUser.uid,
      });
      setStatus('Файл отправлен');
    } catch (error) {
      setStatus(`Ошибка загрузки: ${getFirebaseErrorHint(error)}`);
    } finally {
      setUploading(false);
    }
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatus('Запись голоса не поддерживается этим браузером');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const options = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? { mimeType: 'audio/webm;codecs=opus' } : MediaRecorder.isTypeSupported('audio/mp4') ? { mimeType: 'audio/mp4' } : undefined;
      const recorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        const extension = blob.type.includes('mp4') ? 'mp4' : 'webm';
        const file = new File([blob], `voice-${Date.now()}.${extension}`, { type: blob.type || 'audio/webm' });
        setUploading(true);
        try {
          const uploaded = await uploadChatFile(cloud.storage, roomId, file, 'voice');
          await sendMessage(cloud.db, roomId, {
            type: 'voice',
            text: '',
            fileName: 'Голосовое сообщение',
            fileSize: file.size,
            fileType: file.type,
            fileUrl: uploaded.url,
            storagePath: uploaded.path,
            authorName: name.trim() || 'Без имени',
            uid: cloud.auth.currentUser.uid,
          });
          setStatus('Голосовое отправлено');
        } catch (error) {
          setStatus(`Ошибка голосового: ${getFirebaseErrorHint(error)}`);
        } finally {
          setUploading(false);
        }
      };
      recorder.start();
      setRecording(true);
      setStatus('Идёт запись голоса…');
    } catch (error) {
      setStatus(`Микрофон недоступен: ${error.message}`);
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop();
    setRecording(false);
  }

  async function getAudioStream() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    localStreamRef.current = stream;
    return stream;
  }

  function createPeerConnection(candidateSide) {
    const peer = new RTCPeerConnection(rtcConfig);
    peer.onicecandidate = (event) => {
      if (event.candidate && cloud?.db) {
        addCallCandidate(cloud.db, roomId, candidateSide, event.candidate.toJSON()).catch(() => {});
      }
    };
    peer.ontrack = (event) => {
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = event.streams[0];
        remoteAudioRef.current.play().catch(() => {});
      }
    };
    peerRef.current = peer;
    return peer;
  }

  function closePeerConnection() {
    candidateUnsubscribeRef.current?.();
    candidateUnsubscribeRef.current = null;
    peerRef.current?.close();
    peerRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
  }

  async function startCall() {
    if (!cloud?.db || !cloud?.auth?.currentUser) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      setStatus('Аудиозвонки не поддерживаются этим браузером');
      return;
    }
    try {
      setCallState('calling');
      const stream = await getAudioStream();
      const peer = createPeerConnection('callerCandidates');
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));
      candidateUnsubscribeRef.current = subscribeCallCandidates(cloud.db, roomId, 'answerCandidates', (candidate) => {
        peer.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      });
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await createCallOffer(cloud.db, roomId, {
        callerUid: cloud.auth.currentUser.uid,
        callerName: name.trim() || 'Без имени',
        offer: { type: offer.type, sdp: offer.sdp },
      });
      setStatus('Звоним собеседнику…');
    } catch (error) {
      setCallState('idle');
      closePeerConnection();
      setStatus(`Не удалось начать звонок: ${error.message}`);
    }
  }

  async function answerCall() {
    if (!call?.offer || !cloud?.db || !cloud?.auth?.currentUser) return;
    try {
      setCallState('active');
      const stream = await getAudioStream();
      const peer = createPeerConnection('answerCandidates');
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));
      candidateUnsubscribeRef.current = subscribeCallCandidates(cloud.db, roomId, 'callerCandidates', (candidate) => {
        peer.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      });
      await peer.setRemoteDescription(new RTCSessionDescription(call.offer));
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await setCallAnswer(cloud.db, roomId, {
        answer: { type: answer.type, sdp: answer.sdp },
        answerUid: cloud.auth.currentUser.uid,
        answerName: name.trim() || 'Без имени',
      });
      setStatus('Звонок активен');
    } catch (error) {
      setCallState('idle');
      closePeerConnection();
      setStatus(`Не удалось ответить: ${error.message}`);
    }
  }

  useEffect(() => {
    if (!call?.answer || call.callerUid !== me || !peerRef.current) return;
    peerRef.current.setRemoteDescription(new RTCSessionDescription(call.answer)).then(() => {
      setCallState('active');
      setStatus('Звонок активен');
    }).catch((error) => setStatus(`Ошибка звонка: ${error.message}`));
  }, [call, me]);

  async function hangUpCall() {
    if (cloud?.db && cloud?.auth?.currentUser) {
      await endCall(cloud.db, roomId, cloud.auth.currentUser.uid).catch(() => {});
    }
    setCallState('idle');
    closePeerConnection();
    setStatus('Звонок завершён');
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
        <h1>Тёмный мессенджер на двоих</h1>
        <p>Firebase Cloud, голосовые, файлы, уведомления и приватная комната по коду — всё прямо в браузере.</p>
        <div className="feature-grid">
          <span><Cloud /> Облако</span><span><Shield /> Код комнаты</span><span><Sparkles /> Dark chat UI</span>
        </div>
      </section>
      <form className="config-card" onSubmit={handleConnect}>
        <h2>Firebase config</h2>
        <p>Включите Authentication → Anonymous, Firestore Database и Storage, затем вставьте web app config.</p>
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

  return <main className={`chat-shell ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
    <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
      <button className="icon ghost close-sidebar" onClick={() => setSidebarOpen(false)} aria-label="Скрыть меню"><X size={18} /></button>
      <div className="logo"><MessageCircle /><span>DuoChat</span></div>
      <div className="profile-card"><UserRound /><div><strong>{name}</strong><small>{status}</small></div></div>
      <label>Ваше имя<input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Комната<input value={roomInput} onChange={(e) => setRoomInput(e.target.value)} /></label>
      <button className="ghost" onClick={copyInvite}><Copy size={17} /> Скопировать приглашение</button>
      <button className="ghost" onClick={requestNotifications}><Bell size={17} /> Уведомления: {notificationPermission === 'granted' ? 'вкл' : 'включить'}</button>
      <button className="ghost" onClick={() => { clearFirebaseConfig(); window.location.reload(); }}><LogOut size={17} /> Сменить Firebase</button>
      <div className="hint"><Moon /> Файлы и голосовые хранятся в Firebase Storage. Настройте Storage Rules для своего проекта.</div>
    </aside>
    <section className="chat-card">
      <header className="chat-header">
        <button className="icon menu-toggle" onClick={() => setSidebarOpen((value) => !value)} aria-label="Меню">{sidebarOpen ? <PanelLeftClose /> : <Menu />}</button>
        <div className="avatar">DC</div>
        <div><h2>Комната: {roomId}</h2><p>{otherTyping ? `${otherTyping} печатает…` : uploading ? 'Загрузка файла…' : 'Realtime-чат, файлы, голосовые и уведомления'}</p></div>
      </header>
      <div className="call-panel">
        <audio ref={remoteAudioRef} autoPlay playsInline />
        {call?.status === 'ringing' && call.callerUid !== me && <span><PhoneCall size={16} /> Входящий звонок от {call.callerName || 'собеседника'}</span>}
        {callState === 'calling' && <span><Phone size={16} /> Исходящий звонок…</span>}
        {callState === 'active' && <span><PhoneCall size={16} /> Звонок активен</span>}
        <div className="call-actions">
          {callState === 'idle' && (!call || call.status === 'ended') && <button onClick={startCall} type="button"><Phone size={16} /> Позвонить</button>}
          {call?.status === 'ringing' && call.callerUid !== me && callState === 'idle' && <button onClick={answerCall} type="button"><PhoneCall size={16} /> Ответить</button>}
          {(callState === 'calling' || callState === 'active' || call?.status === 'ringing') && <button className="danger" onClick={hangUpCall} type="button"><PhoneOff size={16} /> Сброс</button>}
        </div>
      </div>
      <div className="messages">
        {messages.map((message) => {
          const mine = message.uid === me;
          return <article className={`bubble ${mine ? 'mine' : ''}`} key={message.id}>
            <div className="bubble-top"><strong>{message.authorName}</strong><span>{timeLabel(message.createdAt)}</span></div>
            {message.type === 'voice' && <div className="attachment voice"><Mic size={18} /><audio controls src={message.fileUrl} /></div>}
            {message.type === 'file' && <a className="attachment file" href={message.fileUrl} target="_blank" rel="noreferrer"><FileText size={20} /><span><strong>{message.fileName}</strong><small>{formatSize(message.fileSize)}</small></span><Download size={18} /></a>}
            {message.type !== 'voice' && message.type !== 'file' && <p>{message.text}</p>}
            <div className="bubble-actions"><CheckCheck size={15} />{mine && <button aria-label="Удалить" onClick={() => deleteMessage(cloud.db, roomId, message.id)}><Trash2 size={14} /></button>}</div>
          </article>;
        })}
        <div ref={bottomRef} />
      </div>
      <form className="composer" onSubmit={handleSend}>
        <input ref={fileInputRef} type="file" className="hidden-input" onChange={handleFileSelect} />
        <button type="button" aria-label="Вложение" onClick={() => fileInputRef.current?.click()} disabled={uploading}><Paperclip /></button>
        <button type="button" className={recording ? 'recording' : ''} aria-label="Голос" onClick={recording ? stopRecording : startRecording} disabled={uploading}>{recording ? <Square /> : <Mic />}</button>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={recording ? 'Записываем голос…' : 'Напишите сообщение…'} />
        <button type="submit" disabled={uploading || !text.trim()}><Send /></button>
      </form>
    </section>
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
