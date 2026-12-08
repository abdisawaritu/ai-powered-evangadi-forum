// POST /api/translations through the real route, controller, service and
// Gemini SDK, which talks to a local fake server (no network, no real key).
// Covers the existing behaviour only: validation, single and batch
// translation, the retry and fallback on a temporary outage, and the generic
// 503 answer when the provider fails.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import express from "express";
import { startFakeGemini } from "../test-support/fake-gemini.js";

const fake = await startFakeGemini();
process.env.GOOGLE_GEMINI_BASE_URL = fake.url;
process.env.GEMINI_API_KEY = "fake-key-for-tests";

const { db } = await import("../db/config.js");
const { mainRouter } = await import("../src/api/routes.js");
const { errorHandler } = await import("../src/middleware/error-handler.js");
const { isSupportedLanguage } = await import(
  "../src/api/translation/service/translation.service.js"
);
// Loading the database config reads .env; the default model is what is tested.
delete process.env.GEMINI_TEXT_MODEL;

const app = express();
app.use(express.json());
app.use("/api", mainRouter);
app.use(errorHandler);
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

const quietError = console.error;
const quietWarn = console.warn;
before(() => {
  console.error = () => {};
  console.warn = () => {};
});
after(async () => {
  console.error = quietError;
  console.warn = quietWarn;
  await new Promise((resolve) => server.close(resolve));
  await fake.close();
  await db.end();
});
beforeEach(() => {
  fake.requests.length = 0;
  fake.setMode("ok");
  fake.setReply("ሰላም");
  fake.setUnavailableFor(0);
});

