import { webcrypto } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { lock, totp, unlock } from "./demoCrypto";

// jsdom has no crypto.subtle
vi.stubGlobal("crypto", webcrypto);

describe("landing demos", () => {
  it("makes the codes in RFC 6238's test table", async () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(await totp(secret, 59_000)).toBe("287082");
    expect(await totp(secret, 1_111_111_109_000)).toBe("081804");
    expect(await totp(secret, 2_000_000_000_000)).toBe("279037");
  });

  it("opens with the right password only", async () => {
    const locked = await lock("maple", "correct horse");
    expect(locked.shown).not.toContain("maple");
    expect(await unlock(locked, "correct horse")).toBe("maple");
    expect(await unlock(locked, "wrong")).toBeNull();
  });
});
