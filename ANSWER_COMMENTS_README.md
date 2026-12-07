# Answer Comments

# Answer Comments

Answer comments have a separate `answer_comments` table in
`backend/db/schema.sql` and a dedicated API module:

```text
backend/src/api/comment/
├── controller/comment.controller.js
├── routes/comment.routes.js
├── service/comment.service.js
└── validations/comment.validations.js
```

All comment routes require authentication:

| Method and path | Access | Purpose |
|---|---|---|
| Method and path | Purpose |
|---|---|
| `GET /api/answerss/answer-comments?answerId=<id>&sortBy=newest` | List comments for an answer |
| `POST /api/answerss/answer-comments` | Create `{ "answerId", "content" }` |
| `PATCH /api/answerss/answer-comments/:commentId` | Update a comment owned by the token user |
| `DELETE /api/answerss/answer-comments/:commentId` | Delete a comment owned by the token user |

The backend validates IDs and trimmed comment content, derives the author from
the JWT, and returns `404` for missing records or `403` when a non-owner tries
to modify a comment.

Expected comment shape:

```json
{
  "id": 12,
  "answerId": 91,
  "content": "Can you clarify this example?",
  "createdAt": "2026-12-03T21:05:01.000Z",
  "updatedAt": "2026-12-03T21:05:01.000Z",
  "author": {
    "id": 7,
    "firstName": "Ada",
    "lastName": "Lovelace"
  }
}
```

Database queries use parameterized `safeExecute()` calls. API responses use the
same comment shape for list, create, and update. The frontend keeps the list in
React state and only offers edit/delete controls to the comment author.
