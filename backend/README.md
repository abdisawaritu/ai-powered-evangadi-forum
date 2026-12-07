# Backend README

The backend is an Express 5 ES-module API with MySQL. It starts at
`backend/index.js` and mounts routers through `backend/src/api/routes.js`.

## Commands

```powershell
cd backend
npm install
npm start
npm test
```

Use `npm run dev` only after restoring the declared `nodemon` development
dependency, because the script already exists while the current package
manifest declares `nodemon` as a dependency.

## Environment

Start with `backend/.env.example`. Do not commit `backend/.env`, JWT secrets, or
Gemini API keys.

The source reads database, JWT, Gemini, server, and recommendation variables
documented in the root README. JWT authentication is implemented in
`backend/src/middleware/authentication.js`.

## Answer API

The answer module is in `backend/src/api/answer/`:

- `routes/answer.routes.js` - HTTP routes and middleware order.
- `validations/answer.validations.js` - request and parameter validation.
- `controller/answer.controller.js` - HTTP response and error forwarding.
- `service/answer.service.js` - SQL and authorization rules.

Answer data is loaded with the question on
`GET /api/questions/:questionHash`. Standalone answer routes remain available
under `/api/answers`.

Answer creation requires:

- A JWT.
- A positive integer `questionId`.
- Trimmed `content` of at least 20 characters.
- A question whose owner differs from `req.user.id`.

The answer service never trusts a body-provided `userId`.

## Answer Comments

Answer comments are stored in `answer_comments` and implemented in
`backend/src/api/comment/`. The routes are mounted under `/api/answerss` to
preserve the existing comment API path:

- `GET /api/answerss/answer-comments?answerId=<id>&sortBy=newest`
- `POST /api/answerss/answer-comments` with `{ "answerId", "content" }`
- `PATCH /api/answerss/answer-comments/:commentId` with `{ "content" }`
- `DELETE /api/answerss/answer-comments/:commentId`

All comment routes require a JWT. Comment authorship comes from the token, and
only the comment owner can update or delete it.
