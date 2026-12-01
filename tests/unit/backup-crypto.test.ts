import { describe, expect, it } from "vitest";
import { BackupError, decryptBackup, encryptBackup, readBackupHeader } from "@/lib/backup-crypto";

// Fictional payloads only. Low iteration count (the minimum accepted) keeps the tests fast; the app uses 600,000.
const IT = 100_000;
const PASS = "fictional passphrase";
const payload = new TextEncoder().encode("SQLite format 3\0 fictional database bytes ".repeat(200));
const fails = async (p: Promise<unknown>, code: BackupError["code"]) => {
  await expect(p).rejects.toBeInstanceOf(BackupError);
  await expect(p).rejects.toMatchObject({ code });
};

describe("backup-crypto@1 (same code in the browser and in Node / the Windows app)", () => {
  it("round-trips and keeps metadata; the header is readable without the passphrase", async () => {
    const file = await encryptBackup(payload, PASS, { kind: "sqlite", meta: { app: "test" }, iterations: IT, now: new Date("2026-01-02T03:04:05Z") });
    const { header } = readBackupHeader(file);
    expect(header).toMatchObject({ format: 1, kind: "sqlite", created: "2026-01-02T03:04:05.000Z", kdf: { name: "PBKDF2", hash: "SHA-256", iterations: IT }, cipher: { name: "AES-GCM" } });
    const out = await decryptBackup(file, PASS);
    expect(out.payload).toEqual(payload);
    expect(out.meta).toMatchObject({ app: "test", bytes: payload.length });
    expect(new TextDecoder().decode(file)).not.toContain("fictional database"); // nothing readable in the file
  });

  it("uses a fresh salt and IV each time", async () => {
    const a = readBackupHeader(await encryptBackup(payload, PASS, { kind: "sqlite", iterations: IT })).header;
    const b = readBackupHeader(await encryptBackup(payload, PASS, { kind: "sqlite", iterations: IT })).header;
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.iv).not.toBe(b.cipher.iv);
  });

  it("refuses a wrong passphrase, a changed byte, a cut-off file, a changed header and a non-backup", async () => {
    const file = await encryptBackup(payload, PASS, { kind: "sqlite", iterations: IT });
    await fails(decryptBackup(file, "another fictional passphrase"), "auth");
    const flipped = file.slice(); const at = flipped.length - 30; flipped[at] = flipped[at]! ^ 1;
    await fails(decryptBackup(flipped, PASS), "auth");
    await fails(decryptBackup(file.slice(0, file.length - 64), PASS), "auth");
    // Change one character inside the public header ("sqlite" → "sqlitE"): still valid JSON, but authenticated.
    const tampered = file.slice();
    const at2 = new TextDecoder("latin1").decode(file.subarray(0, 600)).indexOf('"kind":"sqlite"') + '"kind":"sqlit'.length;
    tampered[at2] = "E".charCodeAt(0);
    expect(readBackupHeader(tampered).header.kind).toBe("sqlitE");
    await fails(decryptBackup(tampered, PASS), "auth");
    await fails(decryptBackup(new TextEncoder().encode("not a backup at all"), PASS), "not_backup");
  });

  it("refuses short passphrases and out-of-range iteration counts", async () => {
    await expect(encryptBackup(payload, "short", { kind: "sqlite" })).rejects.toMatchObject({ code: "passphrase" });
    const file = await encryptBackup(payload, PASS, { kind: "sqlite", iterations: IT });
    const s = new TextDecoder("latin1").decode(file);
    const weak = Uint8Array.from(s.replace(`"iterations":${IT}`, `"iterations":${String(1).padStart(String(IT).length, "0")}`), (c) => c.charCodeAt(0));
    expect(() => readBackupHeader(weak)).toThrow(BackupError);
  });
});
