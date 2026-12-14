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
  test('a stop during the bulk update prevents the (new) boost write', async () => {
    // Arrange
    const lc = new Lifecycle({ exit: () => {}, log: () => {} });
    const s = setup({ rows: [row(1)] }, lc);
    const orig = (s.u as unknown as { schedules: SchedulePort }).schedules.BulkUpdate;
    (s.u as unknown as { schedules: SchedulePort }).schedules.BulkUpdate = rows => {
      void lc.shutdown(); // stop arrives during the write
      return orig(rows);
    };

    // Act
    const o = await s.u.Update();

    // Assert
    s.writes.length.should.equal(1);
    s.boosts.length.should.equal(0);
    o.ok.should.be.false(); // newly released dates were not boosted: reported, not silent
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
