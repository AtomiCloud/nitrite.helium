import { describe, test } from 'bun:test';
import 'should';
import { Lifecycle } from './lifecycle.ts';

const mk = (o: ConstructorParameters<typeof Lifecycle>[0] = {}) => {
  const exits: number[] = [];
  const logs: string[] = [];
  const lc = new Lifecycle({
    exit: c => exits.push(c),
    log: m => logs.push(m),
    ...o,
  });
  return { lc, exits, logs };
};

describe('Lifecycle', () => {
  test('shutdown stops new work, closes in reverse order and exits once', async () => {
    // Arrange
    const { lc, exits } = mk();
    const order: string[] = [];
    lc.onClose('telemetry', async () => void order.push('telemetry'));
    lc.onClose('redis', async () => void order.push('redis'));

    // Act
    await Promise.all([lc.shutdown(), lc.shutdown()]);

    // Assert
    lc.stopping.should.be.true();
    order.should.eql(['redis', 'telemetry']);
    exits.should.eql([0]);
  });

  test('waits for in-flight work before closing', async () => {
    // Arrange
    const { lc } = mk();
    const order: string[] = [];
    let finish!: () => void;
    lc.track(
      new Promise<void>(res => {
        finish = res;
      }).then(() => void order.push('work')),
    );
    lc.onClose('redis', async () => void order.push('redis'));

    // Act
    const p = lc.shutdown();
    finish();
    await p;

    // Assert
    order.should.eql(['work', 'redis']);
  });

  test('drain is bounded: a hung operation does not block close or exit', async () => {
    // Arrange
    const { lc, exits } = mk({ drainMs: 5 });
    lc.track(new Promise<void>(() => {}));
    let closed = false;
    lc.onClose('redis', async () => {
      closed = true;
    });

    // Act
    await lc.shutdown();

    // Assert
    closed.should.be.true();
    exits.should.eql([1]);
  });

  test('a hanging or failing closer is bounded and does not stop the others', async () => {
    // Arrange
    const { lc, exits, logs } = mk({ closeMs: 5 });
    let flushed = false;
    lc.onClose('telemetry', async () => {
      flushed = true;
    });
    lc.onClose('redis', () => new Promise<void>(() => {}));
    lc.onClose('other', async () => {
      throw new Error('boom');
    });

    // Act
    await lc.shutdown();

    // Assert
    flushed.should.be.true();
    exits.should.eql([1]);
    logs.some(l => l.includes('redis did not close')).should.be.true();
    logs.some(l => l.includes('other failed to close')).should.be.true();
  });

  test('sleep returns early on stop (fixture-backed cancellation of a loop)', async () => {
    // Arrange
    const { lc } = mk();
    let iterations = 0;
    const loop = (async () => {
      while (!lc.stopping) {
        iterations++;
        await lc.sleep(60_000);
      }
    })();

    // Act
    await Promise.resolve();
    await lc.shutdown();
    await loop;

    // Assert
    iterations.should.equal(1);
  });

  test('exit from a command does not wait on that command', async () => {
    // Arrange
    const { lc, exits } = mk({ drainMs: 60_000 });
    const command = lc.track(lc.exit(0));

    // Act
    await command;

    // Assert
    exits.should.eql([0]);
  });

  test('install wires SIGTERM and SIGINT to shutdown', async () => {
    // Arrange
    const { lc, exits } = mk();
    const handlers: Record<string, () => void> = {};
    const proc = {
      on: (s: string, h: () => void) => {
        handlers[s] = h;
        return proc;
      },
    } as unknown as NodeJS.Process;

    // Act
    lc.install(proc);
    handlers.SIGTERM();
    await lc.shutdown();

    // Assert
    Object.keys(handlers).sort().should.eql(['SIGINT', 'SIGTERM']);
    exits.should.eql([0]);
  });
});

describe('Lifecycle deadline and readiness', () => {
  test('stop hooks (mark unready) run synchronously when a stop begins, before draining', async () => {
    // Arrange
    const { lc } = mk();
    const events: string[] = [];
    lc.onStop(() => events.push('unready'));
    lc.track(Promise.resolve().then(() => events.push('work-done')));

    // Act
    const p = lc.shutdown();
    events.push('after-call');
    await p;

    // Assert
    events.slice(0, 2).should.eql(['unready', 'after-call']);
  });

  test('one overall deadline caps drain plus closers, and a timeout is not a clean exit', async () => {
    // Arrange
    const { lc, exits } = mk({ drainMs: 30, closeMs: 30, totalMs: 40 });
    lc.track(new Promise<void>(() => {}));
    lc.onClose('slow', () => new Promise<void>(() => {}));
    const t0 = Date.now();

    // Act
    await lc.shutdown(0);

    // Assert
    (Date.now() - t0 < 120).should.be.true();
    exits.should.eql([1]);
  });
});
