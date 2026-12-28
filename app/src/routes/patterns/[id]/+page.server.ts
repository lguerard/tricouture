import { error, fail, redirect } from '@sveltejs/kit';
import { and, asc, eq, or } from 'drizzle-orm';
import { notAdventSecret } from '$lib/server/access';
import { db } from '$lib/server/db';
import { patterns, patternFiles, patternPieces, users, yarns } from '$lib/server/db/schema';
import { fitOf, patternWeight } from '$lib/matching';
import { getAllVisibleTags } from '$lib/server/patternTags';
import { getTagColorOverrides } from '$lib/server/tagColorOverrides';
import { assignTagColors } from '$lib/tagColor';
import { findCoverCandidates } from '$lib/server/cover-search';
import { t } from '$lib/i18n';
import { deletePattern, deletePatternFile, removeCover, replacePatternFile, setCoverFromUrl } from '$lib/server/services/patterns';
import type { Actions, PageServerLoad } from './$types';

// Pattern accessible if the user owns it OR it is shared.
async function accessiblePattern(uid: string, id: string) {
	return (
		await db
			.select({ pattern: patterns, ownerName: users.displayName })
			.from(patterns)
			.innerJoin(users, eq(patterns.ownerId, users.id))
			.where(and(eq(patterns.id, id), or(eq(patterns.ownerId, uid), eq(patterns.isShared, true)), notAdventSecret(uid, patterns.id)))
			.limit(1)
	)[0];
}

async function ownedPattern(uid: string, id: string) {
	return (
		await db
			.select()
			.from(patterns)
			.where(and(eq(patterns.id, id), eq(patterns.ownerId, uid)))
			.limit(1)
	)[0];
}

export const load: PageServerLoad = async ({ locals, params }) => {
	const uid = locals.user!.id;
	const row = await accessiblePattern(uid, params.id);
	if (!row) throw error(404, 'Pattern not found');

	const files = await db
		.select()
		.from(patternFiles)
		.where(eq(patternFiles.patternId, row.pattern.id))
		.orderBy(asc(patternFiles.position), asc(patternFiles.createdAt));

	const pieces = await db
		.select()
		.from(patternPieces)
		.where(eq(patternPieces.patternId, row.pattern.id))
		.orderBy(asc(patternPieces.position));

	// Same set every tag pill on the patterns list is colored from (see
	// $lib/tagColor.ts), so a tag reads as the same color wherever it appears.
	const allTags = await getAllVisibleTags(uid);
	const tagColors = assignTagColors(allTags, await getTagColorOverrides(uid));

	const isOwner = row.pattern.ownerId === uid;

	// The account's own stash yarn that fits: same weight and enough meters
	// first, then too little, then the next weight.
	const order = { yes: 0, short: 1, close: 2 } as const;
	const stash = row.pattern.craft === 'couture' ? [] : await db.select().from(yarns).where(eq(yarns.ownerId, uid));
	const fits = stash
		.map((y) => ({ y, f: fitOf(row.pattern, y) }))
		.filter((x): x is { y: typeof x.y; f: NonNullable<typeof x.f> } => !!x.f)
		.sort((a, b) => order[a.f.fit] - order[b.f.fit] || (b.f.meters ?? 0) - (a.f.meters ?? 0))
		.slice(0, 12)
		.map(({ y, f }) => ({
			id: y.id,
			label: [y.brand, y.name, y.colorway].filter(Boolean).join(' · '),
			colorHex: y.colorHex,
			weight: y.weightCategory,
			meters: f.meters,
			fit: f.fit
		}));
	return {
		pattern: row.pattern,
		files,
		pieces,
		isOwner,
		ownerName: row.ownerName,
		tagColors,
		weight: patternWeight(row.pattern),
		fits
	};
};

