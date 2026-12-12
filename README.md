# ExamBook — protected e-book app

Two parts:

- `server/` is a Node.js + MongoDB API. It handles login, keeps **one active phone per account**, and serves book content one section at a time to signed-in users who have access.
- `app/` is a React Native (Expo) app. It has login, a library, a table of contents and a reader. It **blocks screenshots and screen recording**, adds a watermark, and keeps an **encrypted** offline copy of books for a limited time.

## How the protections work

| Requirement | How it is done |
|---|---|
| Read only inside the app | Text can't be selected or copied, and there is no export. Sections the student opens (or downloads with **Download for offline**) are saved on the phone **encrypted** with XChaCha20-Poly1305; the key is random per install and kept in the Android Keystore / iOS Keychain, and file names are hashed so nothing on disk names a book or chapter. Server responses still carry `Cache-Control: no-store`. |
| Offline limit | Saved books open without internet only for `OFFLINE_DAYS` (default 7) after the app last reached the server; after that the student must go online once. The saved copy is **wiped** on logout, when the account signs in on another phone, when another account logs in, and per book when access is removed. |
| One login at a time | Each login creates a new session id, saved on the user record and inside the token. Every request checks that the token's session is still the active one. When the account logs in on phone B, phone A gets `SESSION_REPLACED` on its next request (it checks on opening, on returning to the app and every 60 s) and is signed out with a message. |
| No screenshots | **Android:** `FLAG_SECURE`, so screenshots and recordings come out black and the recent-apps preview is blank. **iOS:** `expo-screen-capture` prevents capture where the iOS/Expo version supports it, and every screenshot is otherwise *detected* and reported to the server (`GET /admin/screenshot-events`). A cover screen hides the page in the app switcher. |
| Deterrence | Every page has a faint watermark with the reader's email, so a photo taken with another phone shows whose account leaked it. |

**What no app can stop:** someone with a rooted phone and real skill could, in principle, read the offline key from memory and decrypt saved books — set `OFFLINE_DAYS=0` if you'd rather never store books on the phone. Also someone photographing the screen with a second phone, and rooted or jailbroken phones that disable `FLAG_SECURE`. The watermark and the screenshot log are there for those cases.

## 1. Run the server

Requirements: Node 18+ and a MongoDB database. MongoDB Atlas has a free tier.

```bash
cd server
cp .env.example .env          # set MONGODB_URI and a long random JWT_SECRET
npm install
npm run create-admin -- you@example.com "YourStrongPassword"
npm start                     # → E-book API listening on port 4000
```

Check that it's working:

```bash
npm run health                                  # local server
npm run health -- https://api.yourdomain.com    # a deployed server
```

Or open `http://localhost:4000/health` in a browser. It returns `200` with the version, uptime and database ping, or `503` if MongoDB can't be reached. Uptime monitors (UptimeRobot, Render health checks) can use the same URL.

Deploy it to any Node host (Render, Railway, a VPS behind Nginx) with **HTTPS**. The app must talk to the server over https.

## 2. Load a book

1. In the Assam GK doc, export each tab as Markdown.
2. Save the files in `server/content/assam-gk/` with ordering prefixes:
   ```
   00-front-matter.md
   01-chapter-1-sources-and-early-assam.md
   02-chapter-2-ancient-assam.md
   90-test-paper-1.md … 94-test-paper-5.md
   ```
   File names containing `front` show under *Front matter*, names containing `test` or `mock` under *Test papers*, and the rest under *Chapters*. Each section's title is the first `# ` heading in its file.
3. Run `npm run import-book -- content/assam-gk`. Run it again whenever you update a chapter; it replaces that book's sections.
   To import or re-sync every book in `content/` at once, run `npm run import-all`. It checks every folder first and writes nothing if any of them has a problem.

`book.json` in the same folder holds the title, subtitle and edition.

## 3. Create student accounts

Accounts are created by you, not by students (set `ALLOW_SIGNUP=true` to change that).

The quickest way is from the `server` folder (on the machine whose `.env` points at your database):

