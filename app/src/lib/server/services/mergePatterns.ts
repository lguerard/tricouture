// Several patterns that are the parts of one piece → a single pattern.
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { readFile } from 'node:fs/promises';
import { db } from '$lib/server/db';
import { adventCalendars, adventDays, patternFiles, patternPieces, patterns, projectPieceProgress, projectReading, projects, shares } from '$lib/server/db/schema';
import { absolutePath, deleteStored } from '$lib/server/storage';
import { aiConfigured } from '$lib/server/ai/ollama';
import { embedDocument, patternEmbeddingText } from '$lib/server/embeddings';
import { mergeNotes, type MergeRow } from '$lib/patternMerge';

export const MERGE_MAX = 40;

export type MergeError = 'few' | 'missing' | 'craft' | 'locked';

// A pattern waiting behind a closed door must stay as it is: merged, that
// door would hand over the whole piece at once.
async function lockedIds(ids: string[], exec: Pick<typeof db, 'select'> = db): Promise<Set<string>> {
	if (!ids.length) return new Set();
	const rows = await exec
		.select({ id: adventDays.patternId })
		.from(adventDays)
		.where(and(inArray(adventDays.patternId, ids), isNull(adventDays.openedAt)));
	return new Set(rows.map((r) => r.id!));
}

// The account's own patterns, as the merge page lists them.
export async function mergeCandidates(uid: string) {
	const own = await db
		.select({ id: patterns.id, title: patterns.title, craft: patterns.craft, coverPath: patterns.coverPath })
		.from(patterns)
		.where(eq(patterns.ownerId, uid))
		.orderBy(asc(patterns.title));
	const ids = own.map((p) => p.id);
	if (!ids.length) return [];
	const [doors, files, locked] = await Promise.all([
		db
			.select({ id: adventDays.openedPatternId, day: adventDays.day, isMain: adventDays.isMain, year: adventCalendars.year })
			.from(adventDays)
			.innerJoin(adventCalendars, eq(adventCalendars.id, adventDays.calendarId))
			.where(and(eq(adventCalendars.recipientId, uid), inArray(adventDays.openedPatternId, ids)))
			.orderBy(asc(adventCalendars.year), asc(adventDays.day)),
		db.select({ id: patternFiles.patternId }).from(patternFiles).where(inArray(patternFiles.patternId, ids)),
		lockedIds(ids)
	]);
	const door = new Map<string, (typeof doors)[number]>();
	for (const d of doors) if (!door.has(d.id!)) door.set(d.id!, d);
	const count = new Map<string, number>();
	for (const f of files) count.set(f.id, (count.get(f.id) ?? 0) + 1);
	return own.map((p) => {
		const d = door.get(p.id);
		return {
			...p,
			files: count.get(p.id) ?? 0,
			locked: locked.has(p.id),
			year: d?.year ?? null,
			day: d?.day ?? null,
			isMain: d?.isMain ?? false
		} satisfies MergeRow & Record<string, unknown>;
	});
}

const read = (path: string) => readFile(absolutePath(path)).catch(() => null);

