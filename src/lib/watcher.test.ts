import { describe, test } from 'bun:test';
import 'should';
import pino from 'pino';
import { Watcher } from './watcher.ts';
import { Lifecycle } from '../system/lifecycle.ts';
import { PlainDate } from '../util/plain_date.ts';
import { ZincDate } from '../util/zinc_date.ts';
import { UpstreamFailure } from '../domain/search_result.ts';
import type { SearcherBuilder } from '../domain/searcher/builder.ts';
import type { IScheduleSearcher } from '../domain/interface.ts';

const log = pino({ enabled: false });
const day = PlainDate.of(2027, 1, 1)!;

const build = (search: IScheduleSearcher['Search'], publish: () => Promise<number>, delay = 0) => {
  const lc = new Lifecycle({ exit: () => {}, log: () => {} });
  const builder = { BuildStateless: async () => ({ Search: search }) } as unknown as SearcherBuilder;
  const redis = { publish } as unknown as import('ioredis').default;
  return new Watcher({ delay }, log, redis, builder, new ZincDate(), lc);
};

describe('Watcher outcomes', () => {
  test('a window with no successful poll is a failed run, not "done"', async () => {
    // Arrange
    const w = build(
      async () => ({ ok: false, error: new UpstreamFailure('transport', 'ktmb down') }),
      async () => 1,
      1,
    );

    // Act: a 0 s window ends before the failure threshold
    const o = await w.Watch(day, Date.now() - 10, 0, 'JToW');

    // Assert
    o.ok.should.be.false();
  });

  test('an idle date (empty schedule, successful publish) is a success', async () => {
    // Arrange
    let published = 0;
    const w = build(
      async () => ({ ok: true, value: [] }),
      async () => {
        published++;
        return 1;
      },
    );
    const start = Date.now();

    // Act
    const o = await w.Watch(day, start, 0.01, 'JToW');

    // Assert: window closes after >=1 successful poll
    published.should.be.above(0);
    o.ok.should.be.true();
  });

  test('more than 10 consecutive failures fail early', async () => {
    // Arrange
    const w = build(
      async () => ({ ok: false, error: new UpstreamFailure('transport', 'down') }),
      async () => 1,
    );

    // Act
    const o = await w.Watch(day, Date.now(), 60, 'JToW');

    // Assert
    o.ok.should.be.false();
  });
});

describe('Watcher stop between the awaits', () => {
  test('a stop requested during the search prevents the publish', async () => {
    // Arrange
    let published = 0;
    const lc = new Lifecycle({ exit: () => {}, log: () => {} });
    const builder = {
      BuildStateless: async () => ({
        Search: async () => {
          void lc.shutdown(); // stop arrives while the search is in flight
          return { ok: true as const, value: [] };
        },
      }),
    } as unknown as SearcherBuilder;
    const redis = {
      publish: async () => {
        published++;
        return 1;
      },
    } as unknown as import('ioredis').default;
    const w = new Watcher({ delay: 0 }, log, redis, builder, new ZincDate(), lc);

    // Act
    const o = await w.Watch(day, Date.now(), 60, 'JToW');

    // Assert
    published.should.equal(0);
    (o.ok && o.interrupted === true).should.be.true();
  });
});

describe('Watcher transport-point admission', () => {
  test('a publish refused at the transport command (stop pending) yields an interrupted run, not a failure', async () => {
    // Arrange
    const w = build(
      async () => ({ ok: true, value: [] }),
      async () => null as unknown as number,
    );

    // Act
    const o = await w.Watch(day, Date.now(), 60, 'JToW');

    // Assert
    (o.ok && o.interrupted === true).should.be.true();
  });
});
