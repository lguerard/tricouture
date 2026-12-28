import { and, eq, isNull, ne, or, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { db } from '$lib/server/db';
import { fabrics, notions, storageBins, tools, yarns } from '$lib/server/db/schema';

// What can be put in a storage bin: anything of the stash.
export const BIN_KINDS = ['yarn', 'fabric', 'notion', 'tool'] as const;
export type BinKind = (typeof BIN_KINDS)[number];
const TABLES = { yarn: yarns, fabric: fabrics, notion: notions, tool: tools } as const;

export type BinItem = {
	kind: BinKind;
	id: string;
	label: string;
	colorHex: string | null;
	toolType: string | null;
	sizeMm: number | null;
	binId: string | null;
};

// The account's bin with this printed code (what its QR encodes), or null.
export async function binByCode(uid: string, code: string) {
	return (
		(await db
			.select()
			.from(storageBins)
			.where(and(eq(storageBins.ownerId, uid), eq(storageBins.qrCode, code)))
			.limit(1))[0] ?? null
	);
}

// The stash items in a bin (`inBin`), or every item not in it.
export async function stashItems(uid: string, binId: string, inBin: boolean): Promise<BinItem[]> {
	const where = (t: { ownerId: AnyPgColumn; binId: AnyPgColumn }): SQL =>
		and(eq(t.ownerId, uid), inBin ? eq(t.binId, binId) : or(isNull(t.binId), ne(t.binId, binId)))!;
	const [y, f, n, tl] = await Promise.all([
		db
			.select({ id: yarns.id, brand: yarns.brand, name: yarns.name, colorway: yarns.colorway, colorHex: yarns.colorHex, binId: yarns.binId })
			.from(yarns)
			.where(where(yarns)),
		db.select({ id: fabrics.id, name: fabrics.name, colorHex: fabrics.colorHex, binId: fabrics.binId }).from(fabrics).where(where(fabrics)),
		db.select({ id: notions.id, name: notions.name, binId: notions.binId }).from(notions).where(where(notions)),
		db.select({ id: tools.id, type: tools.type, sizeMm: tools.sizeMm, binId: tools.binId }).from(tools).where(where(tools))
	]);
	const base = { colorHex: null, toolType: null, sizeMm: null };
	return [
		...y.map((r) => ({
			...base,
			kind: 'yarn' as const,
			id: r.id,
			label: [r.brand, r.name, r.colorway].filter(Boolean).join(' · ') || '—',
			colorHex: r.colorHex,
			binId: r.binId
		})),
		...f.map((r) => ({ ...base, kind: 'fabric' as const, id: r.id, label: r.name || '—', colorHex: r.colorHex, binId: r.binId })),
		...n.map((r) => ({ ...base, kind: 'notion' as const, id: r.id, label: r.name, binId: r.binId })),
		...tl.map((r) => ({ ...base, kind: 'tool' as const, id: r.id, label: '', toolType: r.type, sizeMm: r.sizeMm, binId: r.binId }))
	];
}

// Puts an item of the account in a bin (or takes it out with null).
export async function setBin(uid: string, kind: BinKind, id: string, binId: string | null): Promise<boolean> {
	const t = TABLES[kind];
	const done = await db
		.update(t)
		.set({ binId })
		.where(and(eq(t.id, id), eq(t.ownerId, uid)))
		.returning({ id: t.id });
	return done.length > 0;
}
