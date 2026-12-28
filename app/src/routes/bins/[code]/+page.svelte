<script lang="ts">
	import { enhance } from '$app/forms';
	import { withFeedback } from '$lib/feedback';
	import { toolTypeLabel } from '$lib/labels';
	import { t } from '$lib/i18n';
	let { data } = $props();
	const locale = $derived(data.locale);

	type Item = (typeof data.items)[number];
	const name = (i: Item) =>
		i.kind === 'tool' ? [toolTypeLabel(locale, i.toolType ?? ''), i.sizeMm ? `${i.sizeMm} mm` : ''].filter(Boolean).join(' · ') : i.label;
	const KINDS = ['yarn', 'fabric', 'notion', 'tool'] as const;

	// Putting something away: search the rest of the stash.
	let query = $state('');
	const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
	const found = $derived(
		query.trim()
			? data.others.filter((i) => fold(`${name(i)} ${t(locale, `bins.kind.${i.kind}`)}`).includes(fold(query.trim()))).slice(0, 40)
			: data.others.slice(0, 12)
	);
</script>

<div class="container">
	<a href="/bins" class="muted">← {t(locale, 'bins.title')}</a>
	<header>
		<h1>📦 {data.bin.label}</h1>
		{#if data.bin.location}<p class="muted">{data.bin.location}</p>{/if}
	</header>

	<section class="card">
		<h2>{t(locale, 'bins.contents')}</h2>
		{#if data.items.length}
			{#each KINDS as k}
				{@const list = data.items.filter((i) => i.kind === k)}
				{#if list.length}
					<h3>{t(locale, `bins.kind.${k}`)}</h3>
					<ul>
						{#each list as i (i.id)}
							<li>
								{#if i.colorHex}<span class="dot" style:background={i.colorHex}></span>{/if}
								<span class="name">{name(i)}</span>
								<form method="POST" action="?/unstore" use:enhance={withFeedback()}>
									<input type="hidden" name="kind" value={i.kind} /><input type="hidden" name="id" value={i.id} />
									<button type="submit">{t(locale, 'bins.unstore')}</button>
								</form>
							</li>
						{/each}
					</ul>
				{/if}
			{/each}
		{:else}
			<p class="muted">{t(locale, 'bins.empty')}</p>
		{/if}
	</section>

	<section class="card">
		<h2>{t(locale, 'bins.storeHere')}</h2>
		<input type="search" bind:value={query} placeholder={t(locale, 'bins.search')} aria-label={t(locale, 'bins.search')} />
		<ul>
			{#each found as i (i.kind + i.id)}
				<li>
					{#if i.colorHex}<span class="dot" style:background={i.colorHex}></span>{/if}
					<span class="name">{name(i)} <span class="muted small">· {t(locale, `bins.kind.${i.kind}`)}{i.binId ? ' · ' + t(locale, 'bins.inOther') : ''}</span></span>
					<form method="POST" action="?/store" use:enhance={withFeedback({ success: 'bins.stored' })}>
						<input type="hidden" name="kind" value={i.kind} /><input type="hidden" name="id" value={i.id} />
						<button type="submit" class="btn-primary">{t(locale, 'bins.store')}</button>
					</form>
				</li>
			{:else}
				<li class="muted">{t(locale, 'bins.nothingFound')}</li>
			{/each}
		</ul>
	</section>
</div>

<style>
	header {
		margin: 0.5rem 0 1rem;
	}
	h1 {
		margin: 0;
	}
	.card {
		margin-bottom: 1rem;
	}
	h3 {
		margin: 0.8rem 0 0.3rem;
		font-size: 0.95rem;
	}
	ul {
		list-style: none;
		margin: 0.4rem 0 0;
		padding: 0;
		display: grid;
		gap: 0.35rem;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.name {
		flex: 1;
	}
	.dot {
		width: 1rem;
		height: 1rem;
		border-radius: 50%;
		border: 1px solid var(--hair);
		flex: none;
	}
	.small {
		font-size: 0.8rem;
	}
	input[type='search'] {
		width: 100%;
	}
</style>
