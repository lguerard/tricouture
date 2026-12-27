<script lang="ts">
	import { statusLabel, craftLabel } from '$lib/labels';
	import { formatDeadline, daysFromToday } from '$lib/format';
	import { mediaUrl } from '$lib/media';
	import { t } from '$lib/i18n';
	import Ouvrage from '$lib/components/Ouvrage.svelte';
	import { invalidateAll } from '$app/navigation';
	import { onMount, untrack } from 'svelte';
	import { toasts } from '$lib/toast.svelte';
	let { data } = $props();
	const locale = $derived(data.locale);

	// The projects on the needles, switched between from the hero. A local
	// copy, so a tap on "+1 row" shows at once (optimistic) and is taken back
	// if the server refuses it; the page reloads its data once no tap is on
	// its way, which also brings the server's order back.
	type Wip = (typeof data.wips)[number];
	let wips = $state<Wip[]>(untrack(() => data.wips.map((w) => ({ ...w }))));
	let pending = $state(0);
	$effect(() => {
		const fresh = data.wips;
		if (untrack(() => pending) === 0) wips = fresh.map((w) => ({ ...w }));
	});
	let selectedId = $state<string | null>(null);
	const SELECTED = 'dash.wip';
	onMount(() => {
		try {
			selectedId = localStorage.getItem(SELECTED);
		} catch {
			/* storage blocked: the most recent one */
		}
	});
	const r = $derived(wips.find((w) => w.id === selectedId) ?? wips[0] ?? null);
	function pick(id: string) {
		selectedId = id;
		try {
			localStorage.setItem(SELECTED, id);
		} catch {
			/* storage blocked: for this visit only */
		}
	}
	function shift(by: number) {
		if (!r || wips.length < 2) return;
		const i = wips.findIndex((w) => w.id === r.id);
		pick(wips[(i + by + wips.length) % wips.length].id);
	}
	function apply(id: string, delta: number) {
		const w = wips.find((x) => x.id === id);
		if (!w) return;
		w.currentRow = Math.max(0, w.currentRow + delta);
		if (w.totalRows) w.progressPct = Math.max(0, Math.min(100, Math.round((w.currentRow / w.totalRows) * 100)));
	}
	async function step(delta: number) {
		const p = r;
		if (!p || (delta < 0 && p.currentRow === 0)) return;
		apply(p.id, delta);
		pending++;
		try {
			const body = new FormData();
			body.set('delta', String(delta));
			const res = await fetch(`/projects/${p.id}?/row`, {
				method: 'POST',
				body,
				headers: { 'x-sveltekit-action': 'true', accept: 'application/json' }
			});
			const out = await res.json().catch(() => null);
			if (!res.ok || out?.type !== 'success') throw new Error(String(res.status));
		} catch {
			apply(p.id, -delta);
			toasts.push({ kind: 'error', key: 'toast.error' }, 6000);
		} finally {
			pending--;
			if (pending === 0) void invalidateAll();
		}
	}
	const today = $derived(
		new Date().toLocaleDateString(locale === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
	);

	const sewing = $derived(r?.craft === 'couture');
	const done = $derived(!!r && !sewing && !!r.totalRows && r.currentRow >= r.totalRows);
</script>

<section class="hero" aria-label={r ? t(locale, 'dash.resume') : t(locale, 'nav.dashboard')}>
	<Ouvrage
		craft={r?.craft}
		row={r?.currentRow ?? 0}
		total={r?.totalRows}
		pct={r?.progressPct ?? 0}
		colors={r?.colors ?? []}
		motif={r?.motif}
		empty={!r}
	/>
	<div class="hero-in">
		<div class="hero-top">
			<div>
				<p class="hello">{t(locale, 'dash.hello', { name: data.user?.displayName ?? '' })} <span class="date">{today}</span></p>
				{#if r}
					<h1 class="hero-title"><a href={`/projects/${r.id}`}>{r.title}</a></h1>
					{#if wips.length > 1}
						<nav class="wips" aria-label={t(locale, 'dash.wips')}>
							<button type="button" class="arrow" onclick={() => shift(-1)} aria-label={t(locale, 'dash.prevWip')}>‹</button>
							{#each wips as w (w.id)}
								<button
									type="button"
									class="pill"
									class:on={w.id === r.id}
									aria-current={w.id === r.id}
									title={w.title}
									aria-label={w.title}
									style:--pill={w.colors[0] ?? 'var(--accent)'}
									onclick={() => pick(w.id)}
								></button>
							{/each}
							<button type="button" class="arrow" onclick={() => shift(1)} aria-label={t(locale, 'dash.nextWip')}>›</button>
						</nav>
					{/if}
				{:else}
					<h1>{t(locale, 'dash.none')}</h1>
				{/if}
			</div>
			{#if r?.coverPath}
				<img class="hero-cover" src={mediaUrl(r.coverPath, 400)} alt="" />
			{/if}
		</div>
		{#if r}
			<div class="count" aria-live="polite">
				<strong>{sewing ? `${r.progressPct}%` : r.currentRow}</strong>
				<div>
					<p class="unit">
						{sewing
							? t(locale, 'dash.sewProgress')
							: r.totalRows
								? t(locale, 'dash.rowsOf', { total: r.totalRows })
								: t(locale, 'dash.rows')}
					</p>
					{#if done}
						<p>{t(locale, 'dash.pieceDone')}</p>
					{:else if !sewing && r.totalRows}
						<p>{t(locale, 'dash.rowsLeft', { n: r.totalRows - r.currentRow, pct: r.progressPct })}</p>
					{/if}
				</div>
			</div>
		{/if}
		<div class="hero-bar">
			{#if !r}
				<a class="cta" href="/projects/board">{t(locale, 'dash.create')}</a>
				<a class="side wide" href="/patterns">{t(locale, 'dash.allPatterns')}</a>
			{:else if sewing}
				<a class="cta" href={`/projects/${r.id}`}>{t(locale, 'dash.open')}</a>
			{:else}
				<!-- Without scripts the forms post as before; with them, step() counts at once. -->
				<form method="POST" action={`/projects/${r.id}?/row`} onsubmit={(e) => { e.preventDefault(); void step(-1); }}>
					<input type="hidden" name="delta" value="-1" /><input type="hidden" name="from" value="dashboard" />
					<button type="submit" class="side" disabled={r.currentRow === 0} aria-label={t(locale, 'dash.removeRow')} title={t(locale, 'dash.removeRow')}>−</button>
				</form>
				{#if done}
					<a class="cta" href={`/projects/${r.id}`}>{t(locale, 'dash.open')}</a>
				{:else}
					<form class="grow" method="POST" action={`/projects/${r.id}?/row`} onsubmit={(e) => { e.preventDefault(); void step(1); }}>
						<input type="hidden" name="delta" value="1" /><input type="hidden" name="from" value="dashboard" />
						<button type="submit" class="cta" aria-label={t(locale, 'projects.detail.addRow')}>+ {t(locale, 'dash.oneRow')}</button>
					</form>
					<a class="side wide" href={`/projects/${r.id}`}>{t(locale, 'dash.open')}</a>
				{/if}
			{/if}
		</div>
	</div>
</section>

<div class="container">
	<div class="bento">
		<section class="tile deadlines" aria-label={t(locale, 'dash.deadlines')}>
			<h2>{t(locale, 'dash.deadlines')}</h2>
			{#if data.deadlines.length}
				<ul>
					{#each data.deadlines as d}
						<li class:late={daysFromToday(d.deadline!) < 0}>
							<a href={`/projects/${d.id}`}>{d.title}</a>
							<span class="when">{formatDeadline(locale, d.deadline)}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted">{t(locale, 'dash.noDeadlines')}</p>
			{/if}
		</section>

		<a class="tile stat" href="/patterns">
			<span class="num">{data.patternCount}</span>
			<span>{t(locale, 'dash.patterns')}</span>
		</a>
		<a class="tile stat" href="/projects/board">
			<span class="num">{data.wip}</span>
			<span>{t(locale, 'dash.wip')}</span>
		</a>
		<a class="tile stat" href="/stash">
			<span class="num">{data.yarnCount}</span>
			<span>{t(locale, 'dash.yarns')}</span>
		</a>
	</div>

	<div class="section-head">
		<h2>{t(locale, 'dash.recent')}</h2>
		<a href="/projects/board">{t(locale, 'nav.projects')} →</a>
	</div>
	{#if data.recentProjects.length === 0 && !r}
		<p class="muted">{t(locale, 'dash.none')} <a href="/projects/board">{t(locale, 'dash.create')}</a></p>
	{:else}
		<div class="covers">
			{#each data.recentProjects as p}
				<a class="cover-card" href={`/projects/${p.id}`}>
					{#if p.coverPath}
						<img src={mediaUrl(p.coverPath, 400)} alt="" loading="lazy" />
					{:else}
						<div class="cover-ph">🧶</div>
					{/if}
					<strong>{p.title}</strong>
					<span class="muted small">
						{statusLabel(locale, p.status)} · {p.progressPct}%{p.deadline
							? ` · ${t(locale, 'dash.deadline')} ${formatDeadline(locale, p.deadline)}`
							: ''}
					</span>
				</a>
			{/each}
		</div>
	{/if}

	{#if data.recentPatterns.length}
		<div class="section-head">
			<h2>{t(locale, 'dash.recentPatterns')}</h2>
			<a href="/patterns">{t(locale, 'dash.allPatterns')} →</a>
		</div>
		<div class="covers">
			{#each data.recentPatterns as p}
				<a class="cover-card" href={`/patterns/${p.id}`}>
					{#if p.coverPath}
						<img src={mediaUrl(p.coverPath, 400)} alt="" loading="lazy" />
					{:else}
						<div class="cover-ph">📄</div>
					{/if}
					<strong>{p.title}</strong>
					<span class="muted small">{craftLabel(locale, p.craft)}</span>
				</a>
			{/each}
		</div>
	{/if}
</div>

<style>
	/* The piece on the needles, edge to edge. */
	.hero {
		position: relative;
		height: 600px;
		overflow: hidden;
		background: var(--s1);
		-webkit-mask-image: linear-gradient(#000 92%, transparent);
		mask-image: linear-gradient(#000 92%, transparent);
	}
	.hero-in {
		position: relative;
		height: 100%;
		max-width: 1100px;
		margin: 0 auto;
		padding: 16px 16px 56px;
		display: flex;
		flex-direction: column;
	}
	.hero p {
		margin: 0;
	}
	.hero-top {
		display: flex;
		justify-content: space-between;
		gap: 16px;
	}
	.hello {
		font-weight: 600;
	}
	.date {
		color: var(--muted);
		font-weight: 400;
		margin-left: 8px;
	}
	.hero h1 {
		margin: 8px 0 0;
	}
	.hero .hero-title {
		font: 600 20px/24px 'Instrument Sans', system-ui, sans-serif;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.hero-title a {
		color: var(--text);
	}
	.hero-cover {
		flex: none;
		width: 64px;
		height: 64px;
		border-radius: 50%;
		object-fit: cover;
		box-shadow: 0 0 0 4px var(--glass-ring, rgb(255 255 255 / 0.5));
	}
	.count {
		display: flex;
		gap: 16px;
		align-items: flex-end;
		margin-top: 8px;
	}
	.count strong {
		flex: none;
		font: 400 95px/88px var(--display);
		letter-spacing: -0.02em;
	}
	.count .unit {
		font-size: 20px;
		font-weight: 600;
	}
	.count > div {
		padding-bottom: 8px;
	}
	.hero-bar {
		display: flex;
		gap: 8px;
		width: 100%;
		max-width: 420px;
		margin: auto auto 0;
		padding: 8px;
		border-radius: 40px;
		background: color-mix(in srgb, var(--bar) 98%, transparent);
		box-shadow: inset 0 1px 0 var(--edge), 0 16px 40px -8px rgb(0 0 0 / 0.45);
		backdrop-filter: blur(24px) saturate(1.4);
		-webkit-backdrop-filter: blur(24px) saturate(1.4);
	}
	.hero-bar .grow {
		flex: 1;
	}
	.cta,
	.side {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 56px;
		border: 0;
		border-radius: 28px;
		white-space: nowrap;
	}
	.cta {
		flex: 1;
		width: 100%;
		background: var(--accent);
		color: var(--on-accent);
		font-size: 20px;
		font-weight: 700;
	}
	.cta:hover {
		background: var(--accent-hover);
		text-decoration: none;
	}
	.side {
		width: 56px;
		padding: 0;
		background: var(--fill);
		color: var(--text);
		font-size: 25px;
	}
	.side.wide {
		width: auto;
		padding: 0 24px;
		font-size: 16px;
		font-weight: 600;
	}
	.side:disabled {
		opacity: 0.4;
	}
	.bento {
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
		gap: 1rem;
		margin-bottom: 2rem;
	}
	.tile {
		border-radius: 24px;
		padding: 24px;
		color: var(--text);
		background: var(--glass);
		box-shadow: inset 0 1px 0 var(--edge), inset 0 0 0 1px var(--hair), var(--drop);
	}
	.tile h2 {
		margin: 0 0 8px;
	}
	.deadlines {
		grid-column: span 6;
		grid-row: span 3;
	}
	.deadlines ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	.deadlines li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.8rem;
		min-height: 56px;
	}
	.deadlines li + li {
		border-top: 1px solid var(--hair);
	}
	.deadlines li a {
		color: var(--text);
		font-weight: 700;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.when {
		flex: none;
		font-weight: 600;
		color: var(--muted);
	}
	.deadlines li.late .when {
		color: var(--danger);
	}
	.stat {
		grid-column: span 6;
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 16px 24px;
		font-weight: 600;
	}
	.stat:hover {
		text-decoration: none;
		filter: brightness(0.97);
	}
	.num {
		font: 400 39px/40px var(--display);
		min-width: 56px;
	}
	.section-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		margin-top: 1.5rem;
	}
	.section-head h2 {
		font-size: 25px;
		line-height: 32px;
	}
	.covers {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
	}
	.cover-card {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		color: var(--text);
	}
	.cover-card:hover {
		text-decoration: none;
	}
	.cover-card:hover strong {
		color: var(--accent);
	}
	.cover-card img,
	.cover-card .cover-ph {
		width: 100%;
		aspect-ratio: 1 / 1.1;
		object-fit: cover;
		border-radius: 24px;
	}
	.cover-card strong {
		font-size: 0.95rem;
		font-weight: 700;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cover-ph {
		display: grid;
		place-items: center;
		font-size: 2.4rem;
		background: var(--accent-soft);
	}
	.small {
		font-size: 13px;
	}
	@media (max-width: 860px) {
		.deadlines,
		.stat {
			grid-column: 1 / -1;
			grid-row: auto;
		}
		.stat {
			grid-column: span 4;
			flex-direction: column;
			align-items: flex-start;
			gap: 4px;
			padding: 16px;
			font-size: 13px;
			line-height: 16px;
		}
		.tile.deadlines {
			padding: 24px 16px;
		}
	}
	@media (min-width: 861px) {
		/* The drawing grows with the width: keep the needle under the text. */
		.hero {
			height: max(600px, calc((100vw - 240px) * 0.245 + 224px));
		}
		.hero-in {
			padding: 24px 24px 64px;
		}
	}
	.wips {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		margin-top: 0.4rem;
	}
	.wips .arrow {
		min-height: 0;
		width: 1.9rem;
		height: 1.9rem;
		padding: 0;
		border-radius: 50%;
		border: 1px solid var(--hair);
		background: var(--glass);
		color: var(--text);
		font-size: 1.1rem;
		line-height: 1;
	}
	.wips .pill {
		min-height: 0;
		width: 0.85rem;
		height: 0.85rem;
		padding: 0;
		border-radius: 999px;
		border: 2px solid color-mix(in srgb, var(--pill) 60%, var(--text));
		background: color-mix(in srgb, var(--pill) 35%, transparent);
		transition: width 0.25s ease, background 0.25s ease;
	}
	.wips .pill.on {
		width: 1.9rem;
		background: var(--pill);
	}
</style>
