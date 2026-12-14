import { describe, test } from 'bun:test';
import 'should';
import { decodeProblemDetails, toUpstreamRef } from './problem_decoder.ts';

const good = {
  type: 'https://e/docs/x',
  title: 't',
  detail: 'secret detail',
  status: 503,
  traceId: 'abc',
  data: { detail: 'x' },
};

describe('decodeProblemDetails', () => {
  test('accepts a well-formed Problem and reduces it to a sanitized reference', () => {
    // Arrange / Act
    const p = decodeProblemDetails(good)!;
    const ref = toUpstreamRef(p);

    // Assert
    ref.should.eql({ status: 503, type: 'https://e/docs/x', title: 't', traceId: 'abc' });
    JSON.stringify(ref).should.not.containEql('secret detail');
  });

  test('rejects shape-only look-alikes (wrong field types)', () => {
    // Arrange
    const bad = [
      null,
      [],
      'x',
      { ...good, status: '503' },
      { ...good, status: 99 },
      { ...good, type: 1 },
      { ...good, traceId: 5 },
      { ...good, data: 'x' },
    ];

    // Act / Assert
    for (const b of bad) (decodeProblemDetails(b) === undefined).should.be.true();
  });
});