export const actions: Actions = {
	// Toggle sharing on/off (owner only).
	toggleShare: async ({ locals, params }) => {
		const uid = locals.user!.id;
		const p = await ownedPattern(uid, params.id);
		if (!p) return fail(403, { error: 'Owner only' });
		await db
			.update(patterns)
			.set({ isShared: !p.isShared, updatedAt: new Date() })
			.where(eq(patterns.id, p.id));
		return { ok: true, isShared: !p.isShared };
	},

	// Web search on designer + title → candidate images to pick from.
	findCovers: async ({ locals, params }) => {
		const uid = locals.user!.id;
		const p = await ownedPattern(uid, params.id);
		if (!p) return fail(403, { error: 'Owner only' });
		if (!p.designer) return fail(400, { coverError: t(locals.locale, 'patterns.cover.needDesigner') });
		const covers = await findCoverCandidates({ designer: p.designer, title: p.title, craft: p.craft });
		if (!covers.length) return fail(404, { coverError: t(locals.locale, 'patterns.cover.noneFound') });
		return { covers };
	},

	// Cover from a picked candidate image or any pasted URL (image or web page).
	setCover: async ({ locals, params, request }) => {
		const uid = locals.user!.id;
		const p = await ownedPattern(uid, params.id);
		if (!p) return fail(403, { error: 'Owner only' });
		const url = String((await request.formData()).get('url') ?? '').trim();
		if (!url) return fail(400, { coverError: t(locals.locale, 'patterns.cover.urlRequired') });
		if (!(await setCoverFromUrl(uid, p, url))) return fail(422, { coverError: t(locals.locale, 'patterns.cover.noImage') });
		return { coverSet: true };
	},

	removeCover: async ({ locals, params }) => {
		const uid = locals.user!.id;
		const p = await ownedPattern(uid, params.id);
		if (!p) return fail(403, { error: 'Owner only' });
		await removeCover(p);
		return { coverSet: true };
	},

	delete: async ({ locals, params }) => {
		const uid = locals.user!.id;
		const pattern = await ownedPattern(uid, params.id);
		if (!pattern) return fail(403, { error: 'Owner only' });
		await deletePattern(pattern);
		throw redirect(303, '/patterns');
	},

	// One file of the pattern: delete it, or replace it by a new upload.
	deleteFile: async ({ locals, params, request }) => {
		const uid = locals.user!.id;
		const p = await ownedPattern(uid, params.id);
		if (!p) return fail(403, { error: 'Owner only' });
		const fileId = String((await request.formData()).get('fileId') ?? '');
		if (!(await deletePatternFile(p, fileId))) return fail(404, { error: t(locals.locale, 'patterns.detail.fileMissing') });
		return { ok: true };
	},

	replaceFile: async ({ locals, params, request }) => {
		const uid = locals.user!.id;
		const p = await ownedPattern(uid, params.id);
		if (!p) return fail(403, { error: 'Owner only' });
		const form = await request.formData();
		const file = form.get('file');
		if (!(file instanceof File) || file.size === 0) return fail(400, { error: t(locals.locale, 'patterns.detail.fileNone') });
		if (!(await replacePatternFile(uid, p, String(form.get('fileId') ?? ''), file))) {
			return fail(404, { error: t(locals.locale, 'patterns.detail.fileMissing') });
		}
		return { ok: true };
	},

	addPiece: async ({ locals, params, request }) => {
		const uid = locals.user!.id;
		const pattern = await ownedPattern(uid, params.id);
		if (!pattern) return fail(403, { error: 'Owner only' });
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (!name) return fail(400, { pieceError: 'Nom requis' });
		const count = (await db.select().from(patternPieces).where(eq(patternPieces.patternId, pattern.id))).length;
		await db.insert(patternPieces).values({ patternId: pattern.id, name, position: count });
		return { ok: true };
	},

	removePiece: async ({ locals, params, request }) => {
		const uid = locals.user!.id;
		const pattern = await ownedPattern(uid, params.id);
		if (!pattern) return fail(403, { error: 'Owner only' });
		const pieceId = String((await request.formData()).get('pieceId') ?? '');
		await db.delete(patternPieces).where(and(eq(patternPieces.id, pieceId), eq(patternPieces.patternId, pattern.id)));
		return { ok: true };
	},

	// Correct (or fill in) the AI-suggested row count / cut quantity for a
	// piece. Only the field actually submitted is touched, so the couture
	// form (quantity) never clobbers a tricot/crochet row count and vice versa.
	updatePieceDefaults: async ({ locals, params, request }) => {
		const uid = locals.user!.id;
		const pattern = await ownedPattern(uid, params.id);
		if (!pattern) return fail(403, { error: 'Owner only' });
		const form = await request.formData();
		const pieceId = String(form.get('pieceId') ?? '');
		if (!pieceId) return fail(400, { error: 'pieceId required' });
		const patch: { defaultTotalRows?: number | null; quantity?: number | null } = {};
		if (form.has('defaultTotalRows')) {
			const raw = String(form.get('defaultTotalRows') ?? '').trim();
			patch.defaultTotalRows = raw ? Math.max(0, parseInt(raw, 10) || 0) || null : null;
		}
		if (form.has('quantity')) {
			const raw = String(form.get('quantity') ?? '').trim();
			patch.quantity = raw ? Math.max(0, parseInt(raw, 10) || 0) || null : null;
		}
		if (Object.keys(patch).length === 0) return fail(400, { error: 'Nothing to update' });
		await db
			.update(patternPieces)
			.set(patch)
			.where(and(eq(patternPieces.id, pieceId), eq(patternPieces.patternId, pattern.id)));
		return { ok: true };
	}
};
