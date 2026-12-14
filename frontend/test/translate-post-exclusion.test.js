// Regression: the "Translate site" panel rewrote the result of a post's own
// "Translate to" box into the site language. The result must be marked so the
// site translator leaves it alone.
import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
const read = (file) => fs.readFileSync(path.join(SRC, file), "utf8");
const MARK = "data-translate-control";

const post = read("components/TranslatePost/TranslatePost.jsx");
const site = read("components/SiteTranslator/SiteTranslator.jsx");

test("the translated post is marked so the site translator skips it", () => {
  // The opening <div> that directly holds the translated Markdown.
  const holder = post.match(
    /<div([^>]*)>\s*(?:\{\/\*[\s\S]*?\*\/\}\s*)?<ReactMarkdown[^>]*>\s*\{translation\.translatedText\}/,
  );
  assert.ok(holder, "found the element that shows the translation");
  assert.match(holder[1], new RegExp(MARK));
});

test("only the result is excluded; the box's labels and buttons are still translated", () => {
  assert.equal(post.split(MARK).length - 1, 1);
});

test("the site translator skips marked elements, for both text and attributes", () => {
  // The two skip lists (text nodes and attributes) both start with "script".
  const skipLists = [...site.matchAll(/\.closest\(\s*'(script[^']*)'/g)].map(
    ([, selector]) => selector,
  );
  assert.equal(skipLists.length, 2);
  for (const selector of skipLists) assert.ok(selector.includes(`[${MARK}]`));
});
