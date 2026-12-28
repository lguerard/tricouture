import { error, fail } from '@sveltejs/kit';
import { BIN_KINDS, binByCode, setBin, stashItems, type BinKind } from '$lib/server/bins';
import { isUuid } from '$lib/uuid';
import type { Actions, PageServerLoad } from './$types';

// One storage bin, opened from its QR code (tricouture://bin/<code>) or the
// bins list: what is in it, and putting stash items in or taking them out.
export const load: PageServerLoad = async ({ locals, params }) => {
	const uid = locals.user!.id;
	const bin = await binByCode(uid, params.code);
	if (!bin) throw error(404, 'Bin not found');
	const [items, others] = await Promise.all([stashItems(uid, bin.id, true), stashItems(uid, bin.id, false)]);
	return { bin: { id: bin.id, label: bin.label, location: bin.location, qrCode: bin.qrCode }, items, others };
};

async function move(locals: App.Locals, params: { code: string }, request: Request, into: boolean) {
	const uid = locals.user!.id;
	const bin = await binByCode(uid, params.code);
	if (!bin) return fail(404, { error: 'Not found' });
	const form = await request.formData();
	const kind = String(form.get('kind') ?? '') as BinKind;
	const id = String(form.get('id') ?? '');
	if (!BIN_KINDS.includes(kind) || !isUuid(id)) return fail(400, { error: 'Invalid item' });
	if (!(await setBin(uid, kind, id, into ? bin.id : null))) return fail(404, { error: 'Not found' });
	return { ok: true };
}

export const actions: Actions = {
	store: ({ locals, params, request }) => move(locals, params, request, true),
	unstore: ({ locals, params, request }) => move(locals, params, request, false)
};
