import { describe, expect, it } from 'vitest';

import { cityNear, fileKind, localTime, readSidecar, searchCities, sidecarOwner, utcTime, zoneAt } from '../index.ts';

describe('miejsca bez internetu', () => {
  it('nazywa punkty po polsku i omija dzielnice', () => {
    expect(cityNear({ lat: 31.626, lng: -7.989 })).toMatchObject({ name: 'Marrakesz', country: 'MA' });
    expect(cityNear({ lat: 41.38, lng: 2.17 })?.name).toBe('Barcelona');
    expect(cityNear({ lat: 54.608, lng: 18.8 })?.name).toBe('Hel');
    expect(cityNear({ lat: 50.087, lng: 14.42 })?.name).toBe('Praga');
    expect(cityNear({ lat: 30, lng: -40 })).toBeNull();
  });
  it('szuka bez polskich znaków', () => {
    expect(searchCities('wroclaw')[0]).toMatchObject({ name: 'Wrocław', country: 'PL' });
    expect(searchCities('Rzym')[0]).toMatchObject({ country: 'IT' });
  });
  it('liczy czas na miejscu w obie strony, także przy zmianie czasu', () => {
    const zone = zoneAt({ lat: 41.39, lng: 2.17 });
    expect(zone).toBe('Europe/Madrid');
    expect(utcTime('2026-07-01T12:00:00', zone)).toBe(Date.parse('2026-07-01T10:00:00Z'));
    expect(utcTime('2026-03-29T03:30:00', zone)).toBe(Date.parse('2026-03-29T01:30:00Z'));
    expect(localTime(Date.parse('2026-12-31T23:30:00Z'), zone)).toBe('2027-01-01T00:30:00');
  });
});

it('rozpoznaje pliki i metadane z Takeout', () => {
  expect([fileKind('A.HEIC'), fileKind('b.mov'), fileKind('c.gpx'), fileKind('d.txt')]).toEqual(['photo', 'video', 'gpx', null]);
  expect(sidecarOwner('IMG_1.jpg.supplemental-metadata.json')).toBe('IMG_1.jpg');
  expect(sidecarOwner('IMG_1.HEIC.json')).toBe('IMG_1.HEIC');
  expect(sidecarOwner('metadata.json')).toBeNull();
  expect(readSidecar('{"photoTakenTime":{"timestamp":"1777000000"},"geoData":{"latitude":0,"longitude":0},"geoDataExif":{"latitude":31.6,"longitude":-8}}')).toEqual({ at: 1777000000000, lat: 31.6, lng: -8 });
  expect(readSidecar('nie json')).toBeNull();
});
