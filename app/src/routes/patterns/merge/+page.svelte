<script lang="ts">
	import { enhance } from '$app/forms';
	import { withFeedback } from '$lib/feedback';
	import { craftLabel } from '$lib/labels';
	import { mediaUrl } from '$lib/media';
	import { splitStage } from '$lib/patternMerge';
	import { t } from '$lib/i18n';
	let { data } = $props();
	const locale = $derived(data.locale);
	type Row = (typeof data.rows)[number];

	let picked = $state<string[]>([]); // in making order
	let title = $state('');
	let titleEdited = $state(false);
	let q = $state('');

	const byId = $derived(new Map(data.rows.map((r) => [r.id, r])));
	const chosen = $derived(picked.map((id) => byId.get(id)).filter((r): r is Row => !!r));
	const craft = $derived(chosen[0]?.craft ?? null);
	const shown = $derived(data.rows.filter((r) => r.title.toLowerCase().includes(q.trim().toLowerCase())));
	const files = $derived(chosen.reduce((n, r) => n + r.files, 0));

	function retitle() {
		if (!titleEdited) title = chosen[0] ? splitStage(chosen[0].title).title : '';
	}
	function toggle(id: string) {
		picked = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
		retitle();
	}
	function useGroup(g: { title: string; ids: string[] }) {
		picked = [...g.ids];
		title = g.title;
		titleEdited = false;
	}
	function move(i: number, by: number) {
		const next = [...picked];
		[next[i], next[i + by]] = [next[i + by], next[i]];
		picked = next;
		retitle();
	}
	const doorOf = (r: Row) => (r.day ? t(locale, 'merge.door', { day: r.day, year: r.year ?? '' }) : '');
</script>

<svelte:head><title>{t(locale, 'merge.title')}</title></svelte:head>

<div class="container narrow">
	<a href="/patterns" class="muted">{t(locale, 'patterns.import.back')}</a>
	<h1>{t(locale, 'merge.title')}</h1>
	<p class="muted">{t(locale, 'merge.intro')}</p>

	{#if data.groups.length}
		<section class="card groups">
			<h2>{t(locale, 'merge.suggestions')}</h2>
			<div class="chips">
				{#each data.groups as g}
					<button type="button" onclick={() => useGroup(g)}>{t(locale, 'merge.group', { title: g.title, n: g.ids.length })}</button>
				{/each}
			</div>
		</section>
	{/if}

	{#if chosen.length}
		<section class="card chosen">
			<h2>{t(locale, 'merge.order')}</h2>
			<ol>
				{#each chosen as r, i (r.id)}
					<li>
						<span class="name">{i + 1}. {r.title}{#if r.day}<small class="muted"> · {doorOf(r)}</small>{/if}</span>
						<button type="button" onclick={() => move(i, -1)} disabled={i === 0} aria-label={t(locale, 'merge.up')}>↑</button>
						<button type="button" onclick={() => move(i, 1)} disabled={i === chosen.length - 1} aria-label={t(locale, 'merge.down')}>↓</button>
						<button type="button" onclick={() => toggle(r.id)} aria-label={t(locale, 'merge.remove')}>✕</button>
					</li>
				{/each}
			</ol>
			<form
				method="POST"
				use:enhance={withFeedback({
					success: 'merge.done',
					inner: ({ cancel }) => {
						if (!confirm(t(locale, 'merge.confirm', { n: chosen.length, title }))) cancel();
					}
				})}
			>
				<input type="hidden" name="ids" value={picked.join(',')} />
				<label>
					{t(locale, 'merge.newTitle')}
					<input name="title" bind:value={title} oninput={() => (titleEdited = true)} required maxlength="255" />
				</label>
				<p class="muted small">{t(locale, 'merge.summary', { n: chosen.length, files })}</p>
				<button class="btn-primary" disabled={chosen.length < 2 || !title.trim()}>{t(locale, 'merge.submit')}</button>
			</form>
		</section>
	{/if}

	<h2>{t(locale, 'merge.pick')}</h2>
	<input type="search" bind:value={q} placeholder={t(locale, 'merge.search')} />
	{#if !data.rows.length}<p class="muted">{t(locale, 'patterns.list.empty')}</p>{/if}
	<ul class="rows">
		{#each shown as r (r.id)}
			{@const off = r.locked || (craft !== null && r.craft !== craft)}
			<li>
				<label class:off>
					<input type="checkbox" checked={picked.includes(r.id)} disabled={off} onchange={() => toggle(r.id)} />
					{#if r.coverPath}<img src={mediaUrl(r.coverPath, 200)} alt="" loading="lazy" />{:else}<span class="ph">📄</span>{/if}
					<span class="name">
						{r.title}
						<small class="muted">{[craftLabel(locale, r.craft), doorOf(r), r.locked ? t(locale, 'merge.locked') : ''].filter(Boolean).join(' · ')}</small>
					</span>
				</label>
			</li>
		{/each}
	</ul>
</div>

<style>
	.groups,
	.chosen {
		margin: 1rem 0;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	ol,
	.rows {
		list-style: none;
		padding: 0;
		display: grid;
		gap: 0.4rem;
	}
	ol li,
	.rows label {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.rows small {
		display: block;
	}
	.rows input {
		width: auto;
		flex: none;
	}
	.rows img,
	.ph {
		width: 3rem;
		height: 3rem;
		border-radius: 8px;
		object-fit: cover;
		display: grid;
		place-items: center;
		flex: none;
	}
	.off {
		opacity: 0.5;
	}
	form {
		display: grid;
		gap: 0.6rem;
		margin-top: 0.8rem;
	}
</style>
