<script lang="ts">
	import { mediaUrl } from '$lib/media';
	import { craftLabel, CRAFTS, difficultyLabel } from '$lib/labels';
	import { t } from '$lib/i18n';
	import { goto, invalidateAll } from '$app/navigation';
	import { toasts } from '$lib/toast.svelte';
	import { page } from '$app/stores';
	import { tagStyle } from '$lib/tagColor';
	let { data } = $props();
	const locale = $derived(data.locale);

	// Keeps the current search/filters, only swaps the page number.
	function pageHref(n: number): string {
		const params = new URLSearchParams($page.url.searchParams);
		params.set('page', String(n));
		return `?${params}`;
	}

	// Covers for patterns made before covers were found automatically, one
	// request per pattern; each found cover shows up in the list right away.
	let coverProgress = $state<{ i: number; n: number } | null>(null);
	async function findMissingCovers() {
		const ids = [...data.missingCovers];
		let found = 0;
		coverProgress = { i: 0, n: ids.length };
		for (const id of ids) {
			try {
				const res = await fetch(`/api/patterns/${id}/auto-cover`, { method: 'POST' });
				if (res.ok && (await res.json()).coverPath) {
					found++;
					await invalidateAll();
				}
			} catch {
				/* network hiccup: that pattern stays without cover */
			}
			coverProgress = { i: coverProgress.i + 1, n: ids.length };
		}
		coverProgress = null;
		const msg = t(locale, 'patterns.list.coversFound', { found, n: ids.length });
		toasts.push(
			{ kind: found ? 'success' : 'info', message: found < ids.length ? `${msg} ${t(locale, 'patterns.list.coversRest')}` : msg },
			8000
		);
	}
</script>

