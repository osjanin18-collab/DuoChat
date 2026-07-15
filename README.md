# DuoChat

DuoChat — браузерный мессенджер для двух человек в стиле Telegram. Приложение работает на бесплатном Spark-тарифе Firebase: использует Anonymous Authentication и Cloud Firestore для realtime-сообщений.

## Запуск локально

```bash
npm install
npm run dev
```

## Настройка бесплатного облака

1. Создайте проект на https://console.firebase.google.com/.
2. Добавьте Web App и скопируйте Firebase config.
3. Включите **Authentication → Sign-in method → Anonymous**.
4. Создайте **Firestore Database**.
5. Для быстрого теста можно использовать правила ниже, а для публичного продакшена их нужно ужесточить:

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /duoRooms/{roomId}/{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

После запуска вставьте config в стартовую форму, придумайте имя и код комнаты. Второй человек должен открыть приложение с тем же Firebase config и тем же кодом комнаты.
