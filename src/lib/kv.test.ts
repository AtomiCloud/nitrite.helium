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
