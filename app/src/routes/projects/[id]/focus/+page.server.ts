import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { patterns, projects } from '$lib/server/db/schema';
import { accessFor, canEdit } from '$lib/server/access';
import { materialColors } from '$lib/server/materials';
import type { PageServerLoad } from './$types';

// Focus mode: just what the full-screen counter needs. Rows are counted with
// the project page's own `row` action, so access rules stay in one place.
export const load: PageServerLoad = async ({ locals, params }) => {
	const uid = locals.user!.id;
	const project = (
		await db
			.select({
				id: projects.id,
				title: projects.title,
				ownerId: projects.ownerId,
				currentRow: projects.currentRow,
				totalRows: projects.totalRows,
				progressPct: projects.progressPct,
				patternId: projects.patternId
			})
			.from(projects)
			.where(eq(projects.id, params.id))
			.limit(1)
	)[0];
	// 404 rather than 403, as on the project page: no hint that the id exists.
	const access = project ? await accessFor(uid, 'project', project.id, project.ownerId) : null;
	if (!project || !access) throw error(404, 'Project not found');
	const craft = project.patternId
		? ((await db.select({ craft: patterns.craft }).from(patterns).where(eq(patterns.id, project.patternId)).limit(1))[0]?.craft ?? null)
		: null;
	const { colors, motif } = await materialColors(project.id, craft);
	const { ownerId: _o, patternId: _p, ...shown } = project;
	return { project: { ...shown, craft }, colors, motif, canEdit: canEdit(access) };
};
