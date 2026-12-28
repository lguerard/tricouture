import { fail, redirect } from '@sveltejs/kit';
import { t } from '$lib/i18n';
import { isUuid } from '$lib/uuid';
import { suggestMerges } from '$lib/patternMerge';
import { mergeCandidates, mergePatterns } from '$lib/server/services/mergePatterns';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const rows = await mergeCandidates(locals.user!.id);
	return { rows, groups: suggestMerges(rows) };
};

export const actions: Actions = {
	// `ids`: the patterns in making order, separated by commas.
	default: async ({ locals, request }) => {
		const form = await request.formData();
		const ids = String(form.get('ids') ?? '').split(',').filter(isUuid);
		const res = await mergePatterns(locals.user!.id, ids, String(form.get('title') ?? ''));
		if ('error' in res) return fail(400, { error: t(locals.locale, `merge.error.${res.error}`) });
		throw redirect(303, `/patterns/${res.id}`);
	}
};
