// Regression: with the site translator on, every key press sent a Gemini
// request, and the request carried the text the user was still typing.
import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createDebouncer,
  needsTranslation,
} from "../src/components/SiteTranslator/translatorModel.js";

const source = fs.readFileSync(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../src/components/SiteTranslator/SiteTranslator.jsx",
  ),
  "utf8",
);

/** Timers that only run when the test moves the clock. */
function fakeTimers() {
  let now = 0;
  let id = 0;
  const waiting = new Map();
  return {
    setTimeout(run, delay) {
      waiting.set(++id, { run, at: now + delay });
      return id;
    },
    clearTimeout: (timer) => waiting.delete(timer),
    advance(ms) {
      now += ms;
      for (const [timer, { run, at }] of [...waiting]) {
        if (at <= now) {
          waiting.delete(timer);
          run();
        }
      }
    },
  };
}

test("live counters and other text without letters are not sent", () => {
  for (const text of ["0", "40", "/500", " · ", "(3)", "12/13/2026", "   "]) {
    assert.equal(needsTranslation(text), false, JSON.stringify(text));
  }
});

test("words in any script are still translated", () => {
  for (const text of ["characters", "Answers (3)", "ጥያቄ", "Gaaffii 2"]) {
    assert.equal(needsTranslation(text), true, text);
  }
});

test("a run of quick changes is translated once, after they stop", () => {
  const timers = fakeTimers();
  let runs = 0;
  const changes = createDebouncer(() => runs++, 500, timers);
  for (let key = 0; key < 40; key += 1) {
    changes.schedule();
    timers.advance(100);
  }
  assert.equal(runs, 0);
  timers.advance(500);
  assert.equal(runs, 1);
});

test("a cancelled run never happens, and later changes still work", () => {
  const timers = fakeTimers();
  let runs = 0;
  const changes = createDebouncer(() => runs++, 500, timers);
  changes.schedule();
  changes.cancel();
  timers.advance(1000);
  assert.equal(runs, 0);
  changes.schedule();
  timers.advance(500);
  assert.equal(runs, 1);
});

test("text typed into a textarea is skipped, but its placeholder is not", () => {
  const [textSkip, attributeSkip] = [
    ...source.matchAll(/\.closest\(\s*'(script[^']*)'/g),
  ].map(([, selector]) => selector.split(",").map((part) => part.trim()));
  assert.ok(textSkip.includes("textarea"));
  assert.ok(!attributeSkip.includes("textarea"));
});

test("page changes are debounced and the timer is stopped on clean-up", () => {
  assert.match(source, /new MutationObserver\(\(\) => changes\.schedule\(\)\)/);
  assert.match(source, /stopped = true;[^}]*changes\.cancel\(\);/);
  assert.match(source, /needsTranslation\(item\.source\)/);
});
