# Database migrations for the team

The application now requires admin, moderation, audit, and reports database columns/tables.

## Apply the team update to an existing database

Run this file once in MySQL against the database named in `backend/.env`:

```text
backend/db/migrations/003_team_database_update.sql
```

MySQL examples:

```bash
mysql -u root -p evangadi_forum < backend/db/migrations/003_team_database_update.sql
```

Or import `003_team_database_update.sql` through phpMyAdmin/MySQL Workbench.

## Promote an admin

Uncomment and run the update in the migration file, replacing the email, or run:

```sql
UPDATE users
SET role = 'admin'
WHERE email = 'admin@example.com';
```

## Fresh database setup

For a new database, use:

```bash
mysql -u root -p < backend/db/schema.sql
```

Do not run both the fresh schema and the team update unless the migration clearly reports duplicate-column errors. The team update is for existing databases only.

## Soft-delete content update

Existing databases must also apply:

```text
backend/db/migrations/004_soft_delete_content.sql
```

This adds `is_deleted` and `deleted_at` to questions and answers. User deletions only set these fields and preserve relationships.

## Duplicate PDF detection

Existing databases must also apply the following, or every PDF upload fails with `Unknown column 'file_hash'`:

```text
backend/db/migrations/005_document_file_hash.sql
```

It adds `documents.file_hash` and a unique key on `(user_id, file_hash)`. It changes no existing rows and is safe to run again.

Then fingerprint the documents that were uploaded earlier, from the `backend` folder. The first command only reports; the second writes:

```bash
node db/backfill-file-hashes.js
node db/backfill-file-hashes.js --apply
```

Documents whose PDF is missing, or that are not `ready`, are listed and keep an empty fingerprint, so duplicates of them are not detected.

## AI chatbot tables

Existing databases must also apply:

```text
backend/db/migrations/006_chatbot.sql
```

This creates `chat_sessions` and `chat_messages` with user ownership and cascading deletion.
Without it every chatbot request fails (the tables do not exist). Apply it with the `mysql` client
against the database named in `backend/.env` (it is safe to run again and changes no existing rows),
and take a backup first:

```bash
mysql -u <user> -p <database> < backend/db/migrations/006_chatbot.sql
```

Conversations are kept until the user deletes them; deleting a user deletes their conversations.
