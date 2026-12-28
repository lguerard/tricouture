// Stash ↔ pattern: which yarn of the stash fits a pattern, and the gauge
// calculator. Pure, so the server, the pages and their tests share it.
import { YARN_WEIGHTS, yarnWeightCode } from '$lib/labels';

// A gauge (stitches per 10 cm, stockinette) → the usual yarn weight
// (Craft Yarn Council ranges, rounded so they do not overlap).
export function weightFromGauge(stitches: number | null | undefined): string | null {
	if (!stitches || stitches <= 0) return null;
	if (stitches >= 33) return 'lace';
	if (stitches >= 27) return 'fingering';
	if (stitches >= 23) return 'sport';
	if (stitches >= 21) return 'dk';
	if (stitches >= 18) return 'worsted';
	if (stitches >= 16) return 'aran';
	if (stitches >= 12) return 'bulky';
	return 'super-bulky';
}

// The weight a pattern asks for: given, else guessed from its gauge.
export function patternWeight(p: { yarnWeight?: string | null; gaugeStitches?: number | null }): string | null {
	const given = yarnWeightCode(p.yarnWeight);
	return YARN_WEIGHTS.includes(given) ? given : weightFromGauge(p.gaugeStitches);
}

// 0 = same weight, 1 = next one (often works, gauge to check), 2+ = no.
export function weightGap(a: string | null, b: string | null): number | null {
	const i = a ? YARN_WEIGHTS.indexOf(a) : -1;
	const j = b ? YARN_WEIGHTS.indexOf(yarnWeightCode(b)) : -1;
	return i < 0 || j < 0 ? null : Math.abs(i - j);
}

export type Fit = 'yes' | 'close' | 'short';
export type YarnLine = { weightCategory: string | null; yardsPerSkein: number | null; skeins: number };

// How a stash yarn fits a pattern: `yes` (same weight, enough meters),
// `close` (next weight, or meters unknown), `short` (right weight, not enough
// meters), or null (does not fit).
export function fitOf(
	pattern: { yarnWeight?: string | null; gaugeStitches?: number | null; yardageRequired?: number | null },
	yarn: YarnLine
): { fit: Fit; meters: number | null } | null {
	const gap = weightGap(patternWeight(pattern), yarn.weightCategory);
	if (gap === null || gap > 1) return null;
	const meters = yarn.yardsPerSkein ? Math.round(yarn.yardsPerSkein * yarn.skeins) : null;
	const need = pattern.yardageRequired ?? null;
	if (gap === 1) return { fit: 'close', meters };
	if (need && meters !== null && meters < need) return { fit: 'short', meters };
	return { fit: need && meters === null ? 'close' : 'yes', meters };
}

// Gauge calculator: the pattern's count of stitches (or rows) for my own
// gauge. `mine` and `theirs` are per 10 cm.
export function adjustCount(count: number, theirs: number, mine: number): number {
	if (!(count > 0 && theirs > 0 && mine > 0)) return count;
	return Math.round((count * mine) / theirs);
}

// How much bigger (> 0) or smaller (< 0) the piece comes out, in percent,
// knitting the pattern's numbers at my gauge.
export function sizeChangePct(theirs: number, mine: number): number {
	if (!(theirs > 0 && mine > 0)) return 0;
	return Math.round((theirs / mine - 1) * 100);
}
