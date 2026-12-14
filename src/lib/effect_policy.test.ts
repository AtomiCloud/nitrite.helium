import { describe, test } from 'bun:test';
import 'should';
import { EffectPolicy } from './effect_policy.ts';

describe('EffectPolicy (fail-closed local effects)', () => {
  test('local landscape refuses real-world effects by default', () => {
    // Arrange
    const p = new EffectPolicy('lapras');

    // Act / Assert
    (p.denial('refunder') ?? '').should.containEql('disabled in the local landscape');
    (p.denial('login') !== undefined).should.be.true();
  });

  test('local landscape allows them only when explicitly enabled', () => {
    // Arrange
    const p = new EffectPolicy('lapras', true);

    // Act / Assert
    (p.denial('refunder') === undefined).should.be.true();
  });

  test('serving landscapes are not blocked by the local policy', () => {
    // Arrange / Act / Assert
    (new EffectPolicy('pichu').denial('reverter') === undefined).should.be.true();
  });
});
