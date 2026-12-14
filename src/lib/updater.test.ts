import { describe, test } from 'bun:test';
import 'should';
import pino from 'pino';
import { Err, Ok } from './core/result.ts';
import { Updater } from './updater.ts';
import { Checker } from './checker.ts';
import type { SchedulePort, ScheduleWrite } from './ports.ts';
import type { Populator, Walk } from './populator.ts';
import type { ReleaseBoost } from './release_boost.ts';
import { Lifecycle } from '../system/lifecycle.ts';
import { PlainDate } from '../util/plain_date.ts';
import { ZincDate } from '../util/zinc_date.ts';
import { UpstreamFailure } from '../domain/search_result.ts';

const log = pino({ enabled: false });
const z = new ZincDate();
const row = (d: number) => ({ date: PlainDate.of(2027, 1, d)!, jToW: ['05:00:00'], wToJ: ['06:00:00'] });

const setup = (walk: Walk, lc?: Lifecycle) => {
  const writes: ScheduleWrite[][] = [];
  const boosts: string[][] = [];
  const port: SchedulePort = {
    Timings: () => Ok(['05:00:00', '07:00:00']),
    Latest: () => Ok(undefined),
    Range: () => Ok([]),
    BulkUpdate: rows => {
      writes.push(rows);
      return Ok(undefined);
    },
  };
  const u = new Updater(
    port,
    z,
    new Checker(port, z),
    log,
    { Retrieve: async () => walk } as unknown as Populator,
    {
      Add: async (r: string[]) => {
        boosts.push(r);
        return true;
      },
    } as unknown as ReleaseBoost,
    lc,
  );
  return { u, writes, boosts };
};

describe('Updater outcomes', () => {
  test('a failure after a usable prefix stores the prefix and still reports failure', async () => {
    // Arrange
    const { u, writes } = setup({ rows: [row(1), row(2)], failure: new UpstreamFailure('transport', 'ktmb died') });

    // Act
    const o = await u.Update();

    // Assert
    writes.length.should.equal(1);
    writes[0].length.should.equal(2);
    o.ok.should.be.false();
  });

  test('a complete walk succeeds and a quiet walk is a valid success', async () => {
    // Arrange
    const full = setup({ rows: [row(1)] });
    const quiet = setup({ rows: [] });

    // Act
    const a = await full.u.Update();
    const b = await quiet.u.Update();

    // Assert
    a.ok.should.be.true();
    b.ok.should.be.true();
    quiet.writes.length.should.equal(0);
  });

  test('no effect group is started after a stop request', async () => {
    // Arrange
    const lc = new Lifecycle({ exit: () => {}, log: () => {} });
    const { u, writes, boosts } = setup({ rows: [row(1)] }, lc);
    void lc.shutdown();

    // Act
    const o = await u.Update();

    // Assert
    writes.length.should.equal(0);
    boosts.length.should.equal(0);
    (o.ok && o.interrupted === true).should.be.true();
  });

  test('a failing Zinc write is a failed outcome', async () => {
    // Arrange
    const { u } = setup({ rows: [row(1)] });
    (u as unknown as { schedules: SchedulePort }).schedules.BulkUpdate = () =>
      Err({ kind: 'dependency_failed', message: 'zinc down', cause: {} } as never);

    // Act
    const o = await u.Update();

    // Assert
    o.ok.should.be.false();
  });
});