const translate = async (body) => {
  const res = await fetch(`${BASE}/api/translations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
};

const promptOf = (request) => request.body.contents[0].parts[0].text;

describe("validation", () => {
  test("only en, am and om are supported", () => {
    assert.ok(isSupportedLanguage("en"));
    assert.ok(isSupportedLanguage("am"));
    assert.ok(isSupportedLanguage("om"));
    assert.ok(!isSupportedLanguage("fr"));
    assert.ok(!isSupportedLanguage("toString"));
  });

  test("bad single-text requests are refused before calling Gemini", async () => {
    const cases = [
      [{ targetLanguage: "am" }, "text is required"],
      [{ text: "   ", targetLanguage: "am" }, "text is required"],
      [{ text: 42, targetLanguage: "am" }, "text is required"],
      [{ text: "x".repeat(12_001), targetLanguage: "am" }, "text must be 12000 characters or fewer"],
      [{ text: "Hello", targetLanguage: "fr" }, "targetLanguage must be one of: en, am, om"],
      [{ text: "Hello" }, "targetLanguage must be one of: en, am, om"],
    ];
    for (const [body, msg] of cases) {
      const res = await translate(body);
      assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80));
      assert.equal(res.json.msg, msg);
    }
    assert.equal(fake.requests.length, 0);
  });

  test("bad batch requests are refused before calling Gemini", async () => {
    const batchMessage =
      "texts must contain 1 to 80 non-empty strings totaling 12,000 characters or fewer";
    const cases = [
      [{ texts: [], targetLanguage: "am" }, batchMessage],
      [{ texts: Array(81).fill("a"), targetLanguage: "am" }, batchMessage],
      [{ texts: ["ok", " "], targetLanguage: "am" }, batchMessage],
      [{ texts: ["ok", 3], targetLanguage: "am" }, batchMessage],
      [{ texts: ["x".repeat(6_001), "y".repeat(6_000)], targetLanguage: "am" }, batchMessage],
      [{ texts: ["Hello"], targetLanguage: "de" }, "targetLanguage must be one of: en, am, om"],
    ];
    for (const [body, msg] of cases) {
      const res = await translate(body);
      assert.equal(res.status, 400);
      assert.equal(res.json.msg, msg);
    }
    assert.equal(fake.requests.length, 0);
  });

  test("the limits themselves are accepted", async () => {
    fake.setReply("ok");
    assert.equal((await translate({ text: "x".repeat(12_000), targetLanguage: "om" })).status, 200);
    fake.setReply(JSON.stringify(Array(80).fill("ok")));
    assert.equal((await translate({ texts: Array(80).fill("a"), targetLanguage: "om" })).status, 200);
  });
});

describe("single text", () => {
  test("returns the trimmed translation and sends the post with the rules", async () => {
    fake.setReply("  ሰላም ዓለም  ");
    const res = await translate({ text: "Hello `world`", targetLanguage: "am" });

    assert.equal(res.status, 200);
    assert.deepEqual(res.json, {
      data: { translatedText: "ሰላም ዓለም", targetLanguage: "am", machineTranslated: true },
    });
    assert.equal(fake.requests.length, 1);
    const [request] = fake.requests;
    assert.ok(request.path.includes("/models/gemini-3.8-flash:generateContent"));
    const prompt = promptOf(request);
    assert.match(prompt, /into Amharic/);
    assert.match(prompt, /Keep programming code, inline code, URLs, and Markdown structure unchanged/);
    assert.ok(prompt.endsWith("Hello `world`"));
  });

  test("names each supported language in the prompt", async () => {
    for (const [code, name] of [["en", "English"], ["am", "Amharic"], ["om", "Afaan Oromo"]]) {
      fake.requests.length = 0;
      assert.equal((await translate({ text: "Hi", targetLanguage: code })).status, 200);
      assert.match(promptOf(fake.requests[0]), new RegExp(`into ${name}`));
    }
  });

  test("uses GEMINI_TEXT_MODEL when it is set", async () => {
    process.env.GEMINI_TEXT_MODEL = "custom-model";
    try {
      assert.equal((await translate({ text: "Hi", targetLanguage: "am" })).status, 200);
      assert.ok(fake.requests[0].path.includes("/models/custom-model:generateContent"));
    } finally {
      delete process.env.GEMINI_TEXT_MODEL;
    }
  });

  test("a temporary outage is retried once, then the fallback model is used", async () => {
    fake.setUnavailableFor(2);
    const res = await translate({ text: "Hello", targetLanguage: "am" });

    assert.equal(res.status, 200);
    assert.equal(res.json.data.translatedText, "ሰላም");
    assert.deepEqual(
      fake.requests.map((request) => request.path.match(/models\/([^:]+):/)[1]),
      ["gemini-3.8-flash", "gemini-3.8-flash", "gemini-3.6-flash"],
    );
  });

  test("provider failures become a generic 503", async () => {
    for (const mode of ["500", "429", "empty"]) {
      fake.setMode(mode);
      const res = await translate({ text: "Hello", targetLanguage: "am" });
      assert.equal(res.status, 503, mode);
      assert.deepEqual(res.json, { msg: "Translation is temporarily unavailable" });
      assert.ok(!JSON.stringify(res.json).includes("boom"));
    }
  });
});

describe("batch", () => {
  test("returns one translation per string, in order", async () => {
    fake.setReply(JSON.stringify(["ሰላም", "ዓለም"]));
    const res = await translate({ texts: ["Hello", "World"], targetLanguage: "am" });

    assert.equal(res.status, 200);
    assert.deepEqual(res.json, {
      data: { translatedTexts: ["ሰላም", "ዓለም"], targetLanguage: "am", machineTranslated: true },
    });
    const prompt = promptOf(fake.requests[0]);
    assert.match(prompt, /JSON array into Amharic/);
    assert.ok(prompt.endsWith(JSON.stringify(["Hello", "World"])));
  });

  test("accepts a reply wrapped in a markdown code fence", async () => {
    fake.setReply('```json\n["Akkam", "Addunyaa"]\n```');
    const res = await translate({ texts: ["Hello", "World"], targetLanguage: "om" });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json.data.translatedTexts, ["Akkam", "Addunyaa"]);
  });

  test("a reply that does not match the request becomes a generic 503", async () => {
    for (const reply of [
      JSON.stringify(["only one"]),
      JSON.stringify(["a", 2]),
      JSON.stringify({ a: "b" }),
      "not json at all",
    ]) {
      fake.setReply(reply);
      const res = await translate({ texts: ["Hello", "World"], targetLanguage: "am" });
      assert.equal(res.status, 503, reply);
      assert.deepEqual(res.json, { msg: "Translation is temporarily unavailable" });
    }
  });

  test("a temporary outage is retried, then the fallback model is used", async () => {
    fake.setUnavailableFor(2);
    fake.setReply(JSON.stringify(["ሰላም"]));
    const res = await translate({ texts: ["Hello"], targetLanguage: "am" });
    assert.equal(res.status, 200);
    assert.equal(fake.requests.length, 3);
    assert.ok(fake.requests[2].path.includes("/models/gemini-3.6-flash:generateContent"));
  });
});
