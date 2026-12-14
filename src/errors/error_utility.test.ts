import { describe, test } from 'bun:test';
import 'should';
import { DetailFactory } from './error_utility.ts';
import { typeUri } from './type_uri.ts';
import { Unauthenticated } from './v1/unauthenticated.ts';
import { Problem } from './problem.ts';
import type { AppConfig } from '../config/app.config.ts';

const app = {
  landscape: 'lapras',
  platform: 'nitrite',
  service: 'helium',
  module: 'pollee',
} as AppConfig;
const factory = new DetailFactory({ url: 'https://errors.example.test' }, app);

describe('typeUri', () => {
  test('builds {url}/docs/{landscape}/{platform}/{service}/{module}/{version}/{id}', () => {
    // Arrange / Act
    const u = typeUri({
      portalUrl: 'https://errors.example.test',
      landscape: 'lapras',
      platform: 'nitrite',
      service: 'helium',
      module: 'pollee',
      version: 'v1',
      id: 'unauthenticated',
    });

    // Assert
    u.should.equal('https://errors.example.test/docs/lapras/nitrite/helium/pollee/v1/unauthenticated');
  });
});

describe('DetailFactory', () => {
  test('registered problems get the portal TypeURI', () => {
    // Arrange / Act
    const d = factory.toDetail(new Unauthenticated('login'));

    // Assert
    d.type.should.equal('https://errors.example.test/docs/lapras/nitrite/helium/pollee/v1/unauthenticated');
  });

  test('unregistered problems fall back to the generic unknown error, never type "none"', () => {
    // Arrange
    class Strange extends Problem {}

    // Act
    const d = factory.toDetail(new Strange('x'));

    // Assert
    d.type.should.equal('https://errors.example.test/docs/lapras/nitrite/helium/pollee/v1/local_unknown_error');
    d.status.should.equal(500);
  });
});
