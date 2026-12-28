import { describe, expect, it } from 'vitest';
import { formatElapsed, isKeyRow, sessionMinutes, stepCounter } from './counters';

describe('secondary counters', () => {
	it('counts freely without a repeat', () => {
		expect(stepCounter(0, 1, null)).toBe(1);
		expect(stepCounter(5, -1, null)).toBe(4);
		expect(stepCounter(0, -1, null)).toBe(0);
	});

	it('cycles 1..N with a repeat', () => {
		let v = 0;
		const seen = [];
		for (let i = 0; i < 8; i++) seen.push((v = stepCounter(v, 1, 6)));
		expect(seen).toEqual([1, 2, 3, 4, 5, 6, 1, 2]);
		expect(stepCounter(1, -1, 6)).toBe(6);
		expect(stepCounter(0, -1, 6)).toBe(0);
		expect(stepCounter(4, 3, 6)).toBe(1);
	});

	it('marks the key row of the repeat', () => {
		expect(isKeyRow(6, 6)).toBe(true);
		expect(isKeyRow(5, 6)).toBe(false);
		expect(isKeyRow(6, null)).toBe(false);
	});
});

describe('work sessions', () => {
	const t0 = new Date('2026-12-28T10:00:00Z');
	it('leaves the pauses out', () => {
		expect(sessionMinutes(t0, null, 5 * 60_000, new Date('2026-12-28T10:45:00Z'))).toBe(40);
	});
	it('stops the clock while paused', () => {
		expect(sessionMinutes(t0, new Date('2026-12-28T10:20:00Z'), 0, new Date('2026-12-28T12:00:00Z'))).toBe(20);
	});
	it('ignores a start tapped by mistake', () => {
		expect(sessionMinutes(t0, null, 0, new Date('2026-12-28T10:00:20Z'))).toBe(0);
		expect(sessionMinutes(t0, null, 0, new Date('2026-12-28T10:00:40Z'))).toBe(1);
	});
	it('shows the running clock', () => {
		expect(formatElapsed(65_000)).toBe('1:05');
		expect(formatElapsed(3_725_000)).toBe('1:02:05');
	});
});
