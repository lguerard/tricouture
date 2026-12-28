// Merging the instalments of one piece (an advent door each, a knit-along…)
// into a single pattern: the pure parts, shared with their tests.

const WORD = '(?:partie|part|[ée]tape|step|jour|day|porte|door|indice|clue|section|[ée]pisode|semaine|week|chapitre)';
// "… partie 3", "… (Étape 2/5) : les manches": cut from there on.
const MARKER = new RegExp(`[\\s\\-–—:·,(\\[]*\\b${WORD}\\s*(?:n[°o]\\s*)?#?(\\d{1,2})\\b(?:\\s*(?:/|sur|of)\\s*\\d{1,2})?[)\\]]?`, 'iu');
// "… 3/8", "… (2)", "… #4", "… 2" at the end.
const TRAILING = /[\s\-–—:·,]*(?:\((\d{1,2})(?:\s*\/\s*\d{1,2})?\)|#?(\d{1,2})(?:\s*\/\s*\d{1,2})?)\s*$/u;

// `\b` does not see an accented letter as part of a word: "Étape" is matched
// on its unaccented form, which has the same length.
const plain = (s: string) => s.normalize('NFC').replace(/[Éé]/g, 'e');

// The name of the piece without its instalment, and the instalment's number:
// "Pull Lima – Étape 3 : le dos" → { title: 'Pull Lima', n: 3 }.
export function splitStage(raw: string): { title: string; n: number | null } {
	const s = raw.normalize('NFC').trim();
	const m = MARKER.exec(plain(s));
	if (m) {
		const n = Number(m[1]);
		const before = s.slice(0, m.index).trim();
		if (before) return { title: before, n };
		const after = s.slice(m.index + m[0].length).replace(/^[\s\-–—:·,)\]]+/, '').trim();
		if (after) return { title: after, n };
	}
	const e = TRAILING.exec(s);
	if (e && e.index > 0) return { title: s.slice(0, e.index).trim(), n: Number(e[1] ?? e[2]) };
	return { title: s, n: null };
}

export type MergeRow = { id: string; title: string; craft: string; locked: boolean; year: number | null; day: number | null; isMain: boolean };
export type MergeGroup = { title: string; ids: string[] };

// Suggested merges: patterns of the same craft whose titles only differ by
// the instalment, and the "big project" of an advent calendar. Each group is
// in making order (door, then number, then title).
export function suggestMerges(rows: MergeRow[]): MergeGroup[] {
	const order = (a: MergeRow, b: MergeRow) =>
		(a.year ?? 9999) - (b.year ?? 9999) ||
		(a.day ?? 99) - (b.day ?? 99) ||
		(splitStage(a.title).n ?? 99) - (splitStage(b.title).n ?? 99) ||
		a.title.localeCompare(b.title);
	const groups = new Map<string, MergeRow[]>();
	const add = (key: string, r: MergeRow) => groups.set(key, [...(groups.get(key) ?? []), r]);
	for (const r of rows) {
		if (r.locked) continue;
		const { title } = splitStage(r.title);
		add(`t:${r.craft}:${title.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim()}`, r);
		if (r.isMain) add(`m:${r.craft}:${r.year}`, r);
	}
	const seen = new Set<string>();
	const out: MergeGroup[] = [];
	for (const list of groups.values()) {
		if (list.length < 2) continue;
		const sorted = [...list].sort(order);
		const key = sorted.map((r) => r.id).sort().join();
		if (seen.has(key)) continue;
		seen.add(key);
		out.push({ title: splitStage(sorted[0].title).title, ids: sorted.map((r) => r.id) });
	}
	return out;
}

// The notes of every part, one after the other under the part's title.
export function mergeNotes(parts: { title: string; notes: string | null; source: string | null }[]): string | null {
	const main = parts.find((p) => p.source?.trim())?.source?.trim();
	const seen = new Set<string>();
	const blocks: string[] = [];
	for (const p of parts) {
		const link = p.source?.trim();
		// The pattern keeps one source: the others are not lost, they go here.
		const text = [p.notes?.trim(), link && link !== main ? link : ''].filter(Boolean).join('\n');
		if (!text || seen.has(text)) continue;
		seen.add(text);
		blocks.push(`${p.title}\n${text}`);
	}
	if (blocks.length === 1 && parts[0].notes?.trim() && seen.has(parts[0].notes.trim())) return parts[0].notes.trim();
	return blocks.join('\n\n') || null;
}
