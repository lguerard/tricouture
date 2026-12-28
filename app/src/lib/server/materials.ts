import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { fabrics, projectFabrics, projectYarns, yarns } from '$lib/server/db/schema';

// The piece is drawn in the project's own materials: its yarns, most used
// first, or for sewing its fabrics (longest first) and the main one's print.
export async function materialColors(projectId: string, craft: string | null): Promise<{ colors: string[]; motif: string | null }> {
	if (craft === 'couture') {
		const rows = await db
			.select({ hex: fabrics.colorHex, motif: fabrics.motif })
			.from(projectFabrics)
			.innerJoin(fabrics, eq(projectFabrics.fabricId, fabrics.id))
			.where(eq(projectFabrics.projectId, projectId))
			.orderBy(desc(projectFabrics.lengthUsedCm));
		const colors = [...new Set(rows.map((r) => r.hex).filter((h): h is string => !!h))].slice(0, 4);
		if (colors.length) return { colors, motif: rows.find((r) => r.hex)?.motif ?? null };
	}
	const rows = await db
		.selectDistinct({ hex: yarns.colorHex, skeins: projectYarns.skeinsUsed })
		.from(projectYarns)
		.innerJoin(yarns, eq(projectYarns.yarnId, yarns.id))
		.where(and(eq(projectYarns.projectId, projectId), isNotNull(yarns.colorHex)))
		.orderBy(desc(projectYarns.skeinsUsed));
	return { colors: [...new Set(rows.map((y) => y.hex!))].slice(0, 4), motif: null };
}
