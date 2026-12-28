// "My year in stitches": the pure parts (fibre families, the activity grid),
// shared by the server, the stats page and their tests.

// A yarn's composition → its main fibre family, for the year's breakdown.
const FAMILIES: [string, RegExp][] = [
	['alpaga', /alpa/],
	['mohair', /mohair/],
	['soie', /soie|silk/],
	['coton', /coton|cotton/],
	['lin', /\blin\b|linen/],
	['cachemire', /cachemire|cashmere/],
	['mérinos', /m[ée]rinos|merino/],
	['laine', /laine|wool/],
	['synthétique', /acryl|polyam|nylon|polyest|viscose/]
];
export function fiberFamily(fiber: string | null | undefined): string {
	const f = String(fiber ?? '')
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '');
	if (!f.trim()) return 'autre';
	// The first-listed (main) fibre wins: "65 % laine, 35 % alpaga" → laine.
	let best: { family: string; at: number } | null = null;
	for (const [family, re] of FAMILIES) {
		const m = re.exec(f.normalize('NFD'));
		const at = m ? m.index : -1;
		if (at >= 0 && (!best || at < best.at)) best = { family, at };
	}
	return best?.family ?? 'autre';
}

export type Day = { date: string; minutes: number; rows: number; finished: number };

// The year as weeks (columns, Monday first) of 7 days; days outside the year
// are null. `level` 0–4 says how busy a day was (minutes worked, a finished
// piece counts as a busy day).
export function activityGrid(year: number, days: Day[]): ({ date: string; level: number; day: Day | null } | null)[][] {
	const byDate = new Map(days.map((d) => [d.date, d]));
	const max = Math.max(1, ...days.map((d) => d.minutes));
	const first = new Date(Date.UTC(year, 0, 1));
	const lead = (first.getUTCDay() + 6) % 7; // Monday = 0
	const weeks: ({ date: string; level: number; day: Day | null } | null)[][] = [];
	let week: ({ date: string; level: number; day: Day | null } | null)[] = Array(lead).fill(null);
	for (let d = new Date(first); d.getUTCFullYear() === year; d.setUTCDate(d.getUTCDate() + 1)) {
		const date = d.toISOString().slice(0, 10);
		const day = byDate.get(date) ?? null;
		const ratio = day ? Math.max(day.minutes / max, day.finished ? 0.75 : 0, day.rows ? 0.2 : 0) : 0;
		const level = !day ? 0 : ratio > 0.75 ? 4 : ratio > 0.5 ? 3 : ratio > 0.25 ? 2 : 1;
		week.push({ date, level, day });
		if (week.length === 7) {
			weeks.push(week);
			week = [];
		}
	}
	if (week.length) weeks.push([...week, ...Array(7 - week.length).fill(null)]);
	return weeks;
}

// The longest run of consecutive active days.
export function longestStreak(days: Day[]): number {
	const dates = [...new Set(days.filter((d) => d.minutes || d.rows || d.finished).map((d) => d.date))].sort();
	let best = 0;
	let run = 0;
	let prev: number | null = null;
	for (const s of dates) {
		const t = Date.parse(s + 'T00:00:00Z') / 86_400_000;
		run = prev !== null && t - prev === 1 ? run + 1 : 1;
		best = Math.max(best, run);
		prev = t;
	}
	return best;
}
