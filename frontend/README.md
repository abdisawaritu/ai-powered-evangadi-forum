# Frontend README

The frontend is a React and Vite application using React Router, Axios, CSS
Modules, Lucide icons, and React Markdown.

## Commands

```powershell
cd frontend
npm install
npm run dev
npm run lint
npm run build
npm run preview
```

Create `frontend/.env` from `frontend/.env.example` and set
`VITE_API_BASE_URL` to the backend origin.

## Relevant Structure

- `src/App.jsx` - public and protected routes.
- `src/contexts/AuthContext.jsx` - authentication state and local storage.
- `src/services/core/api.client.js` - Axios configuration and JWT interceptor.
- `src/services/answer/answer.service.js` - answer HTTP calls.
- `src/pages/QuestionDetails/QuestionDetails.jsx` - question, AI fit, answer
  submission, and answer rendering.
- `src/components/ProtectedRoute/ProtectedRoute.jsx` - signed-in route guard.

The shared API client reads the JWT from local storage and rejects an
unauthorized response by clearing authentication state and opening `/auth`.

## Answer UI

The question detail page:

- Loads question details and answers through `questionService`.
- Loads the answer draft in component state.
- Rejects drafts shorter than 20 characters.
- Calls `answerService.createAnswer()` with `{ questionId, content }`.
- Uses refs to prevent duplicate answer submissions.
- Adds a successful answer to the local answer list, then refreshes question
  details.

The answer author and answer count are displayed from the question response.
Markdown is rendered with `ReactMarkdown`.

## Adding Answer Comments

Comments are not implemented in the current frontend. Follow
[`ANSWER_COMMENTS_README.md`](../ANSWER_COMMENTS_README.md) for the data contract
and implementation steps.

Add a comment service under `src/services/comment/`, then extend each answer
card in `QuestionDetails.jsx` with comment loading and create, update, and
delete controls. Use only the numeric answer ID and comment content in
requests; the backend obtains the user ID from the JWT.
