import { describe, test } from 'bun:test';
import 'should';
import { VendorShapeError, parseMainPage, parseTripFormPage, parseTripResponse } from './vendor_parse.ts';

const mainPage = `<input id="FromStationData" value="jb&#x2B;tok"><input id="ToStationData" value="wl">
<input name="__RequestVerificationToken" value="rv">`;

const trip = (rows: string) =>
  JSON.stringify({
    data: `<table><thead class="thead-train"><tr><th>Train service</th><th>Departure</th><th>Arrival</th><th>Available seats</th><th>Min. fare</th></tr></thead>
<tbody class="depart-trips">${rows}</tbody></table>`,
  });

describe('vendor parsing returns typed errors instead of throwing', () => {
  test('main page: tokens are extracted and entities decoded', () => {
    // Arrange / Act
    const p = parseMainPage(mainPage);

    // Assert
    p.should.eql({
      ok: true,
      value: {
        JBToken: 'jb+tok',
        WoodlandsToken: 'wl',
        requestVerificationToken: 'rv',
      },
    });
  });

  test('main page: missing fields is a VendorShapeError value', () => {
    // Arrange / Act
    const p = parseMainPage('<html>captcha</html>');

    // Assert
    p.ok.should.be.false();
    if (p.ok) throw new Error('unreachable');
    (p.error instanceof VendorShapeError).should.be.true();
    p.error.reason.should.equal('missing_station_data');
  });

  test('trip form page: missing search data is typed', () => {
    // Arrange / Act
    const p = parseTripFormPage('<html></html>');

    // Assert
    if (p.ok) throw new Error('expected error');
    p.error.reason.should.equal('missing_search_data');
  });

  test('trip response: non-JSON, wrong envelope and bad rows are typed, not thrown', () => {
    // Arrange / Act
    const notJson = parseTripResponse('<html>');
    const envelope = parseTripResponse(JSON.stringify({ nope: 1 }));
    const badRow = parseTripResponse(trip('<tr><td>T1</td><td>08:00</td></tr><tr><td>T1</td><td>08:00</td></tr>'));

    // Assert
    for (const [r, reason] of [
      [notJson, 'malformed_json'],
      [envelope, 'malformed_envelope'],
      [badRow, 'missing_row_fields'],
    ] as const) {
      if (r.ok) throw new Error(`expected ${reason}`);
      r.error.reason.should.equal(reason);
    }
  });

  test('trip response: well-formed rows parse; a single row means no trains', () => {
    // Arrange
    const full = trip(
      '<tr><td>T1</td><td>08:00</td><td>08:30</td><td>12</td><td>RM 5</td></tr><tr><td>T2</td><td>09:00</td><td>09:30</td><td>0</td><td>RM 5</td></tr>',
    );
    const empty = trip('<tr><td colspan="5">No trains</td></tr>');

    // Act
    const a = parseTripResponse(full);
    const b = parseTripResponse(empty);

    // Assert
    if (!a.ok || !b.ok) throw new Error('expected ok');
    a.value.map(s => s.available_seats).should.eql([12, 0]);
    b.value.should.eql([]);
  });
});
