import { describe, test } from 'bun:test';
import 'should';
import { Err, Ok } from './core/result.ts';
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
