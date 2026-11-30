import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

process.env.JWT_SECRET ||= 'rag-delete-test-secret';

const { db } = await import('../db/config.js');
const { mainRouter } = await import('../src/api/routes.js');
const { errorHandler } = await import('../src/middleware/error-handler.js');
const jwt = (await import('jsonwebtoken')).default;

const app = express();
app.use(express.json());
app.use('/api', mainRouter);
app.use(errorHandler);

const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));

const tempUploadRoot = await mkdtemp(path.join(os.tmpdir(), 'evangadi-rag-delete-'));
const originalUploadDir = process.env.RAG_UPLOAD_DIR;
process.env.RAG_UPLOAD_DIR = tempUploadRoot;

after(async () => {
  if (originalUploadDir === undefined) {
    delete process.env.RAG_UPLOAD_DIR;
  } else {
    process.env.RAG_UPLOAD_DIR = originalUploadDir;
  }
  await rm(tempUploadRoot, { recursive: true, force: true });
  await new Promise((resolve, reject) =>
    server.close(error => (error ? reject(error) : resolve())),
  );
  await db.end();
});

const token = jwt.sign(
  { id: 7, firstName: 'Ada', lastName: 'Lovelace' },
  process.env.JWT_SECRET,
);

const withDatabase = async (execute, action) => {
  const originalExecute = db.execute;
  db.execute = execute;
  try {
    return await action();
  } finally {
    db.execute = originalExecute;
  }
};

const forbidDatabase = action =>
  withDatabase(async sql => assert.fail(`Unexpected SQL query: ${sql}`), action);

const request = async (urlPath, { method = 'DELETE', auth = true } = {}) => {
  const response = await fetch(
    `http://127.0.0.1:${server.address().port}${urlPath}`,
    {
      method,
      headers: {
        ...(auth ? { authorization: `Bearer ${token}` } : {}),
      },
    },
  );
  return { status: response.status, body: await response.json() };
};

test('DELETE /api/rag/documents/:documentId requires authentication', async () => {
  await forbidDatabase(async () => {
    const result = await request('/api/rag/documents/1', { auth: false });
    assert.equal(result.status, 401);
  });
});

test('DELETE /api/rag/documents/:documentId validates positive integer documentId', async () => {
  await forbidDatabase(async () => {
    for (const badId of ['abc', '0', '-3', '1.5']) {
      const result = await request(`/api/rag/documents/${badId}`);
      assert.equal(result.status, 400, `documentId=${badId}`);
      assert.match(result.body.msg, /positive integer/i);
    }
  });
});

test('DELETE /api/rag/documents/:documentId returns 404 when document is missing or owned by another user', async () => {
  const calls = [];
  const result = await withDatabase(
    async (sql, params) => {
      calls.push({ sql, params });
      return [[], undefined];
    },
    () => request('/api/rag/documents/99'),
  );

  assert.equal(result.status, 404);
  assert.equal(result.body.msg, 'RAG document not found.');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].params, [99, 7]);
});

test('DELETE /api/rag/documents/:documentId deletes DB record and stored PDF file for owner', async () => {
  const userDir = path.join(tempUploadRoot, '7');
  const storedFile = path.join(userDir, 'sample-doc.pdf');
  await mkdir(userDir, { recursive: true });
  await writeFile(storedFile, '%PDF-1.4\n%test\n');

  const calls = [];
  const result = await withDatabase(
    async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('SELECT')) {
        return [
          [
            {
              document_id: 12,
              user_id: 7,
              title: 'Notes.pdf',
              storage_path: '7/sample-doc.pdf',
            },
          ],
          undefined,
        ];
      }
      if (sql.includes('DELETE FROM documents')) {
        return [{ affectedRows: 1 }, undefined];
      }
      assert.fail(`Unexpected SQL query: ${sql}`);
    },
    () => request('/api/rag/documents/12'),
  );

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, {
    success: true,
    message: 'Document deleted successfully.',
    data: {
      documentId: 12,
      title: 'Notes.pdf',
    },
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].params, [12, 7]);
  assert.deepEqual(calls[1].params, [12, 7]);

  await assert.rejects(() => access(storedFile), { code: 'ENOENT' });
});

test('DELETE /api/rag/documents/:documentId succeeds when stored file is already absent on disk', async () => {
  const result = await withDatabase(
    async sql => {
      if (sql.includes('SELECT')) {
        return [
          [
            {
              document_id: 15,
              user_id: 7,
              title: 'MissingFile.pdf',
              storage_path: '7/does-not-exist.pdf',
            },
          ],
          undefined,
        ];
      }
      return [{ affectedRows: 1 }, undefined];
    },
    () => request('/api/rag/documents/15'),
  );

  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.equal(result.body.data.documentId, 15);
});