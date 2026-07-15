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

## Ошибка `Firebase: Error (auth/configuration-not-found)`

Эта ошибка означает, что для проекта из вставленного Firebase config не настроен Firebase Authentication или включён не тот способ входа.

Проверьте по шагам:

1. Откройте Firebase Console и выберите тот же проект, из которого скопирован config.
2. Перейдите в **Authentication → Sign-in method**.
3. Включите провайдер **Anonymous** и сохраните изменения.
4. Убедитесь, что в DuoChat вставлен config именно от этого проекта: **Project settings → Your apps → Web app → Config**.
5. Если config был изменён, нажмите в DuoChat **Сменить Firebase** или очистите localStorage браузера и вставьте config заново.

## Телефон пишет, что `localhost` недоступен

`localhost` на телефоне означает сам телефон, а не компьютер, где запущен DuoChat. Чтобы открыть локальный dev-сервер с телефона:

1. Подключите телефон и компьютер к одной Wi-Fi сети.
2. На компьютере запустите приложение: `npm run dev`.
3. Найдите в терминале строку Vite **Network**, например `http://192.168.1.34:5173/`.
4. Откройте на телефоне именно Network-адрес, а не `http://localhost:5173/`.
5. Если адрес не открывается, проверьте firewall/антивирус и разрешите входящие подключения к порту `5173`.

Для доступа не только из домашней сети лучше задеплоить сайт на Vercel, Netlify или Firebase Hosting.

## Деплой на Firebase Hosting

Firebase Hosting подходит для этого проекта, потому что DuoChat собирается в статические файлы Vite в папку `dist`. В репозитории уже есть `firebase.json`, где `public` указывает на `dist`, а все маршруты переписываются на `/index.html` для SPA.

### 1. Запустите Firebase CLI без глобальной установки

На macOS часто нет прав на установку глобальных npm-пакетов в `/usr/local/lib/node_modules`. Поэтому самый простой вариант — не ставить Firebase CLI глобально, а запускать его через `npx`:

```bash
npx firebase-tools --version
```

Если команда вывела версию Firebase CLI, можно использовать `npx firebase-tools` вместо команды `firebase` во всех шагах ниже.

### 2. Войдите в Firebase

```bash
npx firebase-tools login
```

Откроется браузер — войдите в тот Google-аккаунт, где создан Firebase-проект DuoChat.

### 3. Свяжите папку проекта с Firebase-проектом

Находясь в корне проекта, выполните:

```bash
npx firebase-tools use --add
```

Выберите свой Firebase-проект и задайте alias, например `default`.

Если команда просит сначала инициализировать Hosting, можно выполнить:

```bash
npx firebase-tools init hosting
```

Ответы для DuoChat:

- **Use an existing project** — выберите ваш Firebase-проект.
- **What do you want to use as your public directory?** — введите `dist`.
- **Configure as a single-page app?** — выберите `Yes`.
- **Set up automatic builds and deploys with GitHub?** — можно выбрать `No`.
- **Would you like to install agent skills for Firebase?** — выберите `No`, это не нужно для деплоя DuoChat.
- **File dist/index.html already exists. Overwrite?** — выберите `No`, если такой вопрос появится после сборки.

### 4. Соберите сайт

```bash
npm run build
```

После этого Vite создаст папку `dist`.

### 5. Опубликуйте сайт

```bash
npx firebase-tools deploy --only hosting
```

После успешного деплоя Firebase покажет публичные ссылки вида:

```text
https://PROJECT_ID.web.app
https://PROJECT_ID.firebaseapp.com
```

Открывайте эту ссылку на телефоне или отправляйте второму человеку. На опубликованном сайте уже не нужен `localhost`.

### 6. Если после деплоя чат не подключается

Проверьте в Firebase Console:

1. **Authentication → Sign-in method → Anonymous** включён.
2. **Firestore Database** создана.
3. Firestore Rules разрешают чтение и запись для `request.auth != null`.
4. В форму DuoChat вставлен config именно от этого же Firebase-проекта.


## Ошибка `npm error code EACCES` при `npm install -g firebase-tools`

Эта ошибка означает, что текущий пользователь не может писать в системную папку глобальных npm-пакетов, например `/usr/local/lib/node_modules`. На macOS это частая ситуация.

Самое простое решение для DuoChat — не устанавливать Firebase CLI глобально. Используйте `npx`:

```bash
npx firebase-tools login
npx firebase-tools use --add
npm run build
npx firebase-tools deploy --only hosting
```

Не рекомендуется запускать `sudo npm install -g firebase-tools`, если вы не уверены, что хотите менять системные права npm.

Если всё-таки хотите глобальную установку без `sudo`, настройте отдельную папку для глобальных npm-пакетов в домашней директории и добавьте её в `PATH`, но для деплоя DuoChat это не обязательно.

## Как обновить уже опубликованную версию сайта

Если Firebase Hosting уже настроен и сайт опубликован, не нужно создавать новый Firebase-проект и заново настраивать Authentication/Firestore. Для обновления текущего сайта используйте тот же проект и тот же Hosting site.

Обычный сценарий обновления:

```bash
npm install
npm run build
npx firebase-tools deploy --only hosting
```

Firebase Hosting заменит файлы сайта на новую сборку из папки `dist`, а домен останется тем же: `https://PROJECT_ID.web.app` и `https://PROJECT_ID.firebaseapp.com`.

Проверить, к какому проекту привязана папка, можно командой:

```bash
npx firebase-tools use
```

Если папка не привязана к нужному проекту, выберите существующий проект заново:

```bash
npx firebase-tools use --add
```

Важно: повторно выполнять `firebase init hosting` обычно не нужно. Эта команда нужна только для первичной настройки Hosting или если `firebase.json` был удалён/сломался.

## Новые функции: файлы, голосовые, уведомления

DuoChat теперь поддерживает отправку файлов с компьютера или телефона, запись голосовых сообщений через микрофон и браузерные уведомления о новых входящих сообщениях.

Для файлов и голосовых нужно включить **Firebase Storage** в том же Firebase-проекте. Для быстрого теста можно использовать Storage Rules:

```js
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /duoRooms/{roomId}/{allPaths=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

Уведомления включаются кнопкой **Уведомления** в боковом меню. Браузер сам попросит разрешение. На iPhone/iPad push-уведомления в браузере работают только при соблюдении ограничений iOS и установленном/добавленном на экран сайте; если браузер не поддерживает Notifications API, DuoChat покажет сообщение об этом.


## Онлайн-аудиозвонки

DuoChat поддерживает простой аудиозвонок между двумя собеседниками в одной комнате. Звонок использует WebRTC, а Firebase Firestore хранит offer/answer и ICE-кандидаты для соединения. Для звонков нужен доступ к микрофону и браузер с поддержкой `RTCPeerConnection`.

Как пользоваться:

1. Оба собеседника открывают одну комнату.
2. Один нажимает **Позвонить**.
3. У второго появляется входящий звонок — нужно нажать **Ответить**.
4. Для завершения нажмите **Сброс**.

Если звонок не соединяется в некоторых мобильных сетях, это ограничение WebRTC/STUN/NAT. Для более надёжных звонков в продакшене обычно добавляют TURN-сервер.

Если голосовое сообщение записывается, но не отправляется, почти всегда проблема в Firebase Storage: включите Storage в Firebase Console и проверьте Storage Rules из раздела выше.