```bash
npm run add-student -- student@example.com "Pass12345" --all --name "Rahul Das"   # every published book
npm run add-student -- student@example.com "Pass12345" assam-gk general-english   # chosen books
npm run add-student -- student@example.com "Pass12345"                            # no books yet
```

The password needs 8+ characters. Book slugs are listed by `npm run grant-books -- --list`.

Or use the API from anywhere. First log in as admin to get a token:

```bash
TOKEN=$(curl -s -X POST https://api.your-domain.com/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"YourStrongPassword","deviceId":"admin-cli"}' | jq -r .token)

# create a student with access to Book 1
curl -X POST https://api.your-domain.com/admin/users -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Student","email":"student@example.com","password":"Pass12345","books":["assam-gk"]}'
```

  ```bash
TOKEN=$(curl -s -X POST http://localhost:4000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@admin.com","password":"admin@123","deviceId":"admin-cli"}' | jq -r .token)

# create a student with access to Book 1
curl -X POST http://localhost:4000/admin/users -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Student","email":"student@admin.com","password":"admin@123","books":["assam-gk"]}'
```

### Give a student access to more books

Importing a book does not give anyone access to it. From the `server/` folder:

```bash
npm run grant-books -- --list                                         # all books, and who can read what
npm run grant-books -- student@example.com general-english social-studies
npm run grant-books -- student@example.com --all                      # every published book
```

It only adds books; the ones a student already has are kept.

# 1. log in as admin and copy the token (same as README step 3)
# 2. find the student's user id
curl -s http://localhost:4000/admin/users -H "Authorization: Bearer <ADMIN_TOKEN>"

# 3. give the student all six books
curl -X PATCH http://localhost:4000/admin/users/<STUDENT_ID> \
  -H "Authorization: Bearer <ADMIN_TOKEN>" -H "Content-Type: application/json" \
  -d '{"books":["assam-gk","general-english","general-knowledge","general-mathematics","logical-reasoning","social-studies"]}'


Logging in from the command line as admin also counts as the admin's one session. That is fine, because the admin doesn't need the app open at the same time.

Other admin endpoints:

| Endpoint | Use |
|---|---|
| `GET /admin/users` | List users and the phone each one is signed in on |
| `PATCH /admin/users/:id` | Change `books`, set `disabled`, or reset `password` (both disabling and a password reset sign the user out) |
| `POST /admin/users/:id/reset-session` | Sign a user out everywhere, e.g. after a lost phone |
| `GET /admin/screenshot-events` | Screenshot attempts detected, with the user, book and section |

## 4. Run and build the app

```bash
cd app
npm install
npx expo install --fix        # aligns package versions with your Expo SDK
```

Set your server address in `app.json` → `expo.extra.apiUrl`, and change the `package` / `bundleIdentifier` to your own.

Screenshot blocking needs a real build, not Expo Go:

```bash
npx expo run:android          # on a connected phone or emulator
# or build for the stores
npm install -g eas-cli && eas build -p android   # and -p ios
```

**Test checklist**

- Log in on phone A, then on phone B with the same account. Phone A shows "Signed out … another phone" within a minute, or immediately when it's reopened.
- Try a screenshot on Android: you get a black image or a "can't take screenshot" message.
- On iOS, take a screenshot, then check `GET /admin/screenshot-events`.
- Open a book and tap **Download**, then turn off the internet: the library, contents and chapters still open, with an "Offline" banner. Sections never opened or downloaded show "Can't reach the server".
- Log out (or sign in on another phone): the saved copies are deleted.

## 5. Admin panel (website)

The server hosts an admin website at **`/panel/`**, for example `http://72.62.75.203:4000/panel/`. Build it once, and again after updating the code:

```bash
cd server
npm run build-panel      # installs and builds ../admin into admin/dist
npm start                # restart so the server picks it up
```

Sign in with an admin account (`npm run create-admin`). The panel has its own session, so it doesn't sign you out of the app on your phone.

| Page | What you can do |
|---|---|
| Dashboard | Students, active today/this week, time in the app, open queries, 14-day charts, latest activity |
| Students | Search; add a student (random password + copyable login details); per student: books, name, password reset, sign out of phone, disable, delete, time per day, most-read chapters, test results, activity, queries, send a notification |
| Books & questions | Create books, publish/hide, edit details; per book: upload `.md` files, add/edit/delete/reorder chapters and test papers in a Markdown editor with live preview, **+ Insert question** template, and a checker that counts questions and finds missing answer-key entries |
| Queries | Messages students send from the app (Profile → Help & feedback). Reply (the student gets a notification), close or re-open |
| Activity | Every login, logout, app session, reading time per chapter, test submission, query and screenshot attempt; filter by student or type |
| Notifications | Send to all students or chosen ones; see how many have read each one; delete |

Edits made in the panel change the section's version, so phones download the new text on their next sync.

To work on the panel itself: `cd admin && npm run dev` (opens on http://localhost:5173/panel/ and uses the server on port 4000).

**Time in the app** is measured on the phone while the app is in the foreground (and per open chapter), saved in an encrypted queue, and uploaded every 2 minutes, so time spent offline arrives later. Day boundaries use `ADMIN_TZ` (default `Asia/Kolkata`).

## 6. Website, registration and payments

The server also hosts the public website at `/`: the landing page, the registration form with **Razorpay** payment, and the policy pages Razorpay asks for (`/terms`, `/privacy`, `/refund`, `/delivery`, `/contact`). Numbers on the page (questions, chapters, tests, questions per exam) come live from the published books.

**Flow:** the student fills the form, then pays ₹`PRICE_INR` in Razorpay Checkout. The payment is verified on the server and shows up in the admin panel under **Registrations → Send login**. There you create the account (random password, all books ticked) and send the login with one click on WhatsApp or email, which includes the Play Store link. Then mark it sent.

**Set up:** everything is in the admin panel under **Settings**, and changes apply immediately with no restart. Values in `server/.env` (see `.env.example`) are only the defaults; a value marked "from .env" hasn't been changed in the panel.

1. **Website, price & contact:** site name, website address, price, login delivery hours, Play Store link, support email, WhatsApp number, business name and address. The policy pages and footer use these, and Razorpay checks them.
2. **Razorpay keys:** Razorpay dashboard → API Keys. Paste the Key ID and Key Secret, click **Test keys**, then save. Start with **test mode** keys (`rzp_test_…`); the page shows which mode is active.
3. **Webhook:** copy the webhook URL shown on the Settings page into Razorpay → Webhooks, with the events `payment.captured`, `order.paid` and `payment.failed` and a secret of your choice, and enter the same secret in Settings.
4. Without keys, the form shows "Online payment opens soon" with your WhatsApp number.
5. Read the policy pages (`landing/pages/*.html`) and adjust them to your business before switching to live keys.

**Email (Settings → Email):** turn on **Send emails**, enter the addresses that should get "new registration" alerts, and fill in your SMTP server. The **Quick fill** buttons cover Gmail, Zoho, Hostinger, Outlook and Brevo; for Gmail, use an App Password. **Send test email** checks the settings before you save. When a payment is confirmed:

- the student gets a receipt ("payment received, login within X hours"), and
- every alert address gets the student's details and a link to Registrations.

Each is sent once, even when Razorpay's webhook and the browser both report the payment. In Registrations, **Send by email** sends the login details (with the Play Store link) from the server, and each registration shows which emails went out, or why one failed.

Secrets (Razorpay secrets, SMTP password) are stored encrypted with a key derived from `JWT_SECRET`. If you ever change `JWT_SECRET`, enter them again.

**Domain (exambook.frontwebtech.com):** add a DNS **A record** for `exambook` pointing to your server's IP, then put Nginx in front of the Node server with a free Let's Encrypt certificate:

```nginx
server {
  server_name exambook.frontwebtech.com;
  location / { proxy_pass http://127.0.0.1:4000; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; }
}
```

```bash
sudo certbot --nginx -d exambook.frontwebtech.com
```

After that, set the app's `apiUrl` to `https://exambook.frontwebtech.com`, remove `usesCleartextTraffic` from `app.json`, and rebuild the APK. The admin panel is at `https://exambook.frontwebtech.com/panel/`.

To edit the website, change `landing/index.html`, `landing/site/styles.css`, `landing/site/app.js` and `landing/pages/*.html`, then restart the server.

## Files

```
server/
  src/index.js              Express app
  src/config.js             env settings
  src/models/User.js        user + activeSession
  src/models/Book.js        Book, Section, ScreenshotEvent
  src/middleware/auth.js    token + single-session check
  src/routes/auth.js        login, me, logout (+ optional signup)
  src/routes/books.js       library, contents, section, screenshot report
  src/routes/admin/         admin panel API: stats, users, content, queries, activity, notifications
  src/routes/activity.js    app usage uploads
  src/routes/queries.js     student help & feedback
  src/routes/notifications.js  student inbox
  src/models/Activity.js    activity log
  src/models/Query.js       help conversations
  src/models/Notification.js   notifications + who read them
  src/routes/progress.js    test-paper answers & scores, profile
  src/lib/testKey.js        grades test papers from their own answer key
  src/models/TestAttempt.js saved answers (in progress) and submitted results
  scripts/create-admin.js
  scripts/import-book.js
  scripts/grant-books.js    give a student access to books
  content/assam-gk/book.json
app/
  App.js                    navigation, screen protection, privacy cover
  src/api.js                fetch wrapper, signs out on 401
  src/auth/AuthContext.js   login state, 60 s session check
  src/device.js             per-install device id
  src/security.js           capture blocking + screenshot reporting
  src/components/           Watermark, PrivacyCover
  src/screens/              Login, Library, Book, Reader, Profile, Notifications, Help, Query
  src/activity.js           time-in-app and reading-time tracking
admin/                      admin website (React + Vite), served by the server at /panel/
landing/                    public website: landing page, policy pages (served at /)
```

npm run apk 

use ebook_db
db.createUser({user: "ebookuser", pwd: "EbookStrongPassword456", roles: [{role: "readWrite", db: "ebook_db"}]})
mongosh -u ebookuser -p --authenticationDatabase ebook_db
password: EbookStrongPassword456
adb reverse tcp:4000 tcp:4000 

http://72.62.75.203:4000
"apiUrl": "https://exambook.frontwebtech.com"
## Community chat

Students get a **Chat** tab in the app's bottom menu (Books · Chat · Help · Profile): one live chat for everyone. They can post messages, tap **❓ Doubt** to ask a question, send a photo (camera or gallery), reply to any message (replies to a doubt count as answers), and react with 👍 ❤️ 😂 😮 🙏 ✅. Long-press a message to react, reply, report or delete it. Names are shown, emails never; a student without a name shows as "Student 1A2B". Admins signed in on the app post with a **TEAM** badge and can remove any message.

- Live updates use **Socket.IO** on the same port as the API. Photos are saved in `server/uploads/chat/` (keep this folder in your backups; it is not in git) and are only served to signed-in users.
- **Profile pictures**: students set one from **Profile** (tap the picture). The app crops it to a square and shrinks it to 256×256 JPEG (about 15–30 KB) before uploading; the server refuses anything over 150 KB. Pictures are saved in `server/uploads/avatars/` (back this folder up too), shown next to chat messages, and cached on the phone. Admins can remove a picture from **Community chat**.
- Limits: 2,000 characters a message, 1 message a second and 20 a minute per student, photos up to 4 MB (the app shrinks them to about 1200px first).
- **Admin panel → Community chat**: latest and reported messages, **Remove**, **Keep** (clear reports), and **Mute** / **Unmute** (a muted student can read but not post).

If the server is behind **Nginx**, pass WebSockets through and allow photo uploads:

```nginx
location /socket.io/ {
    proxy_pass http://127.0.0.1:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 120s;
}
client_max_body_size 8m;   # in the server block, for chat photo uploads
```


mongod --config /opt/homebrew/etc/mongod.conf