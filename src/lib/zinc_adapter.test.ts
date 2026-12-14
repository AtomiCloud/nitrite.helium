import { describe, test } from 'bun:test';
import 'should';
import { Err, Ok, Res } from './core/result.ts';
import { Api as RealApi } from './zinc/Api.ts';
import { ZincAdapter } from './zinc_adapter.ts';
import { DependencyError } from './ports.ts';
import type { Api } from './zinc/Api.ts';
import type { Utility } from '../utility.ts';
import type { ProblemDetails } from '../errors/problem_details.ts';

const problem = (status: number): ProblemDetails => ({
  type: 'https://errors.test/docs/x',
  title: 't',
  detail: 'upstream said no',
  status,
  traceId: 'x',
  data: { detail: 'upstream said no' },
});

// A fake Utility: runs the thunk's outcome through as the transport Result.
const utilityReturning = (res: () => ReturnType<Utility['toResult']>): Utility =>
  ({ toResult: res }) as unknown as Utility;

describe('ZincAdapter', () => {
  test('Latest maps a 404 to "nothing stored" rather than a failure', async () => {
    // Arrange
    const a = new ZincAdapter(
      {} as Api,
      utilityReturning(() => Err(problem(404))),
    );

    // Act
    const r = await a.Latest().serial();

    // Assert
    r.should.eql(['ok', undefined]);
  });

  test('other transport Problems become DependencyError with the cause preserved', async () => {
    // Arrange
    const a = new ZincAdapter(
      {} as Api,
      utilityReturning(() => Err(problem(503))),
    );

    // Act
    const latest = await a.Latest().serial();
    const refund = await a.Refund('id-1').serial();

    // Assert
    for (const r of [latest, refund]) {
      r[0].should.equal('err');
      const e = r[1] as DependencyError;
      (e instanceof DependencyError).should.be.true();
      e.kind.should.equal('dependency_failed');
      (e.cause as ProblemDetails).status.should.equal(503);
    }
  });

  test('status codes map to Helium error kinds', async () => {
    // Arrange / Act
    const kinds = await Promise.all(
      [401, 403, 404, 500].map(async s => {
        const a = new ZincAdapter(
          {} as Api,
          utilityReturning(() => Err(problem(s))),
        );
        const r = await a.Refund('x').serial();
        return (r[1] as DependencyError).kind;
      }),
    );

    // Assert
    kinds.should.eql(['unauthenticated', 'unauthorized', 'not_found', 'dependency_failed']);
  });

  test('Timings flattens the SDK response into plain strings', async () => {
    // Arrange
    const a = new ZincAdapter(
      {} as Api,
      utilityReturning(() => Ok({ principal: { timings: ['08:00', '09:00'] } })),
    );

    // Act
    const r = await a.Timings('JToW').serial();

    // Assert
    r.should.eql(['ok', ['08:00', '09:00']]);
  });
});

describe('ZincAdapter uses the machine (tin-class) robot routes', () => {
  test('Revert calls POST /Booking/machine/revert/{id}, never the admin-only original route', async () => {
    // Arrange
    const calls: { url: string; method: string }[] = [];
    const api = new RealApi({
      baseUrl: 'http://zinc.fixture.local',
      customFetch: async (input: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(input), method: init?.method ?? 'GET' });
        return new Response(JSON.stringify({ id: 'x' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    } as never);
    const utility = {
      toResult: (f: () => Promise<{ data: unknown }>) => Res.async(async () => Ok((await f()).data)),
    } as unknown as Utility;
    const a = new ZincAdapter(api, utility);

    // Act
    const r = await a.Revert('b1').serial();

    // Assert
    r[0].should.equal('ok');
    calls.length.should.equal(1);
    calls[0].url.should.equal('http://zinc.fixture.local/api/v1.0/Booking/machine/revert/b1');
    calls[0].method.should.equal('POST');
  });

  test('the refund and schedule read routes helium uses are unchanged paths', async () => {
    // Arrange
    const urls: string[] = [];
    const api = new RealApi({
      baseUrl: 'http://zinc.fixture.local',
      customFetch: async (input: string | URL | Request) => {
        urls.push(String(input));
        return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
      },
    } as never);

    // Act
    await api.vScheduleLatestDetail('1.0');
    await api.vBookingRefundCreate('b2', '1.0');

    // Assert
    urls.should.eql([
      'http://zinc.fixture.local/api/v1.0/Schedule/latest',
      'http://zinc.fixture.local/api/v1.0/Booking/refund/b2',
    ]);
  });
});

describe('ZincAdapter refund uses the machine (tin-class) routes (HELIUM-R5-01)', () => {
  test('refund worklist and refund action go to Booking/machine/refund, never the admin-only paths', async () => {
    // Arrange
    const calls: { url: string; method: string }[] = [];
    const api = new RealApi({
      baseUrl: 'http://zinc.fixture.local',
      customFetch: async (input: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(input), method: init?.method ?? 'GET' });
        const body = String(input).endsWith('/machine/refund') ? '[{"id":"b1"}]' : '{"id":"b1"}';
        return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
      },
    } as never);
    const utility = {
      toResult: (f: () => Promise<{ data: unknown }>) => Res.async(async () => Ok((await f()).data)),
    } as unknown as Utility;
    const a = new ZincAdapter(api, utility);

    // Act
    const list = await a.RefundCandidates().serial();
    const refund = await a.Refund('b1').serial();

    // Assert
    list.should.eql(['ok', [{ id: 'b1' }]]);
    refund[0].should.equal('ok');
    calls.should.eql([
      { url: 'http://zinc.fixture.local/api/v1.0/Booking/machine/refund', method: 'GET' },
      { url: 'http://zinc.fixture.local/api/v1.0/Booking/machine/refund/b1', method: 'POST' },
    ]);
  });
});
