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
