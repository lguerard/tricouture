<script lang="ts">
	import platre from '$lib/img/platre.webp';
	import fenetre from '$lib/img/fenetre.webp';

	// The piece being made, edge to edge: real knit rows hanging from the
	// needle (one more per counted row), crochet rows under the hook, or a
	// seam running through the cloth for sewing, which has no rows; the cloth
	// takes the project's fabric colours and print (`motif`). Decorative: the
	// numbers are in the page.
	let {
		craft = null,
		row = 0,
		total = null,
		pct = 0,
		colors = [],
		motif = null,
		empty = false
	}: {
		craft?: string | null;
		row?: number;
		total?: number | null;
		pct?: number;
		colors?: string[];
		motif?: string | null;
		empty?: boolean;
	} = $props();

	const W = 18; // one stitch
	const H = 15; // one row
	const COLS = 89;
	const SHOWN = 27; // rows that fit under the needle, on the widest screens

	const light = (hex: string) => {
		const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
		return 0.299 * r + 0.587 * g + 0.114 * b > 150;
	};
	// The project's yarns first; missing colours come from the theme.
	const palette = $derived.by(() => {
		const own = colors.filter((c) => /^#[0-9a-f]{6}$/i.test(c));
		const main = own[0] ?? 'var(--yarn)';
		const second = own[1] ?? (own[0] && light(own[0]) ? 'var(--yarn)' : '#f8ecd8');
		return [main, second, own[2] ?? '#e6a53b', own[3] ?? '#2f8c86'];
	});

	// Dots, a Nordic star, a wave: 28 rows, then again.
	function colorAt(r: number, c: number): number {
		r = ((r % 28) + 28) % 28;
		if (r === 1 || r === 19) return c % 4 === 0 ? 2 : 0;
		if (r > 2 && r < 18) {
			const a = Math.abs((c % 16) - 8);
			const b = Math.abs(r - 10);
			const max = Math.max(a, b);
			const min = Math.min(a, b);
			if ((max <= 7 && min > 0 && min < max && max + min <= 8) || max === 0) return 1;
			return (a === 8 && b < 2) || (a === 7 && b === 0) ? 2 : 0;
		}
		if (r > 20 && r < 27) {
			const z = Math.abs((c % 8) - 4);
			return r - 21 === z ? 3 : r - 22 === z ? 1 : 0;
		}
		return 0;
	}
	// A knit stitch is a V of two legs; a crochet stitch is a chain loop on
	// top of a short post (drawn even-odd, so the loop has its hole).
	const knit = (x: number) => `M${x} 0q9 4 9 22q-9-5-9-22zM${x + 18} 0q-9 4-9 22q9-5 9-22z`;
	const crochet = (x: number) =>
		`M${x} 4a9 4 0 1 0 18 0a9 4 0 1 0-18 0zM${x + 5} 4a4 1.6 0 1 0 8 0a4 1.6 0 1 0-8 0zM${x + 1.5} 6.5q7.5 3 15 0l-2 14.5q-5.5 2.5-11 0z`;
	const cache = new Map<string, string[]>();
	function rowPaths(r: number, hook: boolean): string[] {
		const k = r % 28;
		const key = `${hook ? 'c' : 'k'}${k}`;
		let paths = cache.get(key);
		if (!paths) {
			paths = ['', '', '', ''];
			for (let c = 0; c < COLS; c++) paths[colorAt(k, c)] += (hook ? crochet : knit)(c * W - 1);
			cache.set(key, paths);
		}
		return paths;
	}

	const sewing = $derived(craft === 'couture');
	const hook = $derived(craft === 'crochet');
	// Prints drawn on the cloth; anything else stays plain.
	const PRINTS = ['stripes', 'dots', 'plaid', 'chevron', 'floral'];
	const print = $derived(motif && PRINTS.includes(motif) ? motif : null);
	const done = $derived(!sewing && !!total && row >= total);
	// One extra row above the needle, ready to come down at the next tap.
	const rows = $derived(
		empty || sewing ? [] : Array.from({ length: SHOWN + 1 }, (_, i) => row + 1 - i).filter((r) => r > 0)
	);
	// Where the cloth ends: a piece just begun is short.
	const bottom = $derived(Math.min(640, Math.max(226, 208 + row * H)));
	const seam = $derived(620 + (360 * Math.min(100, Math.max(0, pct))) / 100);

	// Golden light when the last rows come.
	const near = $derived(empty ? 0 : done || pct >= 100 ? 1 : Math.max(0, (pct - 70) / 45));
	$effect(() => {
		const root = document.documentElement.style;
		if (near > 0) {
			const mix = (name: string, base: string, warm: string) =>
				root.setProperty(name, `color-mix(in srgb, ${warm} ${Math.round(near * 55)}%, ${base})`);
			// --gold1/--gold2 are deep ambers in dark mode (app.css), so the
			// top of the wall never lights up behind light text.
			mix('--s1', 'color-mix(in srgb, var(--accent) 13%, var(--bg))', 'color-mix(in srgb, var(--gold1) 45%, var(--bg))');
			mix('--s2', 'color-mix(in srgb, var(--accent) 34%, var(--bg))', 'color-mix(in srgb, var(--gold2) 70%, var(--bg))');
		}
		return () => ['--s1', '--s2'].forEach((n) => root.removeProperty(n));
	});
</script>

<svg class="ouvrage" class:done viewBox="0 0 1600 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
	<defs>
		<linearGradient id="ov-wall" gradientUnits="userSpaceOnUse" x1="0" y1="-200" x2="1600" y2="640"><stop stop-color="var(--s1)" /><stop offset="1" stop-color="var(--s2)" /></linearGradient>
		<linearGradient id="ov-needle" x2="0" y2="1"><stop stop-color="#f6d9a6" /><stop offset=".4" stop-color="#d7a35c" /><stop offset="1" stop-color="#8f5c26" /></linearGradient>
		<linearGradient id="ov-fold" x2="1"><stop stop-opacity=".22" /><stop offset=".12" stop-opacity="0" /><stop offset=".3" stop-opacity=".12" /><stop offset=".44" stop-color="#fff" stop-opacity=".14" /><stop offset=".56" stop-opacity=".02" /><stop offset=".7" stop-opacity=".14" /><stop offset=".84" stop-color="#fff" stop-opacity=".1" /><stop offset="1" stop-opacity=".2" /></linearGradient>
		<linearGradient id="ov-shade" x2="0" y2="1"><stop stop-opacity=".38" /><stop offset="1" stop-opacity="0" /></linearGradient>
		<pattern id="ov-weave" width="8" height="8" patternUnits="userSpaceOnUse"><path fill="#fff" opacity=".07" d="M0 0h4v4H0zM4 4h4v4H4z" /><path fill="#000" opacity=".08" d="M4 0h4v4H4zM0 4h4v4H0z" /></pattern>
		<pattern id="ov-stripes" width="60" height="60" patternUnits="userSpaceOnUse"><path fill={palette[1]} d="M0 0h60v18H0z" /></pattern>
		<pattern id="ov-dots" width="44" height="44" patternUnits="userSpaceOnUse"><circle fill={palette[1]} cx="11" cy="11" r="6" /><circle fill={palette[1]} cx="33" cy="33" r="6" /></pattern>
		<pattern id="ov-plaid" width="96" height="96" patternUnits="userSpaceOnUse"><path fill={palette[1]} opacity=".45" d="M0 30h96v22H0zM30 0h22v96H30z" /><path fill={palette[2]} opacity=".55" d="M0 70h96v4H0zM70 0h4v96h-4z" /></pattern>
		<pattern id="ov-chevron" width="64" height="40" patternUnits="userSpaceOnUse"><path fill="none" stroke={palette[1]} stroke-width="9" d="M-2 30L32 6l34 24" /></pattern>
		<pattern id="ov-floral" width="90" height="90" patternUnits="userSpaceOnUse"><g fill={palette[1]}><circle cx="22" cy="14" r="7" /><circle cx="14" cy="24" r="7" /><circle cx="30" cy="24" r="7" /><circle cx="22" cy="32" r="7" /><circle cx="67" cy="59" r="6" /><circle cx="60" cy="68" r="6" /><circle cx="74" cy="68" r="6" /><circle cx="67" cy="76" r="6" /></g><circle fill={palette[2]} cx="22" cy="23" r="5" /><circle fill={palette[2]} cx="67" cy="67" r="4" /></pattern>
		<linearGradient id="ov-hook" x2="1"><stop stop-color="#cfd6de" /><stop offset=".5" stop-color="#f4f6f8" /><stop offset="1" stop-color="#8c96a1" /></linearGradient>
		<pattern id="ov-plaster" width="1040" height="1000" patternUnits="userSpaceOnUse"><image href={platre} width="1040" height="1000" /></pattern>
		<mask id="ov-window"><image href={fenetre} x="690" y="-330" width="1024" height="960" /></mask>
		<clipPath id="ov-cut"><path d="M0 226H1600V640H0z" /></clipPath>
	</defs>
	<path fill="url(#ov-wall)" d="M0-900H1600V640H0z" />
	<path class="plaster" fill="url(#ov-plaster)" d="M0-900H1600V640H0z" />
	<path class="beams" fill="var(--s3)" mask="url(#ov-window)" d="M0-900H1600V640H0z" />

	{#if sewing && !empty}
		<g style={`color:${palette[0]}`}>
			<path fill="currentColor" d="M0 226c200-14 420 12 800 0s560-10 800 2v412H0z" />
			{#if print}<path fill={`url(#ov-${print})`} d="M0 226c200-14 420 12 800 0s560-10 800 2v412H0z" />{/if}
			<path fill="url(#ov-weave)" d="M0 226c200-14 420 12 800 0s560-10 800 2v412H0z" />
			<path fill="url(#ov-fold)" d="M0 218H1600V640H0z" />
			<path fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2" stroke-dasharray="2 10" d="M0 330H1600" />
			<path class="seam" fill="none" stroke={palette[1]} stroke-width="6" stroke-linecap="round" stroke-dasharray="16 12" style={`clip-path: inset(-20px ${1600 - seam}px -20px 0)`} d="M8 330H1600" />
			<g class="sew" style={`transform: translateX(${seam}px)`}>
				<path fill="none" stroke={palette[1]} stroke-width="3" d="M-6 330c20 0 24-34 44-46" />
				<path fill="#e9edf2" stroke="#7d8793" stroke-width="1" d="M0 334L64 262c6-6 14 2 8 8z" /><path stroke="#7d8793" stroke-width="3" stroke-linecap="round" d="M56 277l8-9" />
			</g>
		</g>
	{:else}
		{#if rows.length}
			<g clip-path="url(#ov-cut)">
				<g class="fabric" style={`transform: translateY(${222 + (row - 1) * H}px)`}>
					<path fill={palette[0]} style="filter: brightness(.68)" d={`M0 ${-(row + 1) * H}H1600V${-Math.max(0, row - SHOWN) * H + (row > SHOWN ? 0 : 4)}H0z`} />
					{#each rows as r (r)}
						<g transform={`translate(0 ${-r * H})`}>
							{#each rowPaths(r, hook) as d, i}{#if d}<path fill={palette[i]} fill-rule="evenodd" {d} />{/if}{/each}
						</g>
					{/each}
				</g>
				<path fill="url(#ov-fold)" d={`M0 226H1600V${bottom}H0z`} />
				<path fill="url(#ov-shade)" d={`M0 226H1600V${Math.min(252, bottom)}H0z`} />
			</g>
		{/if}
		{#if hook}
			<!-- The crochet hook, its tip caught in the last row, the yarn around it. -->
			<g class="needle">
				<path fill="none" stroke="#000" stroke-opacity=".16" stroke-width="16" stroke-linecap="round" d="M1186 236L1462-46" />
				<path fill="none" stroke="url(#ov-hook)" stroke-width="13" stroke-linecap="round" d="M1192 220L1460-54" />
				<path fill="url(#ov-needle)" d="M1290 133l40-41 26 26-40 41z" />
				<path fill="none" stroke="url(#ov-hook)" stroke-width="9" stroke-linecap="round" d="M1194 218c-6 7-16 12-24 6s-2-14 6-16" />
				{#if !empty}
					<ellipse fill="none" stroke={palette[0]} stroke-width="6" cx="1212" cy="200" rx="15" ry="7" transform="rotate(-46 1212 200)" />
					<path fill="none" stroke={palette[0]} stroke-width="5" stroke-linecap="round" d="M1226 190c30-30 70-20 110-70s90-40 140-60" />
				{/if}
			</g>
		{:else}
		<g class="needle">
			<path fill="#000" opacity=".18" d="M0 224H1600v8H0z" /><path fill="url(#ov-needle)" d="M-20 208H1600v16H-20z" />
			{#if !empty}
				<g fill="none" stroke-width="5" stroke-linecap="round">
					{#each { length: COLS } as _, c}
						<path stroke={palette[colorAt(row, c)]} d={`M${c * W + 5} 230v-20a3.5 6 0 0 1 7 0v20`} />
					{/each}
				</g>
			{/if}
		</g>
		{/if}
	{/if}
</svg>

<style>
	.ouvrage {
		position: absolute;
		inset: auto 0 0;
		width: 100%;
		height: 528px;
		overflow: visible;
		pointer-events: none;
	}
	.plaster {
		/* multiply on a light wall; soft-light, softer, on a dark one (app.css) */
		mix-blend-mode: var(--plaster-blend, multiply);
		opacity: var(--plaster-alpha, 1);
	}
	.beams {
		opacity: var(--beam);
	}
	.fabric {
		transition: transform 0.5s cubic-bezier(0.3, 0, 0.2, 1);
	}
	.sew {
		transition: transform 0.8s ease;
	}
	.seam {
		transition: clip-path 0.8s ease;
	}
	.needle {
		transition: transform 1.2s cubic-bezier(0.6, 0, 0.4, 1);
	}
	.done .needle {
		transform: translateX(1700px);
	}
</style>