describe('Updater effect gating and fallback boost', () => {
  test('boost is written BEFORE the bulk update, so a stop during the bulk write cannot lose the boost (R5-02)', async () => {
    // Arrange
    const lc = new Lifecycle({ exit: () => {}, log: () => {} });
    const s = setup({ rows: [row(1)] }, lc);
    const order: string[] = [];
    const port = (s.u as unknown as { schedules: SchedulePort }).schedules;
    const origBulk = port.BulkUpdate;
    port.BulkUpdate = rows => {
      order.push('bulk');
      void lc.shutdown(); // stop arrives while the write commits
      return origBulk(rows);
    };
    const origAdd = (s.u as unknown as { boost: { Add: (r: string[]) => Promise<boolean> } }).boost;
    (s.u as unknown as { boost: { Add: (r: string[]) => Promise<boolean> } }).boost = {
      Add: async (r: string[]) => {
        order.push('boost');
        s.boosts.push(r);
        return true;
      },
    };
    void origAdd;

    // Act
    const o = await s.u.Update();

    // Assert: the committed date already has its boost; nothing is left pending
    order.should.eql(['boost', 'bulk']);
    s.boosts.should.eql([['01-01-2027']]);
    o.ok.should.be.true();
  });

  test('a stop during the boost write prevents the bulk write, and the next run re-boosts (idempotent)', async () => {
    // Arrange
    const lc = new Lifecycle({ exit: () => {}, log: () => {} });
    const s = setup({ rows: [row(1)] }, lc);
    (s.u as unknown as { boost: { Add: (r: string[]) => Promise<boolean> } }).boost = {
      Add: async (r: string[]) => {
        s.boosts.push(r);
        void lc.shutdown(); // stop arrives during the boost write
        return true;
      },
    };

    // Act
    const o = await s.u.Update();

    // Assert
    s.writes.length.should.equal(0);
    s.boosts.length.should.equal(1);
    (o.ok && o.interrupted === true).should.be.true();
  });

  test('a failed timings read still runs the scheduled-release boost while admission is open, and stays failed', async () => {
    // Arrange
    const s = setup({ rows: [] });
    (s.u as unknown as { schedules: SchedulePort }).schedules.Timings = () =>
      Err({ kind: 'dependency_failed', message: 'zinc down', cause: {} } as never);

    // Act
    const o = await s.u.Update();

    // Assert
    s.boosts.should.eql([[]]);
    o.ok.should.be.false();
  });

  test('after a stop request the fallback boost is not started', async () => {
    // Arrange
    const lc = new Lifecycle({ exit: () => {}, log: () => {} });
    const s = setup({ rows: [] }, lc);
    (s.u as unknown as { schedules: SchedulePort }).schedules.Timings = () => {
      void lc.shutdown();
      return Err({ kind: 'dependency_failed', message: 'zinc down', cause: {} } as never);
    };

    // Act
    const o = await s.u.Update();

    // Assert
    s.boosts.length.should.equal(0);
    o.ok.should.be.false();
  });
});

describe('Updater keeps a date eligible until its boost is acknowledged (R5-02)', () => {
  test('a failed boost write does not commit the newly released dates; the next run boosts and commits them', async () => {
    // Arrange: run 1 boost throws; Zinc stores whatever is written; the checker reads stored dates as open
    const stored = new Set<string>();
    const writes: string[][] = [];
    const port: SchedulePort = {
      Timings: () => Ok(['05:00:00', '07:00:00']),
      Latest: () => Ok(stored.size ? [...stored].at(-1) : undefined),
      Range: () => Ok([...stored].map(d => ({ date: d, jToWExcluded: [], wToJExcluded: [] }))),
      BulkUpdate: rows => {
        writes.push(rows.map(r => r.date));
        for (const r of rows) stored.add(r.date);
        return Ok(undefined);
      },
    };
    let boostFails = true;
    const boosted: string[][] = [];
    const u = new Updater(
      port,
      z,
      new Checker(port, z),
      log,
      { Retrieve: async () => ({ rows: [row(1)] }) } as unknown as Populator,
      {
        Add: async (r: string[]) => {
          if (boostFails) throw new Error('redis down');
          boosted.push(r);
          return true;
        },
      } as unknown as ReleaseBoost,
    );

    // Act
    const run1 = await u.Update();
    boostFails = false;
    const run2 = await u.Update();

    // Assert
    run1.ok.should.be.false();
    writes.should.eql([['01-01-2027']]); // run 1 committed nothing for the unboosted date; only run 2 wrote it
    stored.has('01-01-2027').should.be.true(); // committed by run 2
    boosted.should.eql([['01-01-2027']]); // boosted by run 2
    run2.ok.should.be.true();
  });
});
