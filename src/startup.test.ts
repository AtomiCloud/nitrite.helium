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
