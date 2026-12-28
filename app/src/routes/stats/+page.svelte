<script lang="ts">
	import { t } from '$lib/i18n';
	import { craftLabel } from '$lib/labels';
	import type { Craft } from '$lib/server/db/schema';
	import { activityGrid } from '$lib/yearStats';
	import gloock from '$lib/fonts/gloock-400.woff2?url';
	import platre from '$lib/img/platre.webp';

	let { data } = $props();
	const s = $derived(data.stats);
	const locale = $derived(data.locale);
	const a = $derived(data.activity);
	const weeks = $derived(activityGrid(s.year, a.days));
	const months = $derived(
		Array.from({ length: 12 }, (_, m) => ({
			label: new Date(Date.UTC(s.year, m, 1)).toLocaleDateString(locale === 'en' ? 'en-GB' : 'fr-FR', { month: 'short' }),
			week: weeks.findIndex((w) => w.some((d) => d && d.date.slice(5, 7) === String(m + 1).padStart(2, '0')))
		}))
	);
	const fmtDay = (d: { date: string; minutes: number; rows: number; finished: number }) =>
		t(locale, 'year.dayTip', { date: d.date, minutes: d.minutes, rows: d.rows }) + (d.finished ? ' · ' + t(locale, 'year.finishedTip') : '');
	// The card's own colours (it is exported without the page's styles).
	const CARD_FILL = ['#e7d8ee', '#cdaedb', '#b083c4', '#9563aa', '#7c4d8b'];
	const craftMax = $derived(Math.max(1, ...a.crafts.map((c) => c.n)));
	const fiberMax = $derived(Math.max(1, ...a.fibers.map((f) => f.meters)));

	// The summary card, downloaded as a picture: the SVG with its font and
	// plaster put inside it, drawn on a canvas.
	let card = $state<SVGSVGElement>();
	const asData = async (url: string) => {
		const blob = await (await fetch(url)).blob();
		return await new Promise<string>((done) => {
			const r = new FileReader();
			r.onload = () => done(String(r.result));
			r.readAsDataURL(blob);
		});
	};
	let exporting = $state(false);
	async function download() {
		if (!card) return;
		exporting = true;
		try {
			const [font, plaster] = await Promise.all([asData(gloock), asData(platre)]);
			const copy = card.cloneNode(true) as SVGSVGElement;
			copy.querySelector('image')?.setAttribute('href', plaster);
			const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
			style.textContent = `@font-face{font-family:GloockCard;src:url(${font}) format('woff2')}`;
			copy.prepend(style);
			const img = new Image();
			img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
			await img.decode();
			const canvas = document.createElement('canvas');
			canvas.width = 1080;
			canvas.height = 1350;
			canvas.getContext('2d')!.drawImage(img, 0, 0, 1080, 1350);
			const link = document.createElement('a');
			link.download = `tricouture-${s.year}.png`;
			link.href = canvas.toDataURL('image/png');
			link.click();
		} finally {
			exporting = false;
		}
	}
</script>

