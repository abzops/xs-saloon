import { expect, it } from 'vitest';
import { freeTimes } from './slots';

it('offers only times that fit', () => {
  const day = { open: 540, close: 720, step: 30, minutes: 60, from: 0, busy: [] as [number, number][] };
  expect(freeTimes(day)).toEqual([540, 570, 600, 630, 660]);
  expect(freeTimes({ ...day, busy: [[600, 660]] })).toEqual([540, 660]);
  expect(freeTimes({ ...day, from: 640 })).toEqual([660]);
  expect(freeTimes({ ...day, minutes: 240 })).toEqual([]);
  expect(freeTimes({ ...day, minutes: 0 })).toEqual([]);
});
