import { describe, test } from 'bun:test';
import 'should';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = async (env: Record<string, string>, ready: string) => {
  const p = Bun.spawn(['bun', 'run', 'src/index.ts', 'wait'], {
    env: {
      PATH: process.env.PATH ?? '',
      HOME: process.env.HOME ?? '',
      LANDSCAPE: 'lapras',
      HELIUM_READY_FILE: ready,
      ...env,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const timer = setTimeout(() => p.kill(), 15_000);
  const code = await p.exited;
  clearTimeout(timer);
  return code;
};

describe('failed startup keeps the readiness marker absent', () => {
  test('a bad final Logto binding aborts before readiness is published', async () => {
    // Arrange
    const dir = mkdtempSync(join(tmpdir(), 'helium-ready-'));
    const ready = join(dir, 'ready');

    // Act: the default config has no client credentials, so LogtoAuth rejects the binding
    const code = await run({}, ready);

    // Assert
    code.should.not.equal(0);
    existsSync(ready).should.be.false();
    rmSync(dir, { recursive: true, force: true });
  });

  test('an invalid explicit override also aborts startup without a marker', async () => {
    // Arrange
    const dir = mkdtempSync(join(tmpdir(), 'helium-ready-'));
    const ready = join(dir, 'ready');

    // Act
    const code = await run(
      {
        NITRITE_AUTH__CLIENT_ID: 'id',
        NITRITE_AUTH__CLIENT_SECRET: 'secret',
        NITRITE_AUTH__TIMEOUT_SECONDS: 'abc',
      },
      ready,
    );

    // Assert
    code.should.not.equal(0);
    existsSync(ready).should.be.false();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('auth not configured yet (G13)', () => {
  const skipLog = 'auth not configured, skipping';
  const runOut = async (env: Record<string, string>, ready: string) => {
    const p = Bun.spawn(['bun', 'run', 'src/index.ts', 'wait'], {
      env: {
        PATH: process.env.PATH ?? '',
        HOME: process.env.HOME ?? '',
        LANDSCAPE: 'lapras',
        HELIUM_READY_FILE: ready,
        ...env,
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const timer = setTimeout(() => p.kill(), 15_000);
    const code = await p.exited;
    clearTimeout(timer);
    const out = (await new Response(p.stdout).text()) + (await new Response(p.stderr).text());
    return { code, out };
  };

  test('empty prefixed client id/secret exit 0 with one skip log and no readiness marker', async () => {
    // Arrange
    const dir = mkdtempSync(join(tmpdir(), 'helium-ready-'));
    const ready = join(dir, 'ready');

    // Act
    const r = await runOut({ HELIUM_NITRITE_AUTH__CLIENT_ID: '', HELIUM_NITRITE_AUTH__CLIENT_SECRET: '' }, ready);

    // Assert
    r.code.should.equal(0);
    r.out.split(skipLog).length.should.equal(2); // exactly one occurrence
    existsSync(ready).should.be.false();
    rmSync(dir, { recursive: true, force: true });
  });

  test('only the secret empty is also skipped; a mistyped (absent) name still fails', async () => {
    // Arrange
    const dir = mkdtempSync(join(tmpdir(), 'helium-ready-'));
    const ready = join(dir, 'ready');

    // Act
    const half = await runOut({ HELIUM_NITRITE_AUTH__CLIENT_ID: 'id', HELIUM_NITRITE_AUTH__CLIENT_SECRET: '' }, ready);
    const absent = await runOut({ HELIUM_NITRITE_AUTH__CLIENT_IDD: '' }, ready);

    // Assert
    half.code.should.equal(0);
    half.out.should.containEql(skipLog);
    absent.code.should.not.equal(0);
    absent.out.should.not.containEql(skipLog);
    rmSync(dir, { recursive: true, force: true });
  });
});