<div class="container">
	<h1>{t(locale, 'stats.title', { year: s.year })}</h1>

	<div class="hero grid">
		<div class="card stat"><span class="num">{s.finishedThisYear}</span><span>{t(locale, 'stats.finishedThisYear')}</span></div>
		<div class="card stat"><span class="num">{s.metersThisYear}</span><span>{t(locale, 'stats.metersThisYear')}</span></div>
		<div class="card stat"><span class="num">{s.hoursThisYear}</span><span>{t(locale, 'stats.hoursThisYear')}</span></div>
		<div class="card stat green"><span class="num">{s.savingsThisYearEur} €</span><span>{t(locale, 'stats.savingsThisYear')}</span></div>
	</div>

	<section class="card year">
		<h2>{t(locale, 'year.activity')}</h2>
		<p class="muted small">{t(locale, 'year.activityLine', { days: a.activeDays, streak: a.streak })}</p>
		<div class="heat-wrap">
			<svg class="heat" viewBox={`0 0 ${weeks.length * 14 + 30} 118`} role="img" aria-label={t(locale, 'year.activity')}>
				{#each months as m}{#if m.week >= 0}<text x={30 + m.week * 14} y="9" class="m">{m.label}</text>{/if}{/each}
				{#each ['L', '', 'M', '', 'V', '', 'D'] as d, i}<text x="0" y={26 + i * 14} class="m">{d}</text>{/each}
				{#each weeks as w, x}
					{#each w as d, y}
						{#if d}
							<rect x={30 + x * 14} y={16 + y * 14} width="11" height="11" rx="2.5" class={`l${d.level}`}>
								{#if d.day}<title>{fmtDay(d.day)}</title>{/if}
							</rect>
						{/if}
					{/each}
				{/each}
			</svg>
		</div>
		<p class="legend muted small">
			{t(locale, 'year.less')}
			{#each [0, 1, 2, 3, 4] as l}<span class={`sw l${l}`}></span>{/each}
			{t(locale, 'year.more')}
		</p>

		<div class="split">
			<div>
				<h3>{t(locale, 'year.byCraft')}</h3>
				{#each a.crafts as c}
					<div class="bar"><span>{c.craft === 'autre' ? t(locale, 'year.other') : craftLabel(locale, c.craft as Craft)}</span><i style:width={`${(c.n / craftMax) * 100}%`}></i><b>{c.n}</b></div>
				{:else}<p class="muted small">{t(locale, 'year.none')}</p>{/each}
			</div>
			<div>
				<h3>{t(locale, 'year.byFiber')}</h3>
				{#each a.fibers.slice(0, 6) as f}
					<div class="bar"><span>{f.family === 'autre' ? t(locale, 'year.other') : f.family}</span><i style:width={`${(f.meters / fiberMax) * 100}%`}></i><b>{f.meters} m</b></div>
				{:else}<p class="muted small">{t(locale, 'year.none')}</p>{/each}
			</div>
		</div>
	</section>

	<section class="card year">
		<h2>{t(locale, 'year.card')}</h2>
		<svg bind:this={card} class="share" viewBox="0 0 1080 1350" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={t(locale, 'year.cardTitle', { year: s.year })}>
			<defs>
				<linearGradient id="yc-wall" x2="1" y2="1"><stop stop-color="#efe4f4" /><stop offset="1" stop-color="#d6bfe2" /></linearGradient>
				<pattern id="yc-plaster" width="1040" height="1000" patternUnits="userSpaceOnUse"><image href={platre} width="1040" height="1000" /></pattern>
			</defs>
			<rect width="1080" height="1350" fill="url(#yc-wall)" />
			<rect width="1080" height="1350" fill="url(#yc-plaster)" style="mix-blend-mode:multiply" />
			<text x="90" y="200" font-family="GloockCard, Gloock, Georgia, serif" font-size="74" fill="#2c2228">{t(locale, 'year.cardTitle', { year: s.year })}</text>
			<text x="90" y="262" font-family="'Instrument Sans', system-ui, sans-serif" font-size="34" fill="#5b4a57">{data.user?.displayName ?? ''}</text>
			{#each [[s.finishedThisYear, t(locale, 'stats.finishedThisYear')], [s.metersThisYear, t(locale, 'stats.metersThisYear')], [s.hoursThisYear, t(locale, 'stats.hoursThisYear')], [a.streak, t(locale, 'year.streak')]] as [n, label], i}
				<text x={90 + (i % 2) * 460} y={520 + Math.floor(i / 2) * 330} font-family="GloockCard, Gloock, Georgia, serif" font-size="170" fill="#7c4d8b">{n}</text>
				<text x={96 + (i % 2) * 460} y={590 + Math.floor(i / 2) * 330} font-family="'Instrument Sans', system-ui, sans-serif" font-size="34" fill="#2c2228">{label}</text>
			{/each}
			{#each weeks as w, x}
				{#each w as d, y}{#if d}<rect x={90 + x * 17.3} y={1110 + y * 17.3} width="14" height="14" rx="3" fill={CARD_FILL[d.level]} />{/if}{/each}
			{/each}
			<text x="90" y="1290" font-family="'Instrument Sans', system-ui, sans-serif" font-size="28" fill="#5b4a57">🪡 Tricouture</text>
		</svg>
		<button type="button" class="btn-primary" onclick={download} disabled={exporting}>⬇ {t(locale, 'year.download')}</button>
	</section>

	<h2>{t(locale, 'stats.lifetimeCounters')}</h2>
	<div class="grid">
		<div class="card mini"><strong>{s.finishedLifetime}</strong> {t(locale, 'stats.finishedLifetime')}</div>
		<div class="card mini"><strong>{s.patternCount}</strong> {t(locale, 'dash.patterns')}</div>
		<div class="card mini"><strong>{s.yarnCount}</strong> {t(locale, 'dash.yarns')}</div>
		<div class="card mini"><strong>{s.activeWip}</strong> {t(locale, 'dash.wip')}</div>
	</div>

	<h2>{t(locale, 'nav.achievements')}</h2>
	<a class="card ach-summary" href="/achievements">
		<div class="ach-score">
			<span class="num">{data.ach.earnedPoints}</span>
			<span class="muted">/ {data.ach.totalPoints} pts</span>
		</div>
		<div class="ach-bar">
			<div class="ach-fill" style={`width:${Math.round((data.ach.unlockedCount / data.ach.totalCount) * 100)}%`}></div>
		</div>
		<span class="muted small"
			>{t(locale, 'stats.achUnlockedLine', { unlocked: data.ach.unlockedCount, total: data.ach.totalCount })}</span
		>
	</a>
</div>

<style>
	.hero {
		grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
		margin-bottom: 1.5rem;
	}
	.stat {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.2rem;
		text-align: center;
	}
	.num {
		font-size: 2.2rem;
		font-weight: 700;
		color: var(--accent);
	}
	.green .num {
		color: var(--ok);
	}
	.mini {
		text-align: center;
	}
	.mini strong {
		font-size: 1.4rem;
		color: var(--accent);
	}
	.ach-summary {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		color: var(--text);
		max-width: 420px;
	}
	.ach-summary:hover {
		text-decoration: none;
		border-color: var(--accent);
	}
	.ach-score {
		display: flex;
		align-items: baseline;
		gap: 0.4rem;
	}
	.ach-score .num {
		font-size: 1.8rem;
		font-weight: 700;
		color: var(--accent);
	}
	.ach-bar {
		height: 14px;
		background: var(--accent-soft);
		border-radius: 999px;
		overflow: hidden;
	}
	.ach-fill {
		height: 100%;
		background: linear-gradient(90deg, var(--accent), #b07cc6);
	}
	.small {
		font-size: 13px;
	}
	.year {
		margin-bottom: 1.5rem;
	}
	.heat-wrap {
		overflow-x: auto;
	}
	.heat {
		min-width: 720px;
		width: 100%;
	}
	.heat .m {
		font-size: 8px;
		fill: var(--muted);
	}
	.l0 { fill: color-mix(in srgb, var(--accent) 8%, transparent); background: color-mix(in srgb, var(--accent) 8%, transparent); }
	.l1 { fill: color-mix(in srgb, var(--accent) 30%, transparent); background: color-mix(in srgb, var(--accent) 30%, transparent); }
	.l2 { fill: color-mix(in srgb, var(--accent) 52%, transparent); background: color-mix(in srgb, var(--accent) 52%, transparent); }
	.l3 { fill: color-mix(in srgb, var(--accent) 75%, transparent); background: color-mix(in srgb, var(--accent) 75%, transparent); }
	.l4 { fill: var(--accent); background: var(--accent); }
	.legend {
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}
	.sw {
		width: 11px;
		height: 11px;
		border-radius: 2.5px;
		display: inline-block;
	}
	.split {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 1.2rem;
		margin-top: 1rem;
	}
	.split h3 {
		margin: 0 0 0.5rem;
		font-size: 1rem;
	}
	.bar {
		display: grid;
		grid-template-columns: 7rem 1fr auto;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 0.35rem;
		font-size: 0.9rem;
	}
	.bar i {
		display: block;
		height: 0.7rem;
		border-radius: 999px;
		background: var(--accent);
		min-width: 4px;
	}
	.share {
		width: min(100%, 360px);
		display: block;
		margin: 0.5rem 0 0.8rem;
		border-radius: 16px;
		box-shadow: var(--drop);
	}
</style>
