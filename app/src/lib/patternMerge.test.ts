import { describe, expect, it } from 'vitest';
import { mergeNotes, splitStage, suggestMerges, type MergeRow } from './patternMerge';

const row = (id: string, title: string, o: Partial<MergeRow> = {}): MergeRow => ({
	id, title, craft: 'tricot', locked: false, year: null, day: null, isMain: false, ...o
});

describe('splitStage', () => {
	it.each([
		['Pull Lima – Étape 3 : le dos', 'Pull Lima', 3],
		['Pull Lima (partie 2/5)', 'Pull Lima', 2],
		['Étape 4 - Pull Lima', 'Pull Lima', 4],
		['Châle 3/8', 'Châle', 3],
		['Châle (2)', 'Châle', 2],
		['Bonnet', 'Bonnet', null],
		['Partition 12 mailles', 'Partition 12 mailles', null]
	])('%s', (raw, title, n) => expect(splitStage(raw)).toEqual({ title, n }));
});

describe('suggestMerges', () => {
	it('groups the parts of a piece in order, leaving closed doors out', () => {
		expect(
			suggestMerges([
				row('c', 'Pull partie 10'), row('b', 'pull - Partie 2'), row('a', 'Pull partie 1'),
				row('x', 'Bonnet'), row('l', 'Pull partie 3', { locked: true }), row('k', 'Pull partie 4', { craft: 'crochet' })
			])
		).toEqual([{ title: 'Pull', ids: ['a', 'b', 'c'] }]);
	});
	it('proposes the big project of a calendar, by door, once', () => {
		const main = (id: string, title: string, day: number) => row(id, title, { year: 2026, day, isMain: true });
		expect(suggestMerges([main('b', 'Les manches', 13), main('a', 'Le dos', 6)])).toEqual([{ title: 'Le dos', ids: ['a', 'b'] }]);
		expect(suggestMerges([main('b', 'Pull partie 2', 13), main('a', 'Pull partie 1', 6)])).toHaveLength(1);
	});
});

describe('mergeNotes', () => {
	const p = (title: string, notes: string | null, source: string | null = null) => ({ title, notes, source });
	it('keeps every note under its part, and the other links', () => {
		expect(mergeNotes([p('A', 'un'), p('B', null, 'https://x/1'), p('C', 'trois', 'https://x/2')])).toBe('A\nun\n\nC\ntrois\nhttps://x/2');
	});
	it('does not repeat the same note', () => {
		expect(mergeNotes([p('A', 'un'), p('B', 'un')])).toBe('un');
		expect(mergeNotes([p('A', null), p('B', null)])).toBeNull();
	});
});
