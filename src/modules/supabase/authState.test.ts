import { describe, expect, it } from "vitest";
import type { User } from "@supabase/supabase-js";
import { deriveSignUpOutcome, mapSupabaseUser } from "./service";

function makeFakeUser(overrides: Partial<User> = {}): User {
  return {
    id: "00000000-0000-0000-0000-000000000111",
    app_metadata: {},
    user_metadata: { display_name: "Ada Explorer" },
    aud: "authenticated",
    created_at: "2026-12-04T12:00:00Z",
    email: "ada@example.com",
    is_anonymous: false,
    ...overrides,
  } as User;
}

describe("Workstream A: Registration & Session Stabilization", () => {
  it("never reports a signed-in registered participant when email confirmation is pending (session === null)", () => {
    const outcome = deriveSignUpOutcome(
      {
        user: makeFakeUser({ email_confirmed_at: undefined }),
        session: null,
      },
      "Ada@Example.com"
    );

    expect(outcome.sessionActive).toBe(false);
    expect(outcome.user).toBeNull();
    expect(outcome.emailConfirmationRequired).toBe(true);
    expect(outcome.pendingEmail).toBe("ada@example.com");
    expect(outcome.alreadyRegisteredHint).toBe(false);
  });

  it("activates registered participant state strictly when a valid session access_token is returned", () => {
    const user = makeFakeUser({ email_confirmed_at: "2026-12-04T12:05:00Z" });
    const outcome = deriveSignUpOutcome(
      {
        user,
        session: { access_token: "jwt.active.token", user },
      },
      "ada@example.com"
    );

    expect(outcome.sessionActive).toBe(true);
    expect(outcome.emailConfirmationRequired).toBe(false);
    expect(outcome.pendingEmail).toBeNull();
    expect(outcome.user?.participationState).toBe("registered");
    expect(outcome.user?.displayName).toBe("Ada Explorer");
  });

  it("detects Supabase obfuscated duplicate-email signup response (empty identities, null session)", () => {
    const outcome = deriveSignUpOutcome(
      {
        user: makeFakeUser({ identities: [] }),
        session: null,
      },
      "ada@example.com"
    );

    expect(outcome.sessionActive).toBe(false);
    expect(outcome.user).toBeNull();
    expect(outcome.emailConfirmationRequired).toBe(true);
    expect(outcome.alreadyRegisteredHint).toBe(true);
  });

  it("preserves anonymous guest classification and pendingEmailChange metadata during guest upgrade", () => {
    const guest = mapSupabaseUser(
      makeFakeUser({
        is_anonymous: true,
        email: undefined,
        new_email: "ada@example.com",
        user_metadata: { display_name: "Guest Ada" },
      })
    );

    expect(guest?.participationState).toBe("anonymous_authenticated");
    expect(guest?.isAnonymous).toBe(true);
    expect(guest?.pendingEmailChange).toBe("ada@example.com");
  });
});
