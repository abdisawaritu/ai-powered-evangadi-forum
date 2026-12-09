# Evangadi Forum

## Table of Contents

- [Evangadi Forum](#evangadi-forum)
  - [Table of Contents](#table-of-contents)
  - [Project Overview](#project-overview)
  - [Key Features](#key-features)
  - [Technology Stack](#technology-stack)
  - [Project Architecture](#project-architecture)
    - [Application flow](#application-flow)
    - [Frontend routes](#frontend-routes)
  - [Implemented Milestones](#implemented-milestones)
  - [Backend API](#backend-api)
    - [Database](#database)
  - [Installation and Setup](#installation-and-setup)
    - [Prerequisites](#prerequisites)
    - [Install dependencies](#install-dependencies)
    - [Create and initialize the database](#create-and-initialize-the-database)
    - [Configure environment variables](#configure-environment-variables)
  - [Running the Application](#running-the-application)
  - [Testing](#testing)
    - [Backend](#backend)
    - [Frontend](#frontend)
    - [Postman](#postman)
  - [Known Limitations and Pending Work](#known-limitations-and-pending-work)
  - [Future Development](#future-development)

## Project Overview

Evangadi Forum is a learner-focused technical Q&A application. It gives learners
a place to post questions with useful context, find existing discussions, and
share answers. Keyword search, similarity search, and optional AI writing
assistance help users discover relevant discussions and improve drafts.

The project addresses common learning-community problems: questions being hard
to find again, repeated questions, incomplete problem descriptions, and answers
that are difficult to associate with the original discussion.

## Key Features

- **Authentication:** Register and sign in with email and password. Passwords
  (8 characters to 72 bytes) are hashed on the backend, and protected API
  requests use a JWT. New accounts must verify their email address before
  they can sign in, and a forgotten password can be reset by email (see
  [Email verification and password reset](#email-verification-and-password-reset)).
- **Dashboard:** View the newest questions, reply counts, and loading, empty, or
  error states.
- **Question search:** Filter questions by keyword or use semantic search based
  on question embeddings.
- **My Questions:** View the signed-in user's questions.
- **Question management:** Create a question, view its detail page and answers,
  and navigate between related questions.
- **Answers:** Submit answers to other users' questions. The backend rejects
  attempts to answer one's own question.
- **AI Draft Coach:** Request suggestions for a question draft. Suggestions are
  presented for review and do not automatically replace the draft.
- **AI Answer Fit:** Request an AI assessment of how well an answer draft
  addresses its question. The assessment is guidance, not grading. Provider
  errors leave the draft available for normal submission.
- **Floating AI chatbot:** A programming assistant, available from a button on
  every signed-in page, with saved conversations per user (see
  [Floating AI chatbot](#floating-ai-chatbot)).
- **Responsive interface:** The frontend uses CSS Modules and shared design
  tokens. Reference designs are under `frontend/ui-designs/`.

## Technology Stack

| Area | Technologies present in the project |
|---|---|
| Frontend | React, React DOM, React Router, Vite |
| UI and presentation | CSS Modules, Framer Motion, Lucide React, React Markdown |
| HTTP client | Axios |
| Backend | Node.js (ES modules), Express |
| Database | MySQL, accessed with `mysql2/promise` |
| Authentication and validation | `jsonwebtoken`, `bcryptjs`, `express-validator` |
| AI integration | Google GenAI SDK (`@google/genai`) for text generation and embeddings |
| Other backend dependencies | `cors`, `dotenv`, `http-status-codes`, `multer`, `pdf-parse` |
| Development and verification | npm scripts, ESLint, Vite build, Node's built-in test runner, Postman collection |

`multer` and `pdf-parse` are listed as backend dependencies, but document/RAG
API routes are not currently wired into the backend.

## Project Architecture

The repository has separate frontend and backend packages; run npm commands
from the relevant package directory.

```text
AI-powered-Evangadi-Forum-I/
├── backend/
│   ├── db/
│   │   ├── config.js
│   │   └── schema.sql
│   ├── postman/
│   │   ├── Evangadi_Milestone2_Collection.json
│   │   ├── Evangadi_Milestone2_Environment.json
│   │   └── POSTMAN_TESTING_GUIDE.md
│   ├── src/
│   │   ├── api/
│   │   │   ├── auth/          # Registration and login
│   │   │   ├── question/      # Questions, search, similarity, AI assistance
│   │   │   ├── answer/        # Answer creation
│   │   │   └── routes.js
│   │   ├── middleware/        # JWT, validation, and error handling
│   │   └── utils/errors/
│   ├── test/                  # Node test-runner tests
│   └── index.js               # Express startup and API mount
└── frontend/
    ├── index.html
    ├── public/
    ├── src/
    │   ├── components/        # Footer, layout, navigation, route guard
    │   ├── contexts/          # AuthContext
    │   ├── pages/             # Landing, Auth, Dashboard, question flows
    │   ├── services/          # Shared API client and auth/question/answer APIs
    │   ├── styles/            # Shared page-state styles
    │   ├── App.jsx
    │   └── main.jsx
    └── ui-designs/            # Reference UI screenshots
```

### Application flow

- `frontend/src/main.jsx` mounts the React application and global CSS.
- `frontend/src/App.jsx` defines public routes (`/`, `/auth`) and protected
  forum routes. Protected pages use the shared layout and `ProtectedRoute`.
- `frontend/src/contexts/AuthContext.jsx` restores the user from local storage
  and exposes login, registration, and logout actions.
- `frontend/src/services/core/api.client.js` configures Axios, adds the stored
  JWT to requests, and handles unauthorized responses.
- Frontend page components call the question, answer, and authentication
  services rather than calling backend endpoints directly.
- `backend/index.js` loads environment configuration, verifies a database
  connection, mounts `/api`, and installs the shared error handler.
- `backend/src/api/routes.js` mounts the auth, question, and answer routers.
  Controllers validate request data, call services, and return JSON responses.

### Frontend routes

| Route | Access | Page |
|---|---|---|
| `/` | Public | Landing page |
| `/auth` | Public | Registration and login |
| `/verify-email` | Public | Opened from the verification email (`?token=`); verifies the address, or offers a new link |
| `/forgot-password` | Public | Asks for an email address and sends a reset link |
| `/reset-password` | Public | Opened from the reset email (`?token=`); sets a new password |
| `/dashboard` | Protected | Question feed and search |
| `/my-questions` | Protected | Signed-in user's questions |
| `/questions/ask` | Protected | Question creation and Draft Coach |
| `/question/:questionHash` | Protected | Question, answers, similar questions, Answer Fit |
| `/rag-documents` | Protected | Placeholder page; document/RAG workflows are not implemented |
| `/chat` | Protected | Redirects to `/dashboard`. The assistant is the floating widget on every page; the route only keeps old links working. |

## Implemented Milestones

The current source implements the project foundation and the Milestone 2 forum
workflows:

1. **Project foundation:** React/Vite frontend, Express API, MySQL schema,
   authentication context, route protection, and the shared API client.
2. **Question and answer services:** Reusable frontend services match the
   backend question and answer contracts.
3. **Dashboard and search:** The feed uses backend question data; keyword and
   semantic search are connected to their respective API endpoints.
4. **My Questions:** The page requests the authenticated user's questions with
   `mine=true`.
5. **Question creation and Draft Coach:** Question creation uses backend
   validation and the returned question hash. Draft Coach suggestions are
   optional and do not automatically alter the user's text.
6. **Question details and answers:** Details, similar-question navigation,
   answer submission, self-answer rejection, and AI Answer Fit are connected.
7. **Integration and UI polish:** Error/loading states and API contracts were
   reviewed; the landing and authenticated layouts use a shared responsive
   footer.

## Backend API

All API paths are mounted under `/api`. Protected endpoints require:

```http
Authorization: Bearer <JWT>
```

Registration, login and the email verification / password reset endpoints are
public. The JWT is returned by login and stored by the frontend in local
storage. Registration does not automatically sign the user in, and login is
refused (`403`, code `EMAIL_NOT_VERIFIED`) until the email address is verified.

| Method and path | Access | Purpose and request |
|---|---|---|
| `POST /api/auth/register` | Public | Register with JSON `{ "firstName", "lastName", "email", "password" }`. Names must be at least 3 characters; password 8 characters to 72 bytes. Returns `201`, a user object (no token) and `verificationEmailSent` (`false` when the email could not be sent; the account still exists and the link can be requested again). |
| `POST /api/auth/login` | Public | Login with `{ "email", "password" }`. Returns `200` with `user` and `token`. `403` with `code: "EMAIL_NOT_VERIFIED"` (and no token) when the email is not verified yet; the password is checked first, so this reveals nothing to someone who does not know it. |
| `POST /api/auth/verify-email` | Public | `{ "token" }` from the emailed link. `200` when verified; `400` with `code: "TOKEN_INVALID"` for any link that is unknown, expired or already used. Limited per client address. |
| `POST /api/auth/resend-verification` | Public | `{ "email" }`. Always `200` with the same message whether or not the address has an account. Limited per address and per client address. |
| `POST /api/auth/forgot-password` | Public | `{ "email" }`. Always `200` with the same message, like the endpoint above. |
| `POST /api/auth/reset-password` | Public | `{ "token", "password" }`. `200` sets the new password and ends every existing session of the account; `400` `TOKEN_INVALID` for a bad link. Limited per client address. |
| `GET /api/auth/me` | JWT | The current user, including `emailVerified`. |
| `POST /api/questions` | JWT | Create a question with `{ "title", "content" }`. Title is 5–255 characters; content is at least 10. Returns `201` with the question in `data`. |
| `GET /api/questions` | JWT | List newest questions. Optional query parameters: `search` for keyword matching and `mine=true` for the authenticated user's questions. Paginated (see [Pagination](#pagination)). Returns `data` and `meta`, which includes `summary` (`questions`, `replies`, `unanswered`, `yours`) for the whole filtered feed. |
| `GET /api/questions/search` | JWT | Semantic search. Required `query` is at least 5 characters; optional `k` is 1–20 and `threshold` is 0–1. Returns matches in `data` and search details in `meta`. Paginated over at most `k` matches; the query's embedding is cached for 10 minutes, so changing page does not call Gemini again. |
| `GET /api/questions/:questionHash` | JWT | Fetch a question and its answers. Hash must be 16 lowercase hexadecimal characters. Answers are paginated, oldest first. Returns `question`, `answers`, and `answersMeta`. |
| `GET /api/answers` | JWT | Answers for `questionId`, newest first by default (`sortBy=oldest` reverses it). Paginated. |
| `GET /api/admin/users`, `/questions`, `/answers`, `/reports`, `/audit-logs` | Admin or moderator (users: admin) | Paginated admin lists. Each also accepts `search` (up to 100 characters; not on audit logs), matched on the server across all records. |
| `GET /api/questions/:questionHash/similar` | JWT | Find similar questions using the stored question embedding. Optional `k` is 1–20 and `threshold` is 0–1. Returns matches in `data` and details in `meta`. |
| `POST /api/questions/draft-coach` | JWT | Generate question-draft suggestions with `{ "title", "content" }`; the question length rules apply. Returns `data.tips` (3–5 suggestions). |
| `POST /api/questions/:questionHash/answer-fit` | JWT | Assess an answer draft with `{ "answerText" }`; text must be at least 20 characters. Returns `data.level` (`strong`, `partial`, or `weak`) and `data.note`. |
| `POST /api/answers` | JWT | Create an answer with `{ "questionId", "content" }`; ID must be positive and content at least 20 characters. Returns `201` with the saved answer in `data`. A user cannot answer their own question. |
| `POST /api/chat` | JWT | Ask the assistant `{ "message" (1–2000 characters), "sessionId" (optional, a positive integer) }`. Without `sessionId` a new conversation is created. Returns `data.sessionId` (a number), `data.reply` and `data.model`. Limited per user (see below). |
| `GET /api/chat/sessions` | JWT | The user's conversations, newest first (latest 50). `includeArchived=true` also lists archived ones. |
| `GET /api/chat/sessions/:sessionId/messages` | JWT | The newest 500 messages of a conversation, oldest first. |
| `PATCH /api/chat/sessions/:sessionId` | JWT | Rename (`title`, 1–255 characters, kept on one line) and/or archive (`isArchived`). API only: the widget has no screen for it yet. |
| `DELETE /api/chat/sessions/:sessionId` | JWT | Permanently delete a conversation and its messages. |
| `GET /health` | JWT | Returns a status and timestamp. This health route is authenticated in the current backend. |

### Pagination

Lists that can grow take `page` (a positive integer, default 1) and `limit`
(`10`, `20` or `50`, default 10). Anything else is a `400` with a `msg`. The
response carries `meta` (`answersMeta` on the question route) with
`currentPage`, `limit`, `totalItems`, `totalPages`, `hasNextPage` and
`hasPreviousPage`. A page past the end returns the last page (check
`currentPage`), and an empty result is page 1 of 0. Lists are ordered with a
unique tie-breaker so a row never appears on two pages.

On the website the Home feed (`?page=`, `?limit=`), My Questions, the answers
on a question (`?answersPage=`, `?answersLimit=`) and every admin list except
Documents are paginated; the page is kept in the address. The Documents tab
reads the RAG library, which is not paginated.

Typical status codes include `201` for creation, `400` for validation or
business-rule errors, `401` for invalid/missing authentication, `403` for a
forbidden or unverified account, `404` for a missing question, `429` when a
rate limit is reached (with a `Retry-After` header), `500` for unhandled server errors, and `503` when a required
AI service is unavailable. API errors use a JSON object with a `msg` field.

### Floating AI chatbot

The widget (`frontend/src/pages/Chat/`) talks to the `/api/chat` routes above.
Every route needs a signed-in user, and a user can only read, continue, rename
or delete their own conversations (another user's id answers `404`).

- **Failed answers leave nothing behind.** The server asks Gemini first and
  saves the conversation, the user's message and the reply in one transaction
  only if an answer came back. A failed request (`503`: quota, timeout, empty or
  blocked answer, outage) creates no conversation and no message, so a failed
  message is never sent to Gemini as context later. The widget puts the text
  back in the message box and offers **Retry**.
- **Rate limit.** `POST /api/chat` only: `CHAT_RATE_LIMIT_MAX` messages (default
  20) per user in `CHAT_RATE_LIMIT_WINDOW_MS` (default 10 minutes). Over the
  limit the answer is `429` with a `Retry-After` header and a readable wait time.
  Failed Gemini calls count too, rejected (invalid) requests do not. The count
  is kept in the server's memory: it resets on restart, and with several server
  processes each one counts on its own.
- **What is sent to Gemini.** Only the text of the current conversation (the
  last 12 saved messages plus the new one) and fixed instructions. The user's
  name and other account details are not sent. The API key stays on the server
  and is never logged or returned. Gemini is a third-party service, so users
  should not type secrets into the chat.
- **Retention.** Conversations are kept until the user deletes them (the
  bin icon) or the account is deleted (database cascade). There is no automatic
  expiry.
- **Model.** `GEMINI_CHAT_MODEL` selects the chatbot's model; when empty it
  falls back to `GEMINI_TEXT_MODEL`, which Draft Coach, Answer Fit and
  translation also use. The server gives up on Gemini after `CHAT_AI_TIMEOUT_MS`
  (default 45 s), before the browser's 60 s timeout.
- **Widget behavior.** The history is loaded when the widget is opened, not on
  every page load. **Minimize** (and `Esc`) hides the window and keeps the
  conversation and typed text; **Close** also resets the window to a new chat
  (saved conversations stay in the history list). A reply that arrives after
  the person opened another conversation is saved but not shown in the wrong
  one. On phones the widget is a full-screen modal dialog (focus is kept inside,
  the page behind does not scroll).
- **Database.** Apply `backend/db/migrations/006_chatbot.sql` to existing
  databases (see `backend/db/migrations/README.md`).

### Database

`backend/db/schema.sql` defines:

- `users`, `questions`, `answers`, and `question_vectors` for the forum.
- `auth_tokens` for the one-time email-verification and password-reset links
  (only a SHA-256 hash of each token is stored). `users` also has
  `email_verified_at` and `token_version`.
- `documents`, `document_chunks`, and `document_chunk_vectors` for a future
  document/RAG workflow; those tables do not imply that corresponding API
  functionality is complete.

Question records and their vectors are written in one transaction. If embedding
generation fails, question creation returns an unavailable-service error and
does not persist the question.

## Email verification and password reset

- **Registration** creates the account, then emails a verification link. A mail
  failure never fails registration; the user can ask for a new link.
- **Tokens** are 32 random bytes, stored only as a SHA-256 hash, usable once,
  and a newer token for the same purpose cancels the older one. Verification
  links last 24 hours and reset links 30 minutes (environment variables can only
  shorten these). Expiry is judged by the database clock.
- **Sign-in** requires a verified email. Accounts that existed before this
  feature were marked verified by migration 007, so they are unaffected.
- **Password reset** sets the new password and raises the account's
  `token_version`, so every JWT issued before the reset stops working. A
  successful reset also verifies the address (the user proved they own the
  mailbox).
- **No account enumeration:** `forgot-password` and `resend-verification` answer
  the same way for known, unknown, verified and banned addresses, and do the
  lookup and mail send after replying, so response time does not reveal it.
- **Rate limits** (in server memory, per process): 3 emails per address and 10
  requests per client address per hour for the email-link endpoints (the client
  limit also covers registration); 20 attempts per 15 minutes per client
  address for submitting a token. The limits count `req.ip`, which ignores
  `X-Forwarded-For` unless `TRUST_PROXY` is set.
- **Frontend:** the emailed links open `/verify-email?token=...` and
  `/reset-password?token=...`. The page reads the token once and removes it from
  the address bar immediately; it is only sent in a request body and never
  logged. `index.html` sets `<meta name="referrer" content="no-referrer">`; a
  production host should also send `Referrer-Policy: no-referrer` as a header.
- **Email** is sent through Brevo's transactional API (`BREVO_API_KEY`,
  `MAIL_FROM_EMAIL` and `FRONTEND_URL` in `backend/.env`; see
  `backend/.env.example`). `FRONTEND_URL` is the only source of link addresses.
  Tests use a local fake of Brevo and never send real email.

Applying the database change to an existing database: see
`backend/db/migrations/README.md` (migration `007`, safe to run twice).

## Installation and Setup

### Prerequisites

- Node.js and npm compatible with the installed Vite 8 release. The project was
  last exercised with Node.js 24.
- MySQL with permission to create the `evangadi_forum` database.
- A Gemini API key for embedding and text-generation features. Keep it on the
  backend only.
- Optional: Postman to run the included Milestone 2 collection.

### Install dependencies

```bash
cd backend
npm install

cd ../frontend
npm install
```

There is no root-level package manifest; install dependencies in both packages.

### Create and initialize the database

Create the database first; `schema.sql` does not create or select a database.
For example:

```bash
mysql -u <mysql-user> -p -e "CREATE DATABASE evangadi_forum CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u <mysql-user> -p evangadi_forum < backend/db/schema.sql
```

On Windows, these commands can be run from Git Bash, or create the database and
execute `backend/db/schema.sql` against it in MySQL Workbench.

> **Warning:** `schema.sql` drops and recreates its tables. Import it only into
> a new or disposable development database. Re-running it will delete existing
> data in those tables.

No seed-data script is included.

### Configure environment variables

Create `backend/.env` locally. The backend environment example file currently
does not contain a populated variable list. The following names are read by the
source; set values for your own machine and never commit credentials:

```dotenv
PORT=3777
# Set NODE_ENV=production on the live server (see "CORS" below).

DB_HOST=localhost
DB_PORT=3306
DB_NAME=evangadi_forum
DB_USER=<mysql-user>
DB_PASS=<mysql-password>

JWT_SECRET=<long-random-secret>
JWT_EXPIRES_IN=1d

GEMINI_API_KEY=<server-side-gemini-api-key>
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_TEXT_MODEL=gemini-3.8-flash
RECOMMEND_K=5
RECOMMEND_THRESHOLD=0.75

# Floating chatbot (all optional; defaults shown)
# GEMINI_CHAT_MODEL=            # empty: GEMINI_TEXT_MODEL is used
CHAT_RATE_LIMIT_MAX=20
CHAT_RATE_LIMIT_WINDOW_MS=600000
CHAT_AI_TIMEOUT_MS=45000

# Email verification and password reset (see "Email verification and password reset")
BREVO_API_KEY=<brevo-api-key>
MAIL_FROM_EMAIL=<sender-address-verified-in-brevo>
MAIL_FROM_NAME=Evangadi Forum
FRONTEND_URL=http://localhost:5173
# Optional: VERIFY_TOKEN_TTL_MIN, RESET_TOKEN_TTL_MIN, AUTH_RATE_LIMIT_* , TRUST_PROXY

# CORS (optional locally, required for production): the frontend address(es) that
# may call the API from a browser. Falls back to FRONTEND_URL when empty.
# CORS_ALLOWED_ORIGINS=https://forum.example.com

# Profile picture folder (optional, default uploads/avatars)
# AVATAR_UPLOAD_DIR=uploads/avatars
```

`DB_PORT` is the MySQL port as a whole number and defaults to `3306` if omitted;
use the port configured by your MySQL installation (the local MAMP setup in
this project uses `8889`). `PORT` defaults to `3777`. `JWT_SECRET` is required. Model and recommendation variables are
optional and have the defaults shown above. Never put `GEMINI_API_KEY` in the
frontend environment or commit it to source control.

**CORS.** Browsers only let the frontend read API answers if the API approves
the frontend's address. `CORS_ALLOWED_ORIGINS` is a comma-separated list of
addresses (`scheme://host[:port]`, no path), for example
`https://forum.example.com`. If it is empty, the address in `FRONTEND_URL` is
used. `*` is refused and stops the server at startup. When `NODE_ENV` is not
`production`, any `http://localhost`, `http://127.0.0.1` or `http://[::1]`
address is also allowed (any port), so local development needs no setting; in
production those are refused. Other sites receive no CORS headers, so their
browsers block the call. This does not replace sign-in: every protected route
still needs a valid token, and requests without an `Origin` header (curl,
server to server) are unaffected.

Create `frontend/.env` from the provided example and configure the API base URL:

```dotenv
VITE_API_BASE_URL=http://localhost:3777
```

If the backend uses another port or host, update this URL. `api.client.js`
defaults to `http://localhost:3777` when the variable is absent.

## Running the Application

Start MySQL first. In one terminal, start the backend:

```bash
cd backend
npm start
```

The server checks its MySQL connection before listening. The default API URL is
`http://localhost:3777`.

In another terminal, start the frontend:

```bash
cd frontend
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). Sign up,
then sign in; protected pages require a valid JWT.

The backend package also has an `npm run dev` script, but it invokes `nodemon`,
which is not declared or installed by the current backend package. `npm start`
is the available script that uses Node directly.

## Testing

### Backend

Run the Node built-in test suite:

```bash
cd backend
npm test
```

The tests cover question creation and transaction failures, answer creation and
self-answer rejection, API validation/authentication, and AI service response
handling. The suite uses controlled test dependencies; it does not prove live
Gemini availability or a complete database-backed browser workflow.

The chatbot tests (`test/chat*.test.js`) use an in-memory stand-in for the chat
tables and a local fake Gemini server (both in `backend/test-support/`), so
they never touch the real database or Gemini. The auth tests
(`test/auth-*.test.js`, `mailer.test.js`, `error-codes.test.js`) work the same
way with an in-memory users/tokens store and a local fake Brevo
(`test-support/fake-brevo.js`): registration, verification, resend, forgot and
reset, old-session invalidation, rate limits, concurrency and rollback. They
cannot send real email. They cover saving, failed and
slow answers, isolation, rename/archive/delete and the rate limit.

### Frontend

```bash
cd frontend
npm run lint
npm run build
```

The build checks production bundling. The lint script is present; check its
output for existing source lint issues.

`npm test` runs the Node built-in test runner (`node --test`) over
`frontend/test/`. Those tests cover plain logic: pagination helpers, RAG upload
errors and the chatbot's helpers (`chat-state.test.js`, `chat-errors.test.js`:
conversation ids, the "late reply" guard, error messages, keyboard focus
wrapping), and the auth pages' logic (`auth-policy`, `auth-errors`,
`auth-url-token` and `auth-service` tests: password rules, error wording, token
reading, and the service calls through a fake HTTP adapter). Components are not
rendered in tests, so screens such as the chat widget and the verify / reset
pages are checked in a browser.

### Postman

Import the collection and environment in `backend/postman/`. The guide at
`backend/postman/POSTMAN_TESTING_GUIDE.md` explains ordering, required
environment values, expected responses, and test data behavior. The collection
creates users, questions, and answers that remain in the database; use only a
disposable development database. Do not put Gemini credentials in Postman.

## Known Limitations and Pending Work

- **Gemini availability:** Draft Coach, Answer Fit, question embeddings, and
  semantic search depend on Gemini configuration and provider availability.
  Provider outages, quota/rate limits, missing configuration, or malformed
  provider output can result in `503` responses. AI results were not verified
  against a live Gemini response as part of this documentation.
- **Different timeout limits:** Answer Fit uses a 60-second frontend request
  timeout and a 55-second Gemini request timeout. Other requests use the shared
  10-second Axios default; Draft Coach does not override that frontend default.
- **Question creation depends on embeddings:** A question is not saved when
  embedding generation fails.
- **RAG is incomplete:** `/rag-documents` is currently a placeholder page.
  Although the schema includes document tables and the landing page describes
  RAG concepts, no document upload, retrieval, or RAG API routes are mounted.
- **Pagination limits:** Semantic search is paginated only over its best `k`
  matches (at most 20), so it rarely spans more than two pages. The RAG
  document library (also shown on the Admin Documents tab) is not paginated.
- **Frontend automated tests:** They cover plain logic only. There is no
  component-rendering test setup (no Vitest or Testing Library), so screens are
  checked by hand or in a browser.
- **Chatbot limits:** Rename and archive exist in the API only (no screen).
  The history list shows the latest 50 conversations, and a conversation opens
  with its newest 500 messages. The rate limit is per server process (see
  above). Conversations are not exported or automatically expired. Real Gemini
  answers depend on the configured key and quota.
- **Branding asset:** The interface uses its existing MessageSquare icon and
  Evangadi Forum text branding. An official Evangadi logo/fav-icon asset is not
  included.
- **Email delivery is untested against real Brevo** in the automated suites
  (they use a fake). Verify it once by hand with your own key and a verified
  sender before relying on it.
- **Auth limits:** The rate limits are per server process (not shared between
  instances). Sign-in itself has no brute-force limit. Registering an address
  that already exists still answers "User already exists", which reveals that
  the address is registered. The verification and reset links carry the token in
  the query string, so the first page load is visible in the browser's history
  until the page replaces it.
- **Postman data persists:** The included collection creates synthetic users
  and forum records and does not clean them up.

## Future Development

Milestone 3 is planned, but the repository does not define its detailed scope.
No Milestone 3 functionality is claimed as implemented here. Confirm its
requirements before treating the placeholder RAG page or schema tables as
finished features.
