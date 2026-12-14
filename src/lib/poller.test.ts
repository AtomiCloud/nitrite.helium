import { describe, test } from 'bun:test';
import 'should';
import { toTiming } from './poller.ts';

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
