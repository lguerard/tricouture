// Secondary counters and work sessions of a project: the rules shared by the
// server, the pages and (in Kotlin, kept in step) the Android app.

// A counter with `every` set cycles through 1..N: 0 means "not started", +1
// goes 1, 2, … N, then back to 1 (a new repeat). Without `every` it simply
// counts, never below 0.
export function stepCounter(value: number, delta: number, every: number | null | undefined): number {
	if (!every || every < 1) return Math.max(0, value + delta);
	if (value <= 0 && delta < 0) return 0;
	const from = value <= 0 ? -1 : value - 1;
	return ((((from + delta) % every) + every) % every) + 1;
}

// The key row of a repeat (the 6th of "every 6 rows"): the row to act on.
export function isKeyRow(value: number, every: number | null | undefined): boolean {
	return !!every && every > 0 && value === every;
}

// Minutes worked in a session, pauses left out. Under half a minute counts
// as nothing (a tap on start then finish by mistake).
export function sessionMinutes(
	startedAt: Date,
	pausedAt: Date | null,
	pausedMs: number,
	now: Date = new Date()
): number {
	const end = pausedAt ?? now;
	const ms = end.getTime() - startedAt.getTime() - pausedMs;
	return ms < 30_000 ? 0 : Math.max(1, Math.round(ms / 60_000));
}

// Elapsed time for the running clock, as h:mm:ss or m:ss.
export function formatElapsed(ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = String(s % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
