import test from "node:test";
import assert from "node:assert/strict";
import {
  profileUpdatePayload,
  validateProfileForm,
} from "../src/lib/profileForm.js";

const UPLOADED = "/uploads/avatars/7/1700000000000-abc.png";
const form = (overrides = {}) => ({
  firstName: "Abebe",
  lastName: "Kebede",
  avatarUrl: "",
  bio: "",
  ...overrides,
});

test("an uploaded picture (server path) does not block saving other fields", () => {
  const f = form({ avatarUrl: UPLOADED, bio: "New bio" });
  assert.equal(validateProfileForm(f, UPLOADED), "");
  assert.deepEqual(profileUpdatePayload(f, UPLOADED), {
    firstName: "Abebe",
    lastName: "Kebede",
    bio: "New bio",
  });
});

test("saving names or bio never sends avatarUrl when it was not changed", () => {
  assert.equal("avatarUrl" in profileUpdatePayload(form(), null), false);
  assert.equal("avatarUrl" in profileUpdatePayload(form({ avatarUrl: " https://x.example/a.png " }), "https://x.example/a.png"), false);
});

test("a changed avatar URL is checked and sent", () => {
  const f = form({ avatarUrl: "https://cdn.example.com/me.png" });
  assert.equal(validateProfileForm(f, UPLOADED), "");
  assert.equal(profileUpdatePayload(f, UPLOADED).avatarUrl, "https://cdn.example.com/me.png");
});

test("clearing the avatar field sends null", () => {
  assert.equal(profileUpdatePayload(form({ avatarUrl: "  " }), UPLOADED).avatarUrl, null);
});

test("invalid changes are reported with the same messages as before", () => {
  assert.equal(validateProfileForm(form({ firstName: "A" }), null), "First name must be between 2 and 50 characters.");
  assert.equal(validateProfileForm(form({ lastName: "x".repeat(51) }), null), "Last name must be between 2 and 50 characters.");
  assert.equal(validateProfileForm(form({ bio: "x".repeat(501) }), null), "Bio must be 500 characters or fewer.");
  assert.equal(validateProfileForm(form({ avatarUrl: "not a url" }), null), "Enter a valid avatar URL.");
  assert.equal(validateProfileForm(form({ avatarUrl: "ftp://x.example/a.png" }), null), "Avatar must use an HTTP or HTTPS URL.");
  assert.equal(validateProfileForm(form({ avatarUrl: `https://x.example/${"a".repeat(2050)}` }), null), "Avatar URL is too long.");
  // A typed server path is not accepted as a new URL.
  assert.equal(validateProfileForm(form({ avatarUrl: "/uploads/avatars/9/other.png" }), UPLOADED), "Enter a valid avatar URL.");
});

test("the payload matches what the server accepts", () => {
  const p = profileUpdatePayload(form({ firstName: "  Abeba ", bio: "  hi  " }), null);
  assert.deepEqual(p, { firstName: "Abeba", lastName: "Kebede", bio: "hi" });
  assert.equal(profileUpdatePayload(form(), null).bio, null);
});
