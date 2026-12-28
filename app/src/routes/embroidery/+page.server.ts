import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { embroideryDesigns, projects } from '$lib/server/db/schema';
import { visibleTo } from '$lib/server/access';
import type { PageServerLoad } from './$types';

// The patch library: every patch made in the editor, newest first.
export const load: PageServerLoad = async ({ locals }) => {
	const designs = await db
		.select()
		.from(embroideryDesigns)
		.where(eq(embroideryDesigns.ownerId, locals.user!.id))
		.orderBy(desc(embroideryDesigns.updatedAt));
	// Projects a patch can be linked to: the unfinished ones the account can edit.
	const uid = locals.user!.id;
	const projectChoices = await db
		.select({ id: projects.id, title: projects.title })
		.from(projects)
		.where(and(visibleTo(uid, 'project', projects.ownerId, projects.id, true), ne(projects.status, 'fini')))
		.orderBy(desc(projects.updatedAt))
		.limit(100);
	return { designs, projectChoices };
};
