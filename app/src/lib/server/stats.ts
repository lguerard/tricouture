import { and, eq, sql, gte, lt } from 'drizzle-orm';
import { db } from './db';
import { projects, yarns, patterns, projectYarns, paceLogs } from './db/schema';
import { fiberFamily, longestStreak, type Day } from '$lib/yearStats';

export interface UserStats {
	year: number;
	finishedThisYear: number;
	finishedLifetime: number;
	metersThisYear: number;
	hoursThisYear: number;
	savingsThisYearEur: number;
	patternCount: number;
	yarnCount: number;
	activeWip: number;
}

export async function computeStats(uid: string): Promise<UserStats> {
	const year = new Date().getFullYear();
	const yearStart = `${year}-01-01`;

	const [finYear, finLife, wip] = await Promise.all([
		db
			.select({ n: sql<number>`count(*)::int` })
			.from(projects)
			.where(and(eq(projects.ownerId, uid), eq(projects.status, 'fini'), gte(projects.finishedAt, new Date(yearStart)))),
		db
			.select({ n: sql<number>`count(*)::int` })
			.from(projects)
			.where(and(eq(projects.ownerId, uid), eq(projects.status, 'fini'))),
		db
			.select({ n: sql<number>`count(*)::int` })
			.from(projects)
			.where(and(eq(projects.ownerId, uid), eq(projects.status, 'monte')))
	]);

	// Meters knitted this year = sum(skeins used × meters per skein) for projects finished this year.
	const meters =
		(
			await db
				.select({
					m: sql<number>`coalesce(sum(${projectYarns.skeinsUsed} * coalesce(${yarns.yardsPerSkein}, 0)), 0)::int`
				})
				.from(projectYarns)
				.innerJoin(projects, eq(projectYarns.projectId, projects.id))
				.leftJoin(yarns, eq(projectYarns.yarnId, yarns.id))
				.where(and(eq(projects.ownerId, uid), eq(projects.status, 'fini'), gte(projects.finishedAt, new Date(yearStart))))
		)[0]?.m ?? 0;

	const agg =
		(
			await db
				.select({
					minutes: sql<number>`coalesce(sum(${projects.timeSpentMinutes}), 0)::int`,
					savings: sql<number>`coalesce(sum(coalesce(${projects.retailPriceCents}, 0) - ${projects.costCents}), 0)::int`
				})
				.from(projects)
				.where(and(eq(projects.ownerId, uid), eq(projects.status, 'fini'), gte(projects.finishedAt, new Date(yearStart))))
		)[0] ?? { minutes: 0, savings: 0 };

	const [pc, yc] = await Promise.all([
		db.select({ n: sql<number>`count(*)::int` }).from(patterns).where(eq(patterns.ownerId, uid)),
		db.select({ n: sql<number>`count(*)::int` }).from(yarns).where(eq(yarns.ownerId, uid))
	]);

	return {
		year,
		finishedThisYear: finYear[0]?.n ?? 0,
		finishedLifetime: finLife[0]?.n ?? 0,
		metersThisYear: meters,
		hoursThisYear: Math.round((agg.minutes / 60) * 10) / 10,
		savingsThisYearEur: Math.round(agg.savings / 100),
		patternCount: pc[0]?.n ?? 0,
		yarnCount: yc[0]?.n ?? 0,
		activeWip: wip[0]?.n ?? 0
	};
}

// Achievements/badges are managed by $lib/server/achievements.ts (full system
// with tiers, points and progress tracking).

// --- My year in stitches -------------------------------------------------

export interface YearActivity {
	days: Day[];
	crafts: { craft: string; n: number }[];
	fibers: { family: string; meters: number }[];
	streak: number;
	activeDays: number;
}

// Day by day (Paris time): minutes and rows logged in work sessions, and the
// pieces finished; what was finished, by craft; the yarn used, by fibre.
export async function yearActivity(uid: string, year = new Date().getFullYear()): Promise<YearActivity> {
	const from = new Date(Date.UTC(year, 0, 1) - 3600_000 * 2);
	const to = new Date(Date.UTC(year + 1, 0, 1) + 3600_000 * 2);
	const dayOf = (col: unknown) => sql<string>`to_char(${col} at time zone 'Europe/Paris', 'YYYY-MM-DD')`;
	const [paced, finished, crafts, fibers] = await Promise.all([
		db
			.select({ date: dayOf(paceLogs.loggedAt), minutes: sql<number>`sum(${paceLogs.minutes})::int`, rows: sql<number>`sum(${paceLogs.rowsDone})::int` })
			.from(paceLogs)
			.innerJoin(projects, eq(paceLogs.projectId, projects.id))
			.where(and(eq(projects.ownerId, uid), gte(paceLogs.loggedAt, from), lt(paceLogs.loggedAt, to)))
			.groupBy(dayOf(paceLogs.loggedAt)),
		db
			.select({ date: dayOf(projects.finishedAt), n: sql<number>`count(*)::int` })
			.from(projects)
			.where(and(eq(projects.ownerId, uid), eq(projects.status, 'fini'), gte(projects.finishedAt, from), lt(projects.finishedAt, to)))
			.groupBy(dayOf(projects.finishedAt)),
		db
			.select({ craft: sql<string>`coalesce(${patterns.craft}::text, 'autre')`, n: sql<number>`count(*)::int` })
			.from(projects)
			.leftJoin(patterns, eq(projects.patternId, patterns.id))
			.where(and(eq(projects.ownerId, uid), eq(projects.status, 'fini'), gte(projects.finishedAt, from), lt(projects.finishedAt, to)))
			.groupBy(sql`1`),
		db
			.select({ fiber: yarns.fiber, meters: sql<number>`coalesce(sum(${projectYarns.skeinsUsed} * coalesce(${yarns.yardsPerSkein}, 0)), 0)::int` })
			.from(projectYarns)
			.innerJoin(projects, eq(projectYarns.projectId, projects.id))
			.leftJoin(yarns, eq(projectYarns.yarnId, yarns.id))
			.where(and(eq(projects.ownerId, uid), eq(projects.status, 'fini'), gte(projects.finishedAt, from), lt(projects.finishedAt, to)))
			.groupBy(yarns.fiber)
	]);
	const byDate = new Map<string, Day>();
	const at = (date: string) => {
		let d = byDate.get(date);
		if (!d) byDate.set(date, (d = { date, minutes: 0, rows: 0, finished: 0 }));
		return d;
	};
	for (const p of paced) if (p.date?.startsWith(String(year))) Object.assign(at(p.date), { minutes: p.minutes, rows: p.rows });
	for (const f of finished) if (f.date?.startsWith(String(year))) at(f.date).finished = f.n;
	const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
	const families = new Map<string, number>();
	for (const f of fibers) {
		const k = fiberFamily(f.fiber);
		families.set(k, (families.get(k) ?? 0) + f.meters);
	}
	return {
		days,
		crafts: crafts.sort((a, b) => b.n - a.n),
		fibers: [...families].map(([family, meters]) => ({ family, meters })).filter((f) => f.meters > 0).sort((a, b) => b.meters - a.meters),
		streak: longestStreak(days),
		activeDays: days.length
	};
}
