import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';

const STORAGE_KEY = 'duochat.firebaseConfig';

export function getFirebaseErrorHint(error) {
  if (error?.code === 'auth/configuration-not-found') {
    return 'Firebase Authentication не настроен для этого проекта. Откройте Firebase Console → Authentication → Sign-in method и включите Anonymous. Также проверьте, что config вставлен именно от этого Firebase-проекта.';
  }

  if (error?.code === 'auth/invalid-api-key' || error?.code === 'auth/api-key-not-valid.-please-pass-a-valid-api-key.') {
    return 'Похоже, apiKey вставлен неверно. Скопируйте Firebase config заново из Project settings → Your apps → Web app → Config.';
  }

  if (error?.code === 'permission-denied') {
    return 'Firestore или Storage отклонил запрос. Проверьте, что база Firestore создана, Storage включён, а Rules разрешают read/write для request.auth != null.';
  }

  if (error?.code === 'storage/unauthorized') {
    return 'Firebase Storage отклонил загрузку. Включите Storage и настройте Storage Rules для авторизованных пользователей.';
  }

  return error?.message || 'Неизвестная ошибка Firebase';
}

export function getSavedFirebaseConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveFirebaseConfig(config) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export function clearFirebaseConfig() {
  localStorage.removeItem(STORAGE_KEY);
}

export async function connectFirebase(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const storage = getStorage(app);

  await new Promise((resolve, reject) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        unsubscribe();
        resolve(user);
      }
    }, reject);
    signInAnonymously(auth).catch(reject);
  });

  return { app, auth, db, storage };
}

export function subscribeToRoom(db, roomId, onMessages, onError) {
  const messagesQuery = query(
    collection(db, 'duoRooms', roomId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(200),
  );

  return onSnapshot(messagesQuery, (snapshot) => {
    onMessages(snapshot.docs.map((messageDoc) => ({ id: messageDoc.id, ...messageDoc.data() })));
  }, onError);
}

export function sendMessage(db, roomId, message) {
  return addDoc(collection(db, 'duoRooms', roomId, 'messages'), {
    type: 'text',
    ...message,
    createdAt: serverTimestamp(),
  });
}

export async function uploadChatFile(storage, roomId, file, folder = 'files') {
  const safeName = file.name.replace(/[^a-z0-9а-яё._-]+/gi, '-');
  const path = `duoRooms/${roomId}/${folder}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
  const fileRef = ref(storage, path);
  await uploadBytes(fileRef, file, { contentType: file.type || 'application/octet-stream' });
  const url = await getDownloadURL(fileRef);
  return { url, path };
}

export function setTyping(db, roomId, uid, payload) {
  return setDoc(doc(db, 'duoRooms', roomId, 'typing', uid), {
    ...payload,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export function subscribeTyping(db, roomId, onTyping) {
  return onSnapshot(collection(db, 'duoRooms', roomId, 'typing'), (snapshot) => {
    onTyping(snapshot.docs.map((typingDoc) => ({ id: typingDoc.id, ...typingDoc.data() })));
  });
}

export function deleteMessage(db, roomId, messageId) {
  return deleteDoc(doc(db, 'duoRooms', roomId, 'messages', messageId));
}


export function getCallDoc(db, roomId) {
  return doc(db, 'duoRooms', roomId, 'call', 'current');
}

export function subscribeCall(db, roomId, onCall) {
  return onSnapshot(getCallDoc(db, roomId), (snapshot) => {
    onCall(snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null);
  });
}

export function createCallOffer(db, roomId, payload) {
  return setDoc(getCallDoc(db, roomId), {
    ...payload,
    status: 'ringing',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export function setCallAnswer(db, roomId, payload) {
  return setDoc(getCallDoc(db, roomId), {
    ...payload,
    status: 'active',
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export function endCall(db, roomId, uid) {
  return setDoc(getCallDoc(db, roomId), {
    status: 'ended',
    endedBy: uid,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export function addCallCandidate(db, roomId, side, candidate) {
  return addDoc(collection(db, 'duoRooms', roomId, 'call', 'current', side), {
    candidate,
    createdAt: serverTimestamp(),
  });
}

export function subscribeCallCandidates(db, roomId, side, onCandidate) {
  return onSnapshot(collection(db, 'duoRooms', roomId, 'call', 'current', side), (snapshot) => {
    snapshot.docChanges().forEach((change) => {
      if (change.type === 'added') onCandidate(change.doc.data().candidate);
    });
  });
}
