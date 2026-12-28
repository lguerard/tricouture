import { error } from '@sveltejs/kit';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { patternFiles, projectCounters, projectReading, projects } from '$lib/server/db/schema';
import { accessFor, canEdit } from '$lib/server/access';
import type { PageServerLoad } from './$types';

// Workshop mode: the pattern's PDF, a line ruler and a mini counter. Saving
// the place and counting go through the project page's own actions
// (saveReading, row), so access rules stay in one place.
export const load: PageServerLoad = async ({ locals, params, url }) => {
	const uid = locals.user!.id;
	const project = (
		await db
			.select({
				id: projects.id,
				title: projects.title,
				ownerId: projects.ownerId,
				patternId: projects.patternId,
				currentRow: projects.currentRow,
				totalRows: projects.totalRows,
				progressPct: projects.progressPct
			})
			.from(projects)
			.where(eq(projects.id, params.id))
			.limit(1)
	)[0];
	// 404 rather than 403, as on the project page: no hint that the id exists.
	const access = project ? await accessFor(uid, 'project', project.id, project.ownerId) : null;
	if (!project || !access) throw error(404, 'Project not found');
	const [pdfs, reading, counters] = await Promise.all([
		project.patternId
			? db
					.select({ id: patternFiles.id, filename: patternFiles.filename, storedPath: patternFiles.storedPath })
					.from(patternFiles)
					.where(and(eq(patternFiles.patternId, project.patternId), eq(patternFiles.mimeType, 'application/pdf')))
					.orderBy(desc(patternFiles.isPrimary), asc(patternFiles.position), asc(patternFiles.filename))
			: Promise.resolve([]),
		db.select().from(projectReading).where(eq(projectReading.projectId, project.id)).limit(1),
		db
			.select({ id: projectCounters.id, label: projectCounters.label, value: projectCounters.value, every: projectCounters.every, linked: projectCounters.linked })
			.from(projectCounters)
			.where(eq(projectCounters.projectId, project.id))
			.orderBy(asc(projectCounters.position))
	]);
	const saved = reading[0] ?? null;
	// ?file= picks another PDF; otherwise the one being read, else the first.
	const wanted = url.searchParams.get('file') ?? saved?.fileId;
	const file = pdfs.find((f) => f.id === wanted) ?? pdfs[0] ?? null;
	const { ownerId: _o, patternId: _p, ...shown } = project;
	return {
		project: shown,
		pdfs,
		file,
		reading: saved && saved.fileId === file?.id ? saved : saved ? { ...saved, page: 1, pageOffset: 0 } : null,
		counters,
		canEdit: canEdit(access)
	};
};