<div class="container">
	<header class="head">
		<h1>
			{t(locale, 'patterns.list.title')}{#if data.craftFilter}&nbsp;— {craftLabel(locale, data.craftFilter)}{/if}
		</h1>
		<a class="btn btn-primary" href={data.craftFilter ? `/patterns/new?craft=${data.craftFilter}` : '/patterns/new'}>
			{t(locale, 'patterns.list.new')}
		</a>
		<a class="btn" href="/patterns/import">{t(locale, 'patterns.list.import')}</a>
		<a class="btn" href="/patterns/merge">{t(locale, 'merge.menu')}</a>
		<a class="btn" href="/patterns/tags">{t(locale, 'patterns.list.tagColors')}</a>
		{#if coverProgress}
			<button type="button" disabled aria-live="polite">{t(locale, 'patterns.list.findingCovers', coverProgress)}</button>
		{:else if data.missingCovers.length}
			<button type="button" onclick={findMissingCovers} title={t(locale, 'patterns.list.findCoversHint')}>
				{t(locale, 'patterns.list.findCovers', { n: data.missingCovers.length })}
			</button>
		{/if}
	</header>

	<form class="filters" method="GET">
		<input name="q" placeholder={t(locale, 'patterns.list.searchPlaceholder')} value={data.q} />
		<select name="craft" onchange={(e) => e.currentTarget.form?.requestSubmit()}>
			<option value="">{t(locale, 'patterns.list.allTypes')}</option>
			{#each CRAFTS as c}
				<option value={c} selected={data.craftFilter === c}>{craftLabel(locale, c)}</option>
			{/each}
		</select>
		<select name="scope" onchange={(e) => e.currentTarget.form?.requestSubmit()}>
			<option value="" selected={data.scope === ''}>{t(locale, 'patterns.list.allScope')}</option>
			<option value="mine" selected={data.scope === 'mine'}>{t(locale, 'patterns.list.mine')}</option>
			<option value="shared" selected={data.scope === 'shared'}>{t(locale, 'patterns.list.sharedWithMe')}</option>
		</select>
		<select name="tag" onchange={(e) => e.currentTarget.form?.requestSubmit()}>
			<option value="">{t(locale, 'patterns.list.allTags')}</option>
			{#each data.allTags as tag}
				<option value={tag} selected={data.tagFilter === tag}>{tag}</option>
			{/each}
		</select>
		<label class="feasible">
			<input type="checkbox" name="feasible" value="1" checked={data.feasible} onchange={(e) => e.currentTarget.form?.requestSubmit()} />
			🧶 {t(locale, 'patterns.feasible')}
		</label>
		<button type="submit">{t(locale, 'patterns.list.search')}</button>
	</form>

	{#if data.tagFilter}
		<p class="tag-filter">
			{t(locale, 'patterns.list.filteredByTag', { tag: data.tagFilter })}
			<a href={`/patterns?q=${encodeURIComponent(data.q)}&craft=${data.craftFilter}&scope=${data.scope}`}>{t(locale, 'patterns.list.clearTagFilter')}</a>
		</p>
	{/if}

	{#if data.rows.length === 0}
		<p class="muted">{t(locale, 'patterns.list.empty')} <a href="/patterns/new">{t(locale, 'patterns.list.addFirst')}</a>.</p>
	{:else}
		<p class="muted small count">{t(locale, 'patterns.list.count', { n: data.total })}</p>
		<div class="grid">
			{#each data.rows as p}
				<a class="card item" href={`/patterns/${p.id}`}>
					{#if p.coverPath}
						<img class="thumb" src={mediaUrl(p.coverPath, 400)} alt={p.title} loading="lazy" />
					{:else}
						<div class="thumb placeholder">📄</div>
					{/if}
					<div class="row">
						<strong>{p.title}</strong>
						<span class="tag">{craftLabel(locale, p.craft)}</span>
					</div>
					{#if !p.mine}
						<span class="shared">{t(locale, 'patterns.list.sharedBy', { name: p.ownerName })}</span>
					{:else if p.isShared}
						<span class="shared mine">{t(locale, 'patterns.list.shared')}</span>
					{/if}
					{#if p.hasFile || p.hasLink}
						<span class="formats">
							{#if p.hasFile}<span class="tag fmt">{t(locale, 'patterns.list.hasPdf')}</span>{/if}
							{#if p.hasLink}<span class="tag fmt">{t(locale, 'patterns.list.hasLink')}</span>{/if}
						</span>
					{/if}
					{#if p.garmentType || p.designer}
						<span class="muted small">{[p.garmentType, p.designer].filter(Boolean).join(' · ')}</span>
					{/if}
					{#if p.difficulty}
						<span class="muted small">{difficultyLabel(locale, p.difficulty) ?? ''}</span>
					{/if}
					<div>
						{#each p.tags ?? [] as tag}
							<span
								class="tag"
								style={tagStyle(tag, data.tagColors)}
								role="link"
								tabindex="0"
								onclick={(e) => {
									e.preventDefault();
									e.stopPropagation();
									goto(`/patterns?tag=${encodeURIComponent(tag)}`);
								}}
								onkeydown={(e) => {
									if (e.key === 'Enter' || e.key === ' ') {
										e.preventDefault();
										e.stopPropagation();
										goto(`/patterns?tag=${encodeURIComponent(tag)}`);
									}
								}}
							>{tag}</span>
						{/each}
					</div>
				</a>
			{/each}
		</div>
		{#if data.pageCount > 1}
			<nav class="pager" aria-label={t(locale, 'pager.label')}>
				{#if data.pageNum > 1}<a class="btn" href={pageHref(data.pageNum - 1)}>← {t(locale, 'pager.prev')}</a>{/if}
				<span class="muted">{t(locale, 'pager.status', { page: data.pageNum, pages: data.pageCount })}</span>
				{#if data.pageNum < data.pageCount}<a class="btn" href={pageHref(data.pageNum + 1)}>{t(locale, 'pager.next')} →</a>{/if}
			</nav>
		{/if}
	{/if}
</div>

<style>
	.count {
		margin: -0.8rem 0 1rem;
	}
	.pager {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 1rem;
		margin: 1.5rem 0;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
	}
	.head h1 {
		margin-right: auto;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 1rem 0 1.5rem;
	}
	.filters input {
		flex: 1 1 14rem;
		min-width: 0;
	}
	.filters select {
		flex: 1 1 8rem;
		width: auto;
		min-width: 0;
	}
	.filters button {
		flex: none;
	}
	.item {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		color: var(--text);
	}
	.item:hover {
		text-decoration: none;
		border-color: var(--accent);
	}
	.thumb {
		width: 100%;
		height: 170px;
		object-fit: cover;
		border-radius: var(--radius);
	}
	.thumb.placeholder {
		display: grid;
		place-items: center;
		font-size: 2.2rem;
		background: var(--accent-soft);
	}
	.row {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		align-items: flex-start;
	}
	.small {
		font-size: 0.82rem;
	}
	.shared {
		font-size: 13px;
		color: var(--accent);
	}
	.shared.mine {
		color: var(--muted);
	}

	.formats {
		display: flex;
		gap: 0.3rem;
	}
	.tag.fmt {
		background: var(--info-soft);
		font-size: 13px;
	}
	.tag[role='link'] {
		cursor: pointer;
	}
	.tag[role='link']:hover {
		text-decoration: underline;
	}
	.tag-filter {
		margin: -0.8rem 0 1rem;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.tag-filter a {
		margin-left: 0.5rem;
	}
	.feasible {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-height: 44px;
		white-space: nowrap;
	}
</style>
