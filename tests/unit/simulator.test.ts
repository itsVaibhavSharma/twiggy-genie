import { describe, expect, it } from 'vitest';
import { distanceKm, parseCity, travelMinutes } from '@/server/commerce/geo';
import { planTimetable, reachedSteps } from '@/server/commerce/simulator';

const placedAt = new Date('2026-12-27T12:00:00Z');
const plan = planTimetable({ placedAt, prepMinutes: 15, travelMinutes: 20, speed: 30 });
const statusAt = (seconds: number) =>
  reachedSteps(plan, new Date(placedAt.getTime() + seconds * 1000)).at(-1)?.status;

describe('order timetable', () => {
  it('walks through every status in order', () => {
    expect([0, 10, 90, 120, 160].map(statusAt)).toEqual([
      'PLACED',
      'ACCEPTED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);
  });
  it('catches up after a long silence', () => {
    expect(reachedSteps(plan, new Date('2027-01-01')).map((s) => s.status)).toHaveLength(5);
  });
});

describe('geography', () => {
  it('measures distance and travel time', () => {
    const mgRoad = { lat: 12.9756, lng: 77.6068 };
    const koramangala = { lat: 12.9352, lng: 77.6245 };
    expect(distanceKm(mgRoad, koramangala)).toBeCloseTo(4.89, 1);
    expect(travelMinutes(mgRoad, koramangala)).toBe(16);
    expect(travelMinutes(mgRoad, mgRoad)).toBe(0);
  });
  it('accepts the names people use for cities', () => {
    expect(parseCity('bangalore')).toBe('Bengaluru');
    expect(parseCity(' PUNE ')).toBe('Pune');
    expect(parseCity('Kochi')).toBeUndefined();
  });
});
