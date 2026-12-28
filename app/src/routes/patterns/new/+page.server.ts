import { fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { patterns, patternFiles } from '$lib/server/db/schema';
import { saveUpload, saveDataUrl } from '$lib/server/storage';
import { autoFindCover, isStorableImage, resolveImageFromUrl } from '$lib/server/cover-search';
import { extractPdfText } from '$lib/server/pdf';
import { aiConfigured } from '$lib/server/ai/ollama';
import { patternEmbeddingText, embedDocument } from '$lib/server/embeddings';
import { suggestPatternInfo, mergePatternInfo, normalizeInfoLanguage } from '$lib/server/ai/patternInfo';
import { getPatternVocabulary } from '$lib/server/patternVocabulary';
import { t } from '$lib/i18n';
import { yarnWeightCode } from '$lib/labels';
import type { Actions } from './$types';
import type { Craft } from '$lib/server/db/schema';

function parseCraft(v: string): Craft | null {
	return v === 'couture' || v === 'tricot' || v === 'crochet' ? v : null;
}

function intOrNull(v: FormDataEntryValue | null): number | null {
	const n = parseInt(String(v ?? ''), 10);
	return Number.isFinite(n) ? n : null;
}

export const actions: Actions = {
	default: async (event) => {
		const uid = event.locals.user!.id;
		const form = await event.request.formData();

		const title = String(form.get('title') ?? '').trim();
		const craft = parseCraft(String(form.get('craft') ?? ''));
		if (!title || !craft) {
			return fail(400, { error: t(event.locals.locale, 'patterns.new.error.missingFields') });
		}

		let tags = String(form.get('tags') ?? '')
			.split(',')
			.map((t) => t.trim())
			.filter(Boolean);
		const garmentType = String(form.get('garmentType') ?? '').trim() || null;
		const designer = String(form.get('designer') ?? '').trim() || null;
		const language = String(form.get('language') ?? '').trim() || null;
		const difficulty = intOrNull(form.get('difficulty'));
		const sizes = String(form.get('sizes') ?? '').trim() || null;
		const gaugeStitches = intOrNull(form.get('gaugeStitches'));
		const gaugeRows = intOrNull(form.get('gaugeRows'));
		const yardageRequired = intOrNull(form.get('yardageRequired'));
		const aiLanguage = normalizeInfoLanguage(form.get('aiLanguage'));

		const inserted = (
			await db
				.insert(patterns)
				.values({
					ownerId: uid,
					title,
					craft,
					garmentType,
					designer,
					source: String(form.get('source') ?? '').trim() || null,
					language,
					difficulty,
					sizes,
					gaugeStitches,
					gaugeRows,
					yardageRequired,
					yarnWeight: yarnWeightCode(String(form.get('yarnWeight') ?? '')) || null,
					notes: String(form.get('notes') ?? '').trim() || null,
					tags
				})
				.returning({ id: patterns.id })
		)[0];

		// Files (PDF/images). The first PDF feeds the full-text search index.
		const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
		let extractedText: string | null = null;
		let firstImagePath: string | null = null;
		let first = true;
		for (const file of files) {
			const saved = await saveUpload(uid, file, 'patterns');
			if (!firstImagePath && saved.mimeType.startsWith('image/')) firstImagePath = saved.storedPath;
			await db.insert(patternFiles).values({
				patternId: inserted.id,
				filename: saved.filename,
				storedPath: saved.storedPath,
				mimeType: saved.mimeType,
				sizeBytes: saved.sizeBytes,
				isPrimary: first
			});
			first = false;
			if (!extractedText && saved.mimeType === 'application/pdf') {
				extractedText = await extractPdfText(Buffer.from(await file.arrayBuffer()));
			}
		}

		const updates: Record<string, unknown> = {};
		if (extractedText) updates.extractedText = extractedText;

		// Auto-fill only fields the form left empty -- an explicit choice is
		// never overridden. Best-effort, same policy as the embedding step below.
		// Gated on the user's own aiAutoFillEnabled setting (account page), on
		// top of aiConfigured() (whether Ollama is reachable at all).
		if (aiConfigured() && event.locals.user!.aiAutoFillEnabled) {
			try {
				const vocabulary = await getPatternVocabulary(uid);
				const suggested = await suggestPatternInfo(
					[title, String(form.get('notes') ?? '').trim(), extractedText].filter(Boolean).join('\n\n'),
					aiLanguage,
					vocabulary,
					{ craft, garmentType }
				);
				const merged = mergePatternInfo(
					{ tags, garmentType, designer, language, difficulty, sizes, gaugeStitches, gaugeRows, yardageRequired },
					suggested,
					vocabulary
				);
				tags = merged.tags;
				Object.assign(updates, merged.updates);
			} catch {
				/* Ollama absent — the pattern is created as typed */
			}
		}

		// Cover: explicit URL > uploaded image > web search on designer + title.
		// Runs after auto-fill so a designer read off the PDF can drive the search.
		const coverUrl = String(form.get('coverUrl') ?? '').trim();
		const coverDesigner = (updates.designer as string | undefined) ?? designer;
		let coverData: string | null = null;
		if (coverUrl) coverData = await resolveImageFromUrl(coverUrl);
		else if (!firstImagePath && coverDesigner) {
			coverData = await autoFindCover({ designer: coverDesigner, title, craft });
		}
		if (coverData && isStorableImage(coverData)) {
			updates.coverPath = (await saveDataUrl(uid, coverData, 'patterns/covers'))?.storedPath ?? firstImagePath;
		} else if (firstImagePath) {
			updates.coverPath = firstImagePath;
		}

		if (aiConfigured()) {
			try {
				updates.embedding = await embedDocument(
					patternEmbeddingText({
						title,
						craft,
						garmentType: (updates.garmentType as string | undefined) ?? garmentType,
						designer: (updates.designer as string | undefined) ?? designer,
						tags,
						notes: String(form.get('notes') ?? '').trim(),
						extractedText
					})
				);
			} catch { /* Ollama absent — semantic search unavailable */ }
		}

		if (Object.keys(updates).length) {
			await db.update(patterns).set(updates).where(eq(patterns.id, inserted.id));
		}

		throw redirect(303, `/patterns/${inserted.id}`);
	}
};
