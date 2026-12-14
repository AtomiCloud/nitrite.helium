import { describe, test } from 'bun:test';
import 'should';
import { EffectPolicy } from './effect_policy.ts';

const fixtures = ['http://zinc-api', 'http://ktmb.fixture.local', 'localhost:9000'];
const real = ['http://zinc-api', 'https://shuttleonline-api.ktmb.com.my'];

describe('EffectPolicy (fail-closed effects)', () => {
  for (const l of ['lapras', 'tauros']) {
    test(`local landscape ${l} refuses real-world effects by default`, () => {
      // Arrange
      const p = new EffectPolicy(l, false, fixtures);

      // Act / Assert
      (p.denial('refunder') ?? '').should.containEql('disabled in the local landscape');
    });

    test(`${l} with the opt-in still refuses non-fixture destinations`, () => {
      // Arrange
      const p = new EffectPolicy(l, true, real);

      // Act / Assert
      (p.denial('login') ?? '').should.containEql('not fixture hosts');
    });

    test(`${l} with the opt-in allows fixture-only destinations`, () => {
      // Arrange
      const p = new EffectPolicy(l, true, fixtures);

      // Act / Assert
      (p.denial('refunder') === undefined).should.be.true();
    });
  }

  test('hosted landscapes are allowed; unknown landscapes are denied', () => {
    // Arrange / Act / Assert
    (new EffectPolicy('pichu').denial('reverter') === undefined).should.be.true();
    (new EffectPolicy('staging', true, fixtures).denial('reverter') ?? '').should.containEql('unknown landscape');
  });

  test('an unparseable destination is treated as real', () => {
    // Arrange
    const p = new EffectPolicy('lapras', true, ['http://']);

    // Act / Assert
    (p.denial('login') !== undefined).should.be.true();
  });
});
