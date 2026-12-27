import { sql, eq, and, ne, isNotNull, desc, asc, or } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { fabrics, patterns, projectFabrics, projects, projectYarns, yarns } from '$lib/server/db/schema';
import { notAdventSecret, visibleTo } from '$lib/server/access';
import type { PageServerLoad } from './$types';

// In-progress projects the dashboard switches between.
const MAX_WIPS = 5;

export const load: PageServerLoad = async ({ locals }) => {
	const uid = locals.user!.id;

	const count = async (table: typeof patterns | typeof projects | typeof yarns) =>
		(await db.select({ n: sql<number>`count(*)::int` }).from(table).where(eq(table.ownerId, uid)))[0]
			?.n ?? 0;

	const projectCols = {
		id: projects.id,
		title: projects.title,
		status: projects.status,
		progressPct: projects.progressPct,
		deadline: projects.deadline,
		currentRow: projects.currentRow,
		totalRows: projects.totalRows,
		// Sewing has no rows: the dashboard shows its progress instead.
		craft: patterns.craft,
		coverPath: patterns.coverPath
	};

	const [patternCount, yarnCount, wipRows, resumeRows, recentProjects, deadlines, recentPatterns] = await Promise.all([
		count(patterns),
		count(yarns),
		db
			.select({ n: sql<number>`count(*)::int` })
			.from(projects)
			.where(and(eq(projects.ownerId, uid), eq(projects.status, 'monte'))),
		// "Pick up where you left off": the in-progress projects the person can
		// edit (so the one-tap +1 row is allowed), last touched first; the
		// dashboard switches between them.
		db
			.select(projectCols)
			.from(projects)
			.leftJoin(patterns, eq(projects.patternId, patterns.id))
			.where(and(visibleTo(uid, 'project', projects.ownerId, projects.id, true), eq(projects.status, 'monte')))
			.orderBy(desc(projects.updatedAt))
			.limit(MAX_WIPS),
		db
			.select(projectCols)
			.from(projects)
			.leftJoin(patterns, eq(projects.patternId, patterns.id))
			.where(visibleTo(uid, 'project', projects.ownerId, projects.id))
			.orderBy(desc(projects.updatedAt))
			.limit(7),
		// Unfinished projects due within 30 days, or already overdue.
		db
			.select(projectCols)
			.from(projects)
			.leftJoin(patterns, eq(projects.patternId, patterns.id))
			.where(
				and(
					visibleTo(uid, 'project', projects.ownerId, projects.id),
					ne(projects.status, 'fini'),
					isNotNull(projects.deadline),
					sql`${projects.deadline} <= current_date + 30`
				)
			)
			.orderBy(asc(projects.deadline))
			.limit(5),
		db
			.select({ id: patterns.id, title: patterns.title, coverPath: patterns.coverPath, craft: patterns.craft })
			.from(patterns)
			.where(and(or(visibleTo(uid, 'pattern', patterns.ownerId, patterns.id), eq(patterns.isShared, true)), notAdventSecret(uid, patterns.id)))
			.orderBy(desc(patterns.createdAt))
			.limit(6)
	]);

	const wips = await Promise.all(resumeRows.map(async (p) => ({ ...p, ...(await materialColors(p.id, p.craft)) })));
	const resume = resumeRows[0] ?? null;
	return {
		patternCount,
		yarnCount,
		wip: wipRows[0]?.n ?? 0,
		wips,
		// The first of them, as before (apps not updated yet read these):
		// `yarnColors` holds the fabric's colours when the piece is sewn.
		resume,
		yarnColors: wips[0]?.colors ?? [],
		motif: wips[0]?.motif ?? null,
		recentProjects: recentProjects.filter((p) => !wips.some((w) => w.id === p.id)).slice(0, 6),
		deadlines,
		recentPatterns
	};
};

// The piece is drawn in the project's own materials: its yarns, most used
// first, or for sewing its fabrics (longest first) and the main one's print.
async function materialColors(projectId: string, craft: string | null): Promise<{ colors: string[]; motif: string | null }> {
	if (craft === 'couture') {
		const rows = await db
			.select({ hex: fabrics.colorHex, motif: fabrics.motif })
			.from(projectFabrics)
			.innerJoin(fabrics, eq(projectFabrics.fabricId, fabrics.id))
			.where(eq(projectFabrics.projectId, projectId))
			.orderBy(desc(projectFabrics.lengthUsedCm));
		const colors = [...new Set(rows.map((r) => r.hex).filter((h): h is string => !!h))].slice(0, 4);
		if (colors.length) return { colors, motif: rows.find((r) => r.hex)?.motif ?? null };
	}
	const rows = await db
		.selectDistinct({ hex: yarns.colorHex, skeins: projectYarns.skeinsUsed })
		.from(projectYarns)
		.innerJoin(yarns, eq(projectYarns.yarnId, yarns.id))
		.where(and(eq(projectYarns.projectId, projectId), isNotNull(yarns.colorHex)))
		.orderBy(desc(projectYarns.skeinsUsed));
	return { colors: [...new Set(rows.map((y) => y.hex!))].slice(0, 4), motif: null };
}
