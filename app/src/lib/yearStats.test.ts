import { describe, expect, it } from 'vitest';
import { activityGrid, fiberFamily, longestStreak } from './yearStats';

describe('my year in stitches', () => {
	it('finds the main fibre', () => {
		expect(fiberFamily('65 % laine, 35 % alpaga')).toBe('laine');
		expect(fiberFamily('77 % alpaga, 23 % soie')).toBe('alpaga');
		expect(fiberFamily('100 % coton')).toBe('coton');
		expect(fiberFamily('Mérinos extra fin')).toBe('mérinos');
		expect(fiberFamily('')).toBe('autre');
		expect(fiberFamily('mystère')).toBe('autre');
	});

	it('lays the year out in weeks, Monday first', () => {
		const g = activityGrid(2026, [{ date: '2026-01-01', minutes: 60, rows: 10, finished: 0 }]);
		// 1 January 2026 is a Thursday: 3 empty days before it.
		expect(g[0].slice(0, 3)).toEqual([null, null, null]);
		expect(g[0][3]?.date).toBe('2026-01-01');
		expect(g[0][3]?.level).toBe(4);
		expect(g.flat().filter(Boolean)).toHaveLength(365);
		expect(g.every((w) => w.length === 7)).toBe(true);
	});

	it('counts the longest streak', () => {
		const d = (date: string) => ({ date, minutes: 30, rows: 0, finished: 0 });
		expect(longestStreak([d('2026-03-01'), d('2026-03-02'), d('2026-03-03'), d('2026-03-10'), d('2026-03-11')])).toBe(3);
		expect(longestStreak([])).toBe(0);
	});
});
