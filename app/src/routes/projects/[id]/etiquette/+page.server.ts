import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { fabrics, projectFabrics, projects, projectYarns, recipients, users, yarns } from '$lib/server/db/schema';
import { accessFor } from '$lib/server/access';
import type { PageServerLoad } from './$types';

// The piece's gift / care label: its name, what it is made of (the yarn and
// fabric logged on the project), the care advice, "made by … for …".
export const load: PageServerLoad = async ({ locals, params }) => {
	const uid = locals.user!.id;
	const project = (await db.select().from(projects).where(eq(projects.id, params.id)).limit(1))[0];
	const access = project ? await accessFor(uid, 'project', project.id, project.ownerId) : null;
	if (!project || !access) throw error(404, 'Project not found');
	const [maker, recipient, usedYarns, usedFabrics] = await Promise.all([
		db.select({ name: users.displayName }).from(users).where(eq(users.id, project.ownerId)).limit(1),
		project.recipientId
			? db.select({ name: recipients.name }).from(recipients).where(eq(recipients.id, project.recipientId)).limit(1)
			: Promise.resolve([]),
		db
			.select({ brand: yarns.brand, name: yarns.name, fiber: yarns.fiber, colorHex: yarns.colorHex })
			.from(projectYarns)
			.innerJoin(yarns, eq(projectYarns.yarnId, yarns.id))
			.where(eq(projectYarns.projectId, project.id)),
		db
			.select({ name: fabrics.name, composition: fabrics.composition, colorHex: fabrics.colorHex })
			.from(projectFabrics)
			.innerJoin(fabrics, eq(projectFabrics.fabricId, fabrics.id))
			.where(eq(projectFabrics.projectId, project.id))
	]);
	// One line per material, each said once.
	const materials = [
		...usedYarns.map((y) => ({ name: [y.brand, y.name].filter(Boolean).join(' '), detail: y.fiber, colorHex: y.colorHex })),
		...usedFabrics.map((f) => ({ name: f.name ?? '', detail: f.composition, colorHex: f.colorHex }))
	].filter((m, i, all) => (m.name || m.detail) && all.findIndex((o) => o.name === m.name && o.detail === m.detail) === i);
	return {
		label: {
			id: project.id,
			title: project.title,
			care: project.careInstructions,
			maker: maker[0]?.name ?? null,
			recipient: recipient[0]?.name ?? null,
			finishedAt: project.finishedAt ? project.finishedAt.toISOString() : null,
			materials
		}
	};
};