// Merges `ids` (in making order) into the first one, which keeps its id. All
// or nothing; the stored files that are no longer used go last, once the
// database is right.
export async function mergePatterns(uid: string, ids: string[], title: string): Promise<{ id: string } | { error: MergeError }> {
	ids = [...new Set(ids)];
	if (ids.length < 2 || ids.length > MERGE_MAX) return { error: 'few' };

	const result = await db.transaction(async (tx): Promise<{ error: MergeError } | { merged: typeof patterns.$inferSelect; unused: string[] }> => {
		const rows = await tx.select().from(patterns).where(and(inArray(patterns.id, ids), eq(patterns.ownerId, uid))).for('update');
		if (rows.length !== ids.length) return { error: 'missing' };
		const parts = ids.map((id) => rows.find((r) => r.id === id)!);
		if (new Set(parts.map((p) => p.craft)).size > 1) return { error: 'craft' };
		if ((await lockedIds(ids, tx)).size) return { error: 'locked' };

		const target = parts[0];
		const others = ids.slice(1);
		const allFiles = await tx
			.select()
			.from(patternFiles)
			.where(inArray(patternFiles.patternId, ids))
			.orderBy(asc(patternFiles.position), asc(patternFiles.createdAt));
		const allPieces = await tx.select().from(patternPieces).where(inArray(patternPieces.patternId, ids)).orderBy(asc(patternPieces.position));

		// Files, part after part. The very same file given twice (one pattern
		// behind two doors) is kept once.
		const kept: (typeof patternFiles.$inferSelect)[] = [];
		const names = new Set<string>();
		const unused: string[] = [];
		const copies = new Set<string>(); // parts that bring no file of their own
		for (const part of parts) {
			const mine = allFiles.filter((f) => f.patternId === part.id);
			let fresh = 0;
			for (const f of mine) {
				let twin: typeof f | undefined;
				for (const k of kept) {
					if (k.patternId === part.id || k.sizeBytes !== f.sizeBytes || k.mimeType !== f.mimeType) continue;
					const [a, b] = await Promise.all([read(k.storedPath), read(f.storedPath)]);
					if (a && b && a.equals(b)) {
						twin = k;
						break;
					}
				}
				if (twin) {
					await tx.update(projectReading).set({ fileId: twin.id }).where(eq(projectReading.fileId, f.id));
					await tx.delete(patternFiles).where(eq(patternFiles.id, f.id));
					unused.push(f.storedPath);
					continue;
				}
				fresh++;
				// "patron.pdf" in every part: say which part each one is.
				let filename = f.filename;
				if (names.has(filename.toLowerCase())) filename = `${part.title.slice(0, 120)} - ${f.filename}`.slice(-255);
				names.add(filename.toLowerCase());
				await tx
					.update(patternFiles)
					.set({ patternId: target.id, filename, position: kept.length, isPrimary: kept.length === 0 })
					.where(eq(patternFiles.id, f.id));
				kept.push(f);
			}
			if (mine.length && !fresh) copies.add(part.id);
		}

		// Pieces, part after part, with the progress projects made on them.
		const byName = new Map<string, string>();
		let position = 0;
		for (const part of parts) {
			for (const x of allPieces.filter((x) => x.patternId === part.id)) {
				const same = byName.get(x.name.trim().toLowerCase());
				if (same && copies.has(part.id)) {
					// The same pattern twice: one piece, whose progress follows.
					// A project with progress on both copies keeps the one already there.
					const taken = (await tx.select({ id: projectPieceProgress.projectId }).from(projectPieceProgress).where(eq(projectPieceProgress.pieceId, same))).map((r) => r.id);
					if (taken.length) {
						await tx.delete(projectPieceProgress).where(and(eq(projectPieceProgress.pieceId, x.id), inArray(projectPieceProgress.projectId, taken)));
					}
					await tx.update(projectPieceProgress).set({ pieceId: same }).where(eq(projectPieceProgress.pieceId, x.id));
					await tx.delete(patternPieces).where(eq(patternPieces.id, x.id));
					continue;
				}
				const name = same ? `${x.name.slice(0, 80)} (${part.title.slice(0, 70)})` : x.name;
				if (!same) byName.set(x.name.trim().toLowerCase(), x.id);
				await tx.update(patternPieces).set({ patternId: target.id, name, position: position++ }).where(eq(patternPieces.id, x.id));
			}
		}

		// Whatever pointed to a part now points to the whole.
		await tx.update(projects).set({ patternId: target.id }).where(inArray(projects.patternId, others));
		await tx.update(adventDays).set({ patternId: target.id }).where(inArray(adventDays.patternId, others));
		await tx.update(adventDays).set({ openedPatternId: target.id }).where(inArray(adventDays.openedPatternId, others));

		// Sharing: only with those who could see every part, with the weaker role.
		const shared = await tx.select().from(shares).where(and(eq(shares.resourceType, 'pattern'), inArray(shares.resourceId, ids)));
		for (const s of shared.filter((s) => s.resourceId === target.id)) {
			const all = shared.filter((x) => x.userId === s.userId);
			if (all.length < ids.length) await tx.delete(shares).where(eq(shares.id, s.id));
			else if (all.some((x) => x.role === 'view')) await tx.update(shares).set({ role: 'view' }).where(eq(shares.id, s.id));
		}
		await tx.delete(shares).where(and(eq(shares.resourceType, 'pattern'), inArray(shares.resourceId, others)));

		const first = <K extends keyof typeof target>(k: K) => parts.find((p) => p[k] !== null && p[k] !== '')?.[k] ?? target[k];
		const gauge = parts.find((p) => p.gaugeStitches !== null) ?? parts.find((p) => p.gaugeRows !== null) ?? target;
		// A cover that was a duplicate file is replaced by the copy that stays.
		const coverPath = parts.map((p) => p.coverPath).find((c) => c && !unused.includes(c)) ?? null;
		const [merged] = await tx
			.update(patterns)
			.set({
				title: title.trim().slice(0, 255) || target.title,
				garmentType: first('garmentType'),
				designer: first('designer'),
				source: first('source'),
				language: first('language'),
				difficulty: parts.reduce<number | null>((m, p) => (p.difficulty === null ? m : Math.max(m ?? 0, p.difficulty)), null),
				sizes: first('sizes'),
				gaugeStitches: gauge.gaugeStitches,
				gaugeRows: gauge.gaugeRows,
				yardageRequired: first('yardageRequired'),
				yarnWeight: first('yarnWeight'),
				tags: [...new Set(parts.flatMap((p) => p.tags ?? []))],
				notes: mergeNotes(parts),
				isShared: parts.every((p) => p.isShared),
				coverPath,
				extractedText: [...new Set(parts.map((p) => p.extractedText?.trim()).filter(Boolean))].join('\n\n') || null,
				embedding: null,
				updatedAt: new Date()
			})
			.where(eq(patterns.id, target.id))
			.returning();
		await tx.delete(patterns).where(inArray(patterns.id, others));

		for (const p of parts) if (p.coverPath && p.coverPath !== coverPath) unused.push(p.coverPath);
		return { merged, unused };
	});
	if ('error' in result) return result;

	const { merged, unused } = result;
	const paths = [...new Set(unused)];
	if (paths.length) {
		// Never a file another row still shows.
		const used = new Set([
			...(await db.select({ p: patternFiles.storedPath }).from(patternFiles).where(inArray(patternFiles.storedPath, paths))).map((r) => r.p),
			...(await db.select({ p: patterns.coverPath }).from(patterns).where(inArray(patterns.coverPath, paths))).map((r) => r.p)
		]);
		for (const p of paths) if (!used.has(p)) await deleteStored(p);
	}
	if (aiConfigured()) {
		try {
			await db.update(patterns).set({ embedding: await embedDocument(patternEmbeddingText(merged)) }).where(eq(patterns.id, merged.id));
		} catch {
			/* Ollama absent — the next indexing fills it in */
		}
	}
	return { id: merged.id };
}
