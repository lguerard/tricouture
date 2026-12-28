import { and, or, eq, desc, inArray, isNull, ne, sql } from 'drizzle-orm';
import { fitOf } from '$lib/matching';
import { notAdventSecret } from '$lib/server/access';
import { db } from '$lib/server/db';
import { patterns, patternFiles, users, yarns, type Craft } from '$lib/server/db/schema';
import { getAllVisibleTags } from '$lib/server/patternTags';
import { getTagColorOverrides } from '$lib/server/tagColorOverrides';
import { assignTagColors } from '$lib/tagColor';
import type { PageServerLoad } from './$types';

const PAGE_SIZE = 48;

export const load: PageServerLoad = async ({ locals, url }) => {
	const uid = locals.user!.id;
	const q = (url.searchParams.get('q') ?? '').trim();
	const rawCraft = url.searchParams.get('craft') ?? '';
	const craftFilter: Craft | '' = rawCraft === 'couture' || rawCraft === 'tricot' || rawCraft === 'crochet' ? rawCraft : '';
	const scope = url.searchParams.get('scope') ?? ''; // '', 'mine', 'shared'
	const tagFilter = (url.searchParams.get('tag') ?? '').trim();
	const feasible = url.searchParams.get('feasible') === '1';
	const pageNum = Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10) || 1);

	// Visible: own patterns + those shared by others.
	const conds = [or(eq(patterns.ownerId, uid), eq(patterns.isShared, true))!, notAdventSecret(uid, patterns.id)];
	if (scope === 'mine') conds.push(eq(patterns.ownerId, uid));
	if (scope === 'shared') conds.push(and(eq(patterns.isShared, true), sql`${patterns.ownerId} <> ${uid}`)!);
	if (craftFilter) conds.push(eq(patterns.craft, craftFilter));
	if (tagFilter) {
		// jsonb containment: patterns.tags is a jsonb string[] column.
		conds.push(sql`${patterns.tags} @> ${JSON.stringify([tagFilter])}::jsonb`);
	}
	if (q) {
		// Full-text search (French dictionary) on title + extracted PDF text,
		// with an ILIKE fallback for partial title matches, plus a match against
		// any tag (substring, case-insensitive) so typing a tag in the search box
		// finds it too -- not just clicking it on a pattern.
		conds.push(
			sql`(
				to_tsvector('french', coalesce(${patterns.title}, '') || ' ' || coalesce(${patterns.extractedText}, ''))
					@@ plainto_tsquery('french', ${q})
				or ${patterns.title} ilike ${'%' + q + '%'}
				or exists (
					select 1 from jsonb_array_elements_text(${patterns.tags}) as tag
					where tag ilike ${'%' + q + '%'}
				)
			)`
		);
	}

	// "Doable with my stash": a yarn of the account fits (right weight, enough
	// meters). Worked out here, before paging, over the patterns the filters
	// keep (a family library is a few hundred patterns at most).
	if (feasible) {
		const [candidates, stash] = await Promise.all([
			db
				.select({ id: patterns.id, yarnWeight: patterns.yarnWeight, gaugeStitches: patterns.gaugeStitches, yardageRequired: patterns.yardageRequired })
				.from(patterns)
				.where(and(...conds, ne(patterns.craft, 'couture'))),
			db.select({ weightCategory: yarns.weightCategory, yardsPerSkein: yarns.yardsPerSkein, skeins: yarns.skeins }).from(yarns).where(eq(yarns.ownerId, uid))
		]);
		const ok = candidates.filter((p) => stash.some((y) => fitOf(p, y)?.fit === 'yes')).map((p) => p.id);
		conds.push(ok.length ? inArray(patterns.id, ok) : sql`false`);
	}

	// Distinct tags across everything visible to the user, for the filter dropdown --
	// independent of the current search/craft/scope/tag filters so the list of
	// choices doesn't shrink as filters are applied. Also the basis for
	// collision-free tag colors (assignTagColors): every tag pill on this page
	// comes from one of these patterns, so this set always covers them.
	const allTags = await getAllVisibleTags(uid);
	const tagColors = assignTagColors(allTags, await getTagColorOverrides(uid));

	const rows = await db
		.select({
			id: patterns.id,
			title: patterns.title,
			craft: patterns.craft,
			garmentType: patterns.garmentType,
			designer: patterns.designer,
			difficulty: patterns.difficulty,
			tags: patterns.tags,
			coverPath: patterns.coverPath,
			ownerId: patterns.ownerId,
			isShared: patterns.isShared,
			source: patterns.source,
			// A pattern is either a file or a link (sometimes both). EXISTS rather
			// than a join: one row per pattern, whatever the number of files.
			hasFile: sql<boolean>`exists (
				select 1 from ${patternFiles} where ${patternFiles.patternId} = ${patterns.id}
			)`,
			ownerName: users.displayName
		})
		.from(patterns)
		.innerJoin(users, eq(patterns.ownerId, users.id))
		.where(and(...conds))
		.orderBy(desc(patterns.updatedAt))
		.limit(PAGE_SIZE)
		.offset((pageNum - 1) * PAGE_SIZE);

	const total = Number(
		(await db.select({ n: sql<number>`count(*)` }).from(patterns).where(and(...conds)))[0]?.n ?? 0
	);

	// The user's own patterns still without a cover (made before covers were
	// found automatically), whatever the filters: the "find missing covers"
	// button goes through all of them.
	const missingCovers = (
		await db
			.select({ id: patterns.id })
			.from(patterns)
			.where(and(eq(patterns.ownerId, uid), isNull(patterns.coverPath)))
			.orderBy(desc(patterns.updatedAt))
	).map((r) => r.id);

	// Tag ownership for display (without exposing the raw ownerId to the client).
	const mapped = rows.map(({ ownerId, source, ...r }) => ({
		...r,
		mine: ownerId === uid,
		// Only whether it is a link, not the link itself: the list does not
		// display it, and the fiche is one click away.
		hasLink: /^https?:\/\//i.test((source ?? '').trim())
	}));

	return {
		rows: mapped,
		q,
		craftFilter,
		scope,
		tagFilter,
		feasible,
		allTags,
		tagColors,
		pageNum,
		pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
		total,
		missingCovers
	};
};
