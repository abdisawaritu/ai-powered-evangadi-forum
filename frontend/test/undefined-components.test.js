// Regression: the question page still rendered <AnswerComments> after that
// component had been removed, so every question with an answer showed a blank
// page. A build does not catch this (the name is simply read at render time);
// ESLint's no-undef rule does.
import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("no component or name is used in frontend/src without being defined", async () => {
  const eslint = new ESLint({ cwd: ROOT });
  const results = await eslint.lintFiles(["src/**/*.{js,jsx}"]);
  assert.ok(results.length > 20, "the scan found the source files");

  const found = results.flatMap((result) =>
    result.messages
      .filter((message) => message.fatal || message.ruleId === "no-undef")
      .map(
        (message) =>
          `${path.relative(ROOT, result.filePath)}:${message.line}: ${message.message}`,
      ),
  );
  assert.deepEqual(found, []);
});
