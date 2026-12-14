# AI  Powered  Evangadi Forum

A question-and-answer forum for software learners, with AI assistance. Learners ask
questions, answer each other, search past discussions by keyword or by meaning, and ask
questions about their own PDF documents. Moderators and administrators keep the content safe.

## Contents

- [Overview](#overview)
- [Features](#features)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Testing](#testing)
- [API reference](#api-reference)
- [How the main features behave](#how-the-main-features-behave)
- [Deployment](#deployment)
- [Limitations and incomplete work](#limitations-and-incomplete-work)
- [Further documentation](#further-documentation)

## Overview

In a learning community, good answers are easy to lose: the same question is asked again,
problems are described incompletely, and study material is scattered across files. Evangadi
Forum addresses this with a searchable forum, optional AI help while writing questions and
answers, and a private document library that answers questions from a learner's own PDFs.

The application is a React single-page app that talks to an Express REST API backed by MySQL.
AI features use Google Gemini, and account emails are sent through Brevo.

## Features

**Accounts**

- Registration and sign-in with email and password; the email address must be verified first.
- Password reset by email, which also ends all existing sessions.
- Profile page: name, short bio and profile picture.
- Three roles (`user`, `moderator`, `admin`) and three account states (active, suspended, banned).

**Questions and answers**

- Post questions with Markdown and code; answer other people's questions.
- Edit and delete your own questions and answers.
- Home feed, "Your Topics" (your own questions), keyword search and pagination.
- AI search by meaning, and related questions on each question page.

**AI assistance**

- *Draft Coach:* suggestions to improve a question before posting.
- *Answer Fit:* a rating of how well an answer draft addresses the question (guidance, not grading).
- *Chatbot:* a programming assistant available on every page of the signed-in area, with saved
  conversations.

**Knowledge Base (documents)**

- Private PDF library with upload, preview and deletion.
- Search by meaning inside one document or across several.
- AI answers based on the selected documents, with page citations that open the PDF at that page.

**Translation**

- Translate the whole site, or a single question or answer, into Amharic, Afaan Oromo or English.

**Moderation and administration**

- Report a question or an answer.
- Review reports, hide, restore or delete content, and read the audit log.
- Administrators also manage users, roles and account states, see all uploaded documents in a
  list, and can permanently delete content.

## Technology stack

| Area | Technology |
|---|---|
| Frontend | React 19, React Router 7, Vite 8, CSS Modules |
| Frontend libraries | Axios, React Markdown, Framer Motion, Lucide icons |
| Backend | Node.js (ES modules), Express 5 |
| Database | MySQL, through `mysql2` |
| Security | `jsonwebtoken` (JWT), `bcryptjs`, `express-validator`, CORS allow-list |
| Files | `multer` for uploads, `pdf-parse` for PDF text |
| AI | Google Gemini through `@google/genai` (text generation and embeddings) |
| Email | Brevo transactional email API |
| Testing and quality | Node's built-in test runner, ESLint |

## Architecture

```text
 Browser (React + Vite)
   pages -> services -> Axios client (adds the JWT)
          |
          |  HTTPS, JSON
          v
 Express API  (/api, /health, /uploads/avatars)
   route -> authentication -> validation -> controller -> service
          |                      |                      |
          v                      v                      v
       MySQL              Google Gemini              Brevo
  (data, embeddings)    (text, embeddings)          (email)

 Files on the server: uploads/rag (private PDFs), uploads/avatars (public pictures)
```

- **Authentication.** Login returns a JWT, which the frontend keeps in local storage and sends
  as `Authorization: Bearer <token>`. On each protected request the server also checks the
  database, so a ban, suspension or password reset takes effect immediately.
- **AI search.** Gemini turns text into a 768-number *embedding*. Embeddings are stored as JSON
  in MySQL and compared with cosine similarity in the Node process. No separate vector
  database is used.
- **Secrets.** Only the backend holds the Gemini, Brevo, database and JWT secrets.

## Project structure

```text
.
├── backend/
│   ├── index.js              # Server start-up
│   ├── db/
│   │   ├── config.js         # MySQL connection pool
│   │   ├── schema.sql        # Schema for a new database
│   │   ├── migrations/       # Updates for an existing database
│   │   ├── backfill-question-embeddings.js
│   │   └── backfill-file-hashes.js
│   ├── src/
│   │   ├── api/              # auth, question, answer, rag, chat, translation,
│   │   │                     # report, admin, profile, and routes.js
│   │   ├── middleware/       # authentication, validation, rate limits, errors
│   │   └── utils/            # email, CORS, pagination, error classes
│   ├── test/                 # Automated tests
│   └── test-support/         # In-memory database and fake Gemini/Brevo servers
├── frontend/
│   ├── index.html
│   ├── .htaccess             # Apache/LiteSpeed rules for deployment
│   ├── src/
│   │   ├── App.jsx           # Routes
│   │   ├── pages/            # One folder per screen
│   │   ├── components/       # Layout, navigation, translator, document tools
│   │   ├── contexts/         # AuthContext
│   │   ├── services/         # API calls
│   │   ├── lib/              # Small shared helpers
│   │   └── styles/
│   ├── test/                 # Automated tests
│   └── ui-designs/           # Reference screenshots and diagrams
└── docs/
    └── MULTI_DOCUMENT_RAG.md
```

### Frontend routes

| Route | Access | Screen |
|---|---|---|
| `/` | Public | Landing page |
| `/auth` | Public | Register and sign in |
| `/verify-email`, `/reset-password` | Public | Opened from the emailed links |
| `/forgot-password` | Public | Ask for a reset link |
| `/dashboard` | Signed in | Question feed and search |
| `/my-questions` | Signed in | Your own questions |
| `/questions/ask` | Signed in | New question, with Draft Coach |
| `/question/:questionHash` | Signed in | Question, answers, related questions |
| `/rag-documents` | Signed in | Knowledge Base |
| `/profile` | Signed in | Profile |
| `/admin` | Moderator or admin | Moderation and administration |
| `/chat` | Signed in | Redirects to `/dashboard`; the chatbot is a floating widget |

## Getting started

### Prerequisites

- **Node.js** 20.19 or later in the 20.x line, 22.13 or later in the 22.x line, or 24+
  (developed with Node.js 24).
- **npm**.
- **MySQL** (tested with 5.7.24).
- **A Google Gemini API key** for the AI features.
- **A Brevo API key and a verified sender address** for verification and reset emails.

Without a Gemini key the server still starts, but AI features do not work. Without Brevo,
registration works but no email is sent; see
[Create the first accounts](#4-create-the-first-accounts).

### 1. Install dependencies

There is no root package; install in each folder.

```bash
cd backend
npm install

cd ../frontend
npm install
```

### 2. Set up the database

**New database.** `schema.sql` does not create the database itself, so create it first. Run
these from the project root in a terminal that supports `<` (Git Bash, macOS, Linux, or
Windows Command Prompt, not PowerShell):

```bash
mysql -u <user> -p -e "CREATE DATABASE evangadi_forum CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u <user> -p evangadi_forum < backend/db/schema.sql
```

> **Warning:** `schema.sql` **drops and recreates** its tables. Never run it against a database
> that holds data you want to keep.

The schema creates two triggers, so the MySQL user needs the `TRIGGER` privilege. If binary
logging is on, MySQL may also require `SUPER` or `log_bin_trust_function_creators = 1`.

A new database needs no migrations.

Without the `mysql` command, create the database and import `schema.sql` in phpMyAdmin or
MySQL Workbench instead.

**Existing database.** Take a backup, then apply only the updates you are missing, in the
order below. See [backend/db/migrations/README.md](backend/db/migrations/README.md) for details.

Before you start:

- `003` replaces `001` and `002`. Do not run it on a database that already has those changes;
  it stops with "duplicate column" errors.
- No migration creates the three document tables, and `005` needs them. If they are missing,
  first run their `CREATE TABLE` statements from section 5 of `schema.sql`.
- There is no `008` file in the repository. The migrations README still mentions it; skip it.

| Migration | Adds |
|---|---|
| `003_team_database_update.sql` | Roles, account states, moderation columns, audit log and reports |
| `004_soft_delete_content.sql` | Soft delete for questions and answers |
| `005_document_file_hash.sql` | Duplicate PDF detection |
| `006_chatbot.sql` | Chatbot tables |
| `007_email_verification_password_reset.sql` | Email verification and password reset |
| `009_admin_moderation_hardening.sql` | Report review workflow |
| `010_audit_append_only.sql` | Audit log protection (triggers) |
| `011_audit_actor_restrict.sql` | Stops the deletion of a user from removing their audit entries |
| `012_user_profile.sql` | Profile picture and bio |

### 3. Configure the environment

Copy the example files and fill in your own values. Never commit `.env` files.

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

**Backend (`backend/.env`): needed to start**

| Variable | Purpose |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASS`, `DB_NAME` | MySQL connection. `DB_PORT` defaults to `3306` (a local MAMP install often uses `8889`). |
| `JWT_SECRET` | Long random string that signs login tokens. |

**Backend: needed for features**

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | All AI features. |
| `BREVO_API_KEY`, `MAIL_FROM_EMAIL` | Sending email. |
| `FRONTEND_URL` | Email links, and the allowed browser origin. For local work: `http://localhost:5173`. |

**Backend: optional**

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3777` | API port |
| `NODE_ENV` | not set | Set to `production` on a live server |
| `CORS_ALLOWED_ORIGINS` | `FRONTEND_URL` | Comma-separated frontend addresses; `*` is refused |
| `TRUST_PROXY` | off | Set when the app runs behind a reverse proxy |
| `JWT_EXPIRES_IN` | `1d` | Login lifetime |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Embedding model |
| `GEMINI_TEXT_MODEL` | see note | Text model |
| `GEMINI_CHAT_MODEL` | `GEMINI_TEXT_MODEL` | Model for the chatbot only |
| `RECOMMEND_K`, `RECOMMEND_THRESHOLD` | `5`, `0.75` | AI search and related questions |
| `RAG_UPLOAD_DIR` | `uploads/rag` | Private PDF folder |
| `RAG_MAX_UPLOAD_MB`, `RAG_MAX_PDFS_PER_USER` | `10`, `20` | Upload limits |
| `RAG_CHUNK_CHARS`, `RAG_CHUNK_OVERLAP` | `1000`, `150` | How document text is split (the example file sets `900`, `120`) |
| `RAG_MAX_CHUNKS_PER_DOC`, `RAG_MIN_TEXT_CHARS` | `1000`, `50` | Document size and text requirements |
| `RAG_SEARCH_THRESHOLD` | `0.45` | Minimum similarity for document search |
| `AVATAR_UPLOAD_DIR` | `uploads/avatars` | Profile picture folder |
| `CHAT_RATE_LIMIT_MAX`, `CHAT_RATE_LIMIT_WINDOW_MS` | `20`, `600000` | Chat messages per user per window |
| `CHAT_AI_TIMEOUT_MS` | `45000` | Time limit for a chatbot answer |
| `TRANSLATION_RATE_LIMIT_MAX`, `TRANSLATION_RATE_LIMIT_WINDOW_MS` | `60`, `600000` | Translation requests per user per window |
| `MAIL_FROM_NAME`, `MAIL_TIMEOUT_MS`, `VERIFY_TOKEN_TTL_MIN`, `RESET_TOKEN_TTL_MIN`, `AUTH_RATE_LIMIT_*` | see `.env.example` | Email and account limits |

> **Note on `GEMINI_TEXT_MODEL`:** set it explicitly. When it is empty, features fall back to
> different built-in models (`gemini-3.5-flash-lite` for Draft Coach, Answer Fit and the
> chatbot; `gemini-3.8-flash` for translation and documents). The value in `.env.example` is a
> good starting point. Model availability and quota depend on your Google account.

**Frontend (`frontend/.env`)**

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:3777` | Address of the API. It is fixed at build time. |

### 4. Create the first accounts

1. Start the application (next step), register, and click the link in the verification email.
2. **Local development without Brevo:** verify the account by hand:

   ```sql
   UPDATE users SET email_verified_at = NOW() WHERE email = 'you@example.com';
   ```

3. **Make an administrator** (there is no screen for the first one), then sign out and in again:

   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
   ```

No demo or seed data is included.

### 5. Run the application

Start MySQL, then use two terminals.

```bash
cd backend
npm run dev      # restarts on code changes; use "npm start" to run without that
```

```bash
cd frontend
npm run dev
```

Open the address Vite prints (normally `http://localhost:5173`). Restart the backend after
changing `backend/.env`.

### Scripts

| Folder | Command | Purpose |
|---|---|---|
| `backend` | `npm run dev` / `npm start` | Run the API |
| `backend` | `npm test` | Run backend tests |
| `backend` | `node db/backfill-question-embeddings.js [--apply]` | Rebuild missing question search data |
| `backend` | `node db/backfill-file-hashes.js [--apply]` | Fingerprint PDFs uploaded before duplicate detection |
| `frontend` | `npm run dev` | Development server |
| `frontend` | `npm run build` / `npm run preview` | Production build and local preview |
| `frontend` | `npm run lint` | ESLint |
| `frontend` | `npm test` | Run frontend tests |

Both backfill scripts only report what they would do unless `--apply` is given. They use the
database in `backend/.env`, so take a backup before applying.

## Testing

```bash
cd backend
npm test

cd ../frontend
npm test
npm run lint
npm run build
```

At the time of writing, 608 backend and 208 frontend tests pass.

- **Backend tests** cover accounts and email links, rate limits, questions and answers,
  moderation and admin security, documents, chat, translation and error handling. They use
  in-memory database stand-ins and fake Gemini and Brevo servers, so they need no MySQL, API
  keys or `.env` file.
- **Frontend tests** cover plain logic (helpers, validation, error messages and service calls).
  Screens are not rendered in tests, so check them by hand in a browser.
- The tests do not prove that your real Gemini, Brevo or MySQL settings work. After setup,
  register an account, post a question, run an AI search and upload a PDF.

## API reference

All paths below start with `/api` unless shown otherwise. Errors are JSON with a `msg` field,
sometimes with a `code` such as `EMAIL_NOT_VERIFIED` or `TOKEN_INVALID`.

Common status codes: `400` invalid request or rule broken, `401` not signed in, `403` not
allowed or email not verified, `404` not found, `409` conflict, `429` rate limit (with
`Retry-After`), `503` a required AI service is unavailable.

`GET /health` (no `/api` prefix, no sign-in) returns the server status and time.

### Accounts

| Method and path | Access | Purpose |
|---|---|---|
| `POST /auth/register` | Public | `{ firstName, lastName, email, password }`; names at least 3 characters, password 8 characters to 72 bytes |
| `POST /auth/login` | Public | `{ email, password }`; returns the user and token |
| `POST /auth/verify-email` | Public | `{ token }` |
| `POST /auth/resend-verification` | Public | `{ email }`; always the same reply |
| `POST /auth/forgot-password` | Public | `{ email }`; always the same reply |
| `POST /auth/reset-password` | Public | `{ token, password }` |
| `GET /auth/me` (also `/auth/current-user`) | Signed in | Current user |
| `GET /profile`, `PATCH /profile` | Signed in | Read or update `firstName`, `lastName` (2–50), `bio` (500), `avatarUrl` |
| `POST /profile/avatar`, `DELETE /profile/avatar` | Signed in | Upload (field `avatar`; JPG, PNG or WEBP up to 5 MB) or remove the picture |

### Questions and answers

| Method and path | Access | Purpose |
|---|---|---|
| `GET /questions` | Signed in | List; optional `search`, `mine=true`, `page`, `limit` |
| `POST /questions` | Signed in | `{ title (5–255), content (10+) }` |
| `GET /questions/search` | Signed in | AI search: `query` (5+), optional `k` (1–20), `threshold` (0–1) |
| `GET /questions/:questionHash` | Signed in | Question with its answers |
| `PATCH` or `PUT /questions/:questionHash` | Owner | Edit |
| `DELETE /questions/:questionHash` | Owner | Delete (soft delete) |
| `GET /questions/:questionHash/similar` | Signed in | Related questions |
| `POST /questions/draft-coach` | Signed in | `{ title, content }`; returns 3–5 tips |
| `POST /questions/:questionHash/answer-fit` | Signed in | `{ answerText (20+) }`; returns `strong`, `partial` or `weak` with a note |
| `POST /answers` | Signed in | `{ questionId, content (20+) }`; not on your own question |
| `GET /answers` | **Public** | `questionId`, optional `sortBy=newest\|oldest`, pagination |
| `GET /answers/:answerId` | **Public** | One answer |
| `PATCH /answers/:answerId`, `DELETE /answers/:answerId` | Owner | Edit or soft delete |

### Documents

| Method and path | Access | Purpose |
|---|---|---|
| `GET /rag/documents` | Signed in | Your documents |
| `POST /rag/documents` | Signed in | Upload one PDF (field `file`) |
| `GET /rag/documents/:documentId` | Owner | Document details and status |
| `GET /rag/documents/:documentId/file` | Owner | The PDF file |
| `DELETE /rag/documents/:documentId` | Owner | Delete document and file |
| `GET /rag/documents/:documentId/search` | Owner | `query`, optional `k` (1–20) |
| `POST /rag/documents/:documentId/query` | Owner | `{ query }`; AI answer with citations |
| `POST /rag/search`, `POST /rag/query` | Owner | `{ documentIds (1–20), query (up to 2000), k }` |

### Chat, translation and reports

| Method and path | Access | Purpose |
|---|---|---|
| `POST /chat` | Signed in | `{ message (1–2000), sessionId? }` |
| `GET /chat/sessions` | Signed in | Latest 50 conversations; `includeArchived=true` |
| `GET /chat/sessions/:sessionId/messages` | Owner | Latest 500 messages |
| `PATCH /chat/sessions/:sessionId` | Owner | Rename (`title`) or archive (`isArchived`) |
| `DELETE /chat/sessions/:sessionId` | Owner | Delete the conversation |
| `POST /translations` | Signed in | `{ text, targetLanguage }` or `{ texts, targetLanguage }`; `en`, `am`, `om`; up to 80 strings and 12,000 characters |
| `POST /report` | Signed in | `{ targetType: question\|answer\|user, targetId, reason, description? }`; reasons: `spam`, `harassment`, `inappropriate`, `incorrect`, `duplicate`, `other` |
| `GET /report/mine` | Signed in | Your reports |

### Moderation and administration

| Method and path | Access | Purpose |
|---|---|---|
| `GET /admin/overview` | Moderator, admin | Summary counts |
| `GET /admin/questions`, `GET /admin/answers` | Moderator, admin | Content lists |
| `PATCH /admin/questions/:questionId/moderation` | Moderator, admin | `{ action: visible\|hidden\|deleted, note? }` |
| `PATCH /admin/answers/:answerId/moderation` | Moderator, admin | Same, for answers |
| `GET /admin/reports` | Moderator, admin | Reports |
| `PATCH /admin/reports/:reportId/review`, `.../release` | Moderator, admin | Claim, resolve, dismiss or release a report |
| `GET /admin/audit-logs` | Moderator, admin | Audit log |
| `GET /admin/users`, `GET /admin/users/:userId` | Admin | Users and their history |
| `PATCH /admin/users/:userId/role` | Admin | `{ role }` |
| `PATCH /admin/users/:userId/account-state` | Admin | `{ state, reason, suspensionDays }` |
| `GET /admin/documents` | Admin | List of all documents |
| `DELETE /admin/questions/:questionId`, `.../answers/:answerId` | Admin | Permanent delete, with confirmation and reason |

### Pagination

Paginated lists accept `page` (default 1) and `limit` (`10`, `20` or `50`; default 10). The
response includes `meta` (`answersMeta` on the question route) with the current page and
totals. A page past the end returns the last page.

## How the main features behave

### Email verification and password reset

- Links are single-use and random; only a hash is stored. Verification links last 24 hours and
  reset links 30 minutes.
- A mail failure does not cancel a registration; the user can ask for a new link.
- A password reset signs out every existing session.
- "Forgot password" and "resend verification" reply the same way whether or not the address
  has an account.

### AI search and question embeddings

- An embedding is made when a question is posted. If Gemini fails or does not answer within
  15 seconds, **the question is still saved**. It appears in the feed and keyword search, but
  not in AI search or related questions until it is rebuilt:

  ```bash
  cd backend
  node db/backfill-question-embeddings.js           # report only
  node db/backfill-question-embeddings.js --apply   # rebuild
  ```

### Knowledge Base

- Only PDFs with selectable text are accepted; scanned images are not read.
- Uploading the same PDF twice to one library is rejected.
- A document's text is split into overlapping chunks, each with its own embedding. An answer is
  built from the most relevant chunks and cites their pages. Check important answers against
  the source.

More detail: [docs/MULTI_DOCUMENT_RAG.md](docs/MULTI_DOCUMENT_RAG.md).

### Chatbot

- A conversation is saved only when the assistant answers, so a failed message leaves nothing
  behind and can be retried.
- Gemini receives fixed instructions and the recent messages of the current conversation, not
  account details. Users should not type secrets into the chat.
- Conversations are kept until the user deletes them or the account is removed from the database.

### Translation

- Requires sign-in. The page's visible text is sent to Gemini, **including other users' posts**.
- Text typed into large text boxes and text without letters (such as counters) is not sent.
- After a failed request, the site translator stops until you select **Retry**.

### Moderation

- A report moves from pending to under review, then to resolved or dismissed.
- Moderators cannot review reports they filed. Only administrators can suspend or ban
  moderators or change roles, and the last active administrator cannot be removed.
- The audit log cannot be edited or deleted (database triggers).

## Deployment

The repository includes rules for shared hosting with Apache or LiteSpeed (for example
cPanel). It has no Docker setup and no automated deployment pipeline.

**Database**

1. Create the database and import `schema.sql` (new) or apply migrations (existing).

**Backend** (a Node.js application host)

1. Upload `backend/` without `node_modules`, `.env` or local uploads.
2. Run `npm install --omit=dev`.
3. Set the environment variables, either in the host's control panel or in a new `.env` file
   created on the server. Include `NODE_ENV=production`, `FRONTEND_URL` and, if needed,
   `CORS_ALLOWED_ORIGINS` and `TRUST_PROXY`.
4. Use `index.js` as the start file.
5. Make sure the upload folders are writable and **kept between deployments**.

**Frontend** (static hosting)

1. Set `VITE_API_BASE_URL` to the public API address, then run `npm run build`.
2. Upload the contents of `frontend/dist/` to the root of the domain.
3. Upload `frontend/.htaccess` next to `index.html`. The build does not copy it, and without it
   refreshing a page such as `/dashboard` returns "404". Review the file first: its opening PHP
   block is specific to one hosting account.

**Afterwards:** use HTTPS for both, open `/health` on the API, then register an account and
follow the email link.

> The `.zip` files in `backend/` and `frontend/` are old snapshots that do not include recent
> fixes. Build and upload from the source instead.

## Limitations and incomplete work

**AI features**

- All of them depend on Gemini. Quota limits (especially on free tiers) or outages cause errors.
- **Editing a question does not rebuild its embedding**, so an edited question drops out of AI
  search and related questions. The backfill script does not repair this case.
- Missing embeddings are not rebuilt automatically.
- Draft Coach reports itself unavailable if any suggestion returned by Gemini is 120 characters
  or longer.
- AI search compares every stored embedding in memory, which suits a small forum only.
- No OCR for scanned PDFs; uploads are processed while the request waits.
- Translations are machine-made and limited to three languages.

**Security**

- Reading answers through `GET /api/answers` needs no sign-in.
- Login has no rate limit against password guessing.
- Registering an existing email address says so, which reveals that it is registered.
- Draft Coach, Answer Fit, AI search and document endpoints have no per-user rate limit.
- Rate limits are kept in memory: they reset on restart and are not shared between servers.
- The login token is kept in local storage. Logging out removes it from the browser but does
  not cancel it on the server.

**Not finished**

- Chat rename and archive have no screen.
- Reporting a *user*, and viewing your own reports, have no screen.
- The email address cannot be changed; passwords are changed through "Forgot password".
- The personal document library is not paginated.
- No automated tests of rendered screens and no continuous integration.

## Further documentation

- [Database migrations](backend/db/migrations/README.md)
- [Multi-document RAG](docs/MULTI_DOCUMENT_RAG.md)
- UI reference screenshots: [frontend/ui-designs/](frontend/ui-designs/)
