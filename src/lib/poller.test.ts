import { describe, test } from 'bun:test';
import 'should';
import pino from 'pino';
import { Poller, toTiming } from './poller.ts';
import { Lifecycle } from '../system/lifecycle.ts';
import { PlainDate } from '../util/plain_date.ts';
import { ZincDate } from '../util/zinc_date.ts';
import type { KeyValue } from './kv.ts';

describe('toTiming', () => {
  test('maps departure time to available seats', () => {
    // Arrange
    const sch = [
      { departure_time: '08:00', available_seats: 3 },
      { departure_time: '09:00', available_seats: 0 },
    ];

    // Act
    const t = toTiming(sch);

    // Assert
    t.should.eql({ '08:00': 3, '09:00': 0 });
  });

  test('a duplicate departure keeps the later row', () => {
    // Arrange
    const sch = [
      { departure_time: '08:00', available_seats: 3 },
      { departure_time: '08:00', available_seats: 7 },
    ];

    // Act
    const t = toTiming(sch);

    // Assert
    t['08:00'].should.equal(7);
  });
});

describe('Poller stop between the awaits', () => {
  test('a stop requested during the search prevents the publish', async () => {
    // Arrange
    const lc = new Lifecycle({ exit: () => {}, log: () => {} });
    let published = 0;
    const redis = {
      publish: async () => {
        published++;
        return 1;
      },
    } as unknown as KeyValue;
    const poller = new Poller(pino({ enabled: false }), redis, new ZincDate(), lc);
    const searcher = {
      Search: async () => {
        void lc.shutdown(); // stop arrives while the search is in flight
        return { ok: true as const, value: [] };
      },
    };

    // Act
    const r = await poller.Poll(searcher, 'l', PlainDate.of(2027, 1, 1)!, 'JToW', Date.now(), 60_000, 0);

    // Assert
    published.should.equal(0);
    r.polls.should.equal(0);
  });
});

describe('Poller transport-point admission', () => {
  test('a publish the KV refuses to send (stop pending at the transport command) ends the stream without counting a failure', async () => {
    // Arrange
    const redis = { publish: async () => null } as unknown as KeyValue;
    const lc = new Lifecycle({ exit: () => {}, log: () => {} });
    const poller = new Poller(pino({ enabled: false }), redis, new ZincDate(), lc);
    const searcher = { Search: async () => ({ ok: true as const, value: [] }) };

    // Act
    const r = await poller.Poll(searcher, 'l', PlainDate.of(2027, 1, 1)!, 'JToW', Date.now(), 60_000, 0);

    // Assert
    r.fails.should.equal(0);
  });
});
