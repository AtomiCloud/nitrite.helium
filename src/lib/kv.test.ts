import { describe, test } from 'bun:test';
import 'should';
import Redis from 'ioredis';
import { LazyKv } from './kv.ts';
import { loadRedis } from '../constructors.ts';
import type { RootConfig } from '../config/root.config.ts';

const client = () =>
  new Redis({ host: '127.0.0.1', port: 1, lazyConnect: true, maxRetriesPerRequest: 0, enableOfflineQueue: false });

describe('LazyKv', () => {
  test('construction opens no connection; closing a never-opened client is a clean no-op', async () => {
    // Arrange
    const kv = new LazyKv(client());

    // Act
    const openedBefore = kv.opened;
    await kv.close();

    // Assert
    openedBefore.should.be.false();
  });

  test('loadRedis builds clients that stay unconnected until the first command (admission can run first)', async () => {
    // Arrange
    const cfg = {
      kv: new Map([
        [
          'live',
          {
            endpoints: new Map([['0', '127.0.0.1:1']]),
            password: '',
            autoResubscribe: false,
            commandTimeout: 100,
            connectTimeout: 100,
            enableAutoPipelining: false,
            readOnly: false,
          },
        ],
      ]),
    } as unknown as RootConfig;

    // Act
    const kv = loadRedis(cfg).get('live')!;

    // Assert
    kv.opened.should.be.false();
    await kv.close();
  });

  test('the first command opens the connection, exactly once, before the command is issued', async () => {
    // Arrange
    const events: string[] = [];
    const fake = {
      status: 'wait',
      connect: async () => {
        events.push('connect');
        fake.status = 'ready';
      },
      get: async () => {
        events.push('get');
        return null;
      },
    };
    const kv = new LazyKv(fake as never);

    // Act
    await Promise.all([kv.get('a'), kv.get('b')]);

    // Assert
    events.should.eql(['connect', 'get', 'get']);
    kv.opened.should.be.true();
  });
});

describe('LazyKv recovery and transport-point admission', () => {
  const fakeRedis = (connect: () => Promise<void>) => {
    const f = {
      status: 'wait' as string,
      published: [] as string[],
      connect,
      publish: async (_c: string, m: string) => {
        f.published.push(m);
        return 1;
      },
      get: async () => null,
    };
    return f;
  };

  test('a failed first connection does not poison later commands once the client is usable (R6-01)', async () => {
    // Arrange
    let attempt = 0;
    const f = fakeRedis(async () => {
      attempt++;
      if (attempt === 1) {
        f.status = 'end';
        throw new Error('ECONNREFUSED');
      }
      f.status = 'ready';
    });
    const kv = new LazyKv(f as never);

    // Act
    const first = await kv.publish('c', 'm1').then(
      () => 'ok',
      () => 'failed',
    );
    const second = await kv.publish('c', 'm2');

    // Assert
    first.should.equal('failed');
    (second as number).should.equal(1);
    f.published.should.eql(['m2']);
  });

  test('already-ready client is used directly with no reconnect', async () => {
    // Arrange
    let connects = 0;
    const f = fakeRedis(async () => {
      connects++;
    });
    f.status = 'ready';
    const kv = new LazyKv(f as never);

    // Act
    await kv.publish('c', 'm');

    // Assert
    connects.should.equal(0);
  });

  test('a stop that arrives while the first connection is pending prevents the publish (R6-02)', async () => {
    // Arrange
    let release!: () => void;
    const gate = new Promise<void>(res => {
      release = res;
    });
    const f = fakeRedis(async () => {
      await gate;
      f.status = 'ready';
    });
    let stopping = false;
    const kv = new LazyKv(f as never, () => !stopping);

    // Act: start the publish, stop during the connection wait, then let the connection finish
    const p = kv.publish('c', 'm');
    stopping = true;
    release();
    const sent = await p;

    // Assert
    (sent === null).should.be.true();
    f.published.should.eql([]);
  });
});

describe('LazyKv leaves recovery to the driver (R7-01)', () => {
  const mk = (status: string, now = () => 0) => {
    let connects = 0;
    const f = {
      status,
      connect: async () => {
        connects++;
        f.status = 'ready';
      },
      publish: async () => 1,
    };
    const kv = new LazyKv(f as never, () => true, 1000, now);
    return { f, kv, connects: () => connects };
  };

  test('while the driver is connecting or has a reconnect scheduled, connect() is never called by the wrapper', async () => {
    // Arrange / Act / Assert
    for (const s of ['connect', 'connecting', 'reconnecting', 'close']) {
      const { kv, connects } = mk(s);
      await kv.publish('c', 'm');
      connects().should.equal(0);
    }
  });

  test('a terminal client is restarted at most once per backoff window', async () => {
    // Arrange
    let t = 0;
    const { f, kv, connects } = mk('end', () => t);

    // Act
    await kv.publish('c', 'm'); // restart allowed
    f.status = 'end'; // ends again
    t = 500;
    const early = await kv.publish('c', 'm').then(
      () => 'sent',
      e => (e as Error).message,
    );
    f.status = 'end';
    t = 1500;
    await kv.publish('c', 'm'); // backoff elapsed

    // Assert
    early.should.containEql('restart backoff');
    connects().should.equal(2);
  });
});

describe('auto-pipelining is excluded from the effectful client (R6-02)', () => {
  test('loadRedis refuses enableAutoPipelining=true and every shipped base config has it off', async () => {
    // Arrange
    const mkCfg = (auto: boolean) =>
      ({
        kv: new Map([
          [
            'live',
            {
              endpoints: new Map([['0', '127.0.0.1:1']]),
              password: '',
              autoResubscribe: false,
              commandTimeout: 100,
              connectTimeout: 100,
              enableAutoPipelining: auto,
              readOnly: false,
            },
          ],
        ]),
      }) as unknown as RootConfig;

    // Act / Assert
    (() => loadRedis(mkCfg(true))).should.throw(/enableAutoPipelining/);
    for (const dir of ['config/app', 'infra/cron_chart/app', 'infra/root_chart/app']) {
      const text = await Bun.file(`${dir}/config.yaml`).text();
      text.should.match(/enableAutoPipelining: false/);
      text.should.not.match(/enableAutoPipelining: true/);
    }
  });
});
