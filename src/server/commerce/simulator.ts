import type { OrderStatus } from '@/lib/domain';

/**
 * The kitchen and rider are simulated by a timetable fixed at the moment an order is placed. Status is a
 * pure function of that timetable and the clock, so there is no worker to crash, a restart loses nothing,
 * and every reader sees the same answer.
 */

export interface Timetable {
  placedAt: Date;
  acceptAt: Date;
  prepareAt: Date;
  dispatchAt: Date;
  deliverAt: Date;
}

const ACCEPT_AFTER_MS = 10_000;
/** Real seconds, not simulated ones: people need the same time to change their mind at any speed. */
export const CANCEL_WINDOW_MS = 90_000;

export function planTimetable(input: {
  placedAt: Date;
  prepMinutes: number;
  travelMinutes: number;
  speed: number;
}): Timetable {
  const { placedAt, prepMinutes, travelMinutes, speed } = input;
  const start = placedAt.getTime();
  const scaled = (minutes: number) => (minutes * 60_000) / speed;
  const prepareAt = start + CANCEL_WINDOW_MS;
  const dispatchAt = prepareAt + scaled(prepMinutes);
  return {
    placedAt,
    acceptAt: new Date(start + ACCEPT_AFTER_MS),
    prepareAt: new Date(prepareAt),
    dispatchAt: new Date(dispatchAt),
    deliverAt: new Date(dispatchAt + scaled(travelMinutes)),
  };
}

export interface Step {
  status: Exclude<OrderStatus, 'CANCELLED'>;
  at: Date;
}

export function steps(t: Timetable): Step[] {
  return [
    { status: 'PLACED', at: t.placedAt },
    { status: 'ACCEPTED', at: t.acceptAt },
    { status: 'PREPARING', at: t.prepareAt },
    { status: 'OUT_FOR_DELIVERY', at: t.dispatchAt },
    { status: 'DELIVERED', at: t.deliverAt },
  ];
}

/** The steps that have happened by `now`, oldest first. PLACED always has. */
export function reachedSteps(timetable: Timetable, now: Date): Step[] {
  return steps(timetable).filter((step) => step.status === 'PLACED' || step.at <= now);
}
