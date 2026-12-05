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
