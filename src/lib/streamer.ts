import type { PlainDate } from '../util/plain_date.ts';
import type { Logger } from 'pino';
import type { SearcherBuilder } from '../domain/searcher/builder.ts';
import type { From, StreamSpec } from '../domain/interface.ts';
import type { ZincDate } from '../util/zinc_date.ts';
import type { Poller } from './poller.ts';

// One polling stream: a transport/mode config bound to a date + direction.
interface WatchEntry {
  d: PlainDate;
  from: From;
  spec: StreamSpec;
}

// Per-stream tally printed at the end so we can confirm polling happened.
interface StreamTally {
  date: string;
  from: From;
  mode: StreamSpec['mode'];
  type: StreamSpec['type'];
  polls: number;
  fails: number;
}

/**
 * Runs the deterministic poller table: builds one searcher per entry and runs
 * them all in parallel, each against its own date+direction with its own
 * proxy/delay/spoof. One failing stream never kills the others. At the end
 * (whether streams succeeded, failed, or gave up) it prints a per-stream poll
 * tally so we can verify each date/direction/transport was polling.
 */
class Streamer {
  constructor(
    private readonly logger: Logger,
    private readonly builder: SearcherBuilder,
    private readonly poller: Poller,
    private readonly zincDate: ZincDate,
  ) {}

  async Run(entries: WatchEntry[], startTime: number, durationMs: number, dryRun = false): Promise<void> {
    this.logger.info({ count: entries.length, dryRun }, 'Starting streams');

    const tallies = await Promise.all(
      entries.map(async (e, idx) => {
        const label = `${e.spec.mode}/${e.spec.type}:${e.from}#${idx}`;
        const base: StreamTally = {
          date: this.zincDate.to(e.d),
          from: e.from,
          mode: e.spec.mode,
          type: e.spec.type,
          polls: 0,
          fails: 0,
        };
        try {
          const built = await this.builder.BuildForStream(e.spec);
          if (!built.ok) {
            this.logger.error({ label, reason: built.error.message }, 'Stream failed to start');
            return base;
          }
          const searcher = built.value;
          const { polls, fails } = await this.poller.Poll(
            searcher,
            label,
            e.d,
            e.from,
            startTime,
            durationMs,
            e.spec.delay,
            dryRun,
          );
          return { ...base, polls, fails };
        } catch (err) {
          this.logger.error({ err, label }, 'Stream failed to start');
          return base;
        }
      }),
    );

    // One flat log line per stream (LogQL parses flat fields, not arrays),
    // then a totals line.
    let totalPolls = 0;
    let totalFails = 0;
    for (const t of tallies) {
      totalPolls += t.polls;
      totalFails += t.fails;
      this.logger.info(
        {
          date: t.date,
          from: t.from,
          mode: t.mode,
          type: t.type,
          polls: t.polls,
          fails: t.fails,
        },
        'multi-watch stream summary',
      );
    }
    this.logger.info({ count: tallies.length, totalPolls, totalFails }, 'multi-watch total summary');
  }
}

export { type WatchEntry, type StreamTally, Streamer };
