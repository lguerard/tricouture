<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { untrack } from 'svelte';
	import PdfViewer from '$lib/components/PdfViewer.svelte';
	import { isKeyRow } from '$lib/counters';
	import { progressFrom, sendRow } from '$lib/rows';
	import { toasts } from '$lib/toast.svelte';
	import { t } from '$lib/i18n';
	let { data } = $props();
	const locale = $derived(data.locale);

	// The place in the pattern, saved a moment after it stops moving.
	// svelte-ignore state_referenced_locally
	let rulerY = $state(data.reading?.rulerY ?? 0.4);
	// svelte-ignore state_referenced_locally
	let rulerOn = $state(data.reading?.rulerOn ?? true);
	let place = untrack(() => ({ page: data.reading?.page ?? 1, offset: data.reading?.pageOffset ?? 0 }));
	let timer: ReturnType<typeof setTimeout> | undefined;
	function save() {
		if (!data.canEdit || !data.file) return;
		clearTimeout(timer);
		timer = setTimeout(() => {
			const body = new FormData();
			body.set('fileId', data.file!.id);
			body.set('page', String(place.page));
			body.set('offset', place.offset.toFixed(4));
			body.set('rulerY', rulerY.toFixed(4));
			body.set('rulerOn', rulerOn ? '1' : '0');
			void fetch(`/projects/${data.project.id}?/saveReading`, {
				method: 'POST',
				body,
				headers: { 'x-sveltekit-action': 'true', accept: 'application/json' }
			}).catch(() => {});
		}, 800);
	}
	const onposition = (p: { page: number; offset: number }) => {
		place = p;
		save();
	};

	// Dragging the ruler (mouse, finger or pen), or nudging it with its arrows.
	let area = $state<HTMLDivElement>();
	function drag(e: PointerEvent) {
		const el = e.currentTarget as HTMLElement;
		el.setPointerCapture(e.pointerId);
		const move = (ev: PointerEvent) => {
			const box = area!.getBoundingClientRect();
			rulerY = Math.min(0.97, Math.max(0.03, (ev.clientY - box.top) / box.height));
		};
		const up = () => {
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', up);
			save();
		};
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', up);
	}
	function nudge(by: number) {
		rulerY = Math.min(0.97, Math.max(0.03, rulerY + by));
		save();
	}

	// Mini counter: the main row, counted at once (optimistic).
	// svelte-ignore state_referenced_locally
	let row = $state(data.project.currentRow);
	let pending = 0;
	$effect(() => {
		if (pending === 0) row = data.project.currentRow;
	});
	async function step(delta: number) {
		if (!data.canEdit || (delta < 0 && row === 0)) return;
		row = Math.max(0, row + delta);
		pending++;
		if (!(await sendRow(data.project.id, delta))) {
			row = Math.max(0, row - delta);
			toasts.push({ kind: 'error', key: 'toast.error' }, 6000);
		}
		pending--;
		if (pending === 0) void invalidateAll();
	}
	const pct = $derived(progressFrom(row, data.project.totalRows, data.project.progressPct));
	const keyCounters = $derived(data.counters.filter((c) => isKeyRow(c.value, c.every)));
	const back = () => goto(`/projects/${data.project.id}`);
</script>

<svelte:head><title>{data.project.title} · {t(locale, 'workshop.title')}</title></svelte:head>

{#if !data.file}
	<div class="container">
		<a href={`/projects/${data.project.id}`}>← {t(locale, 'workshop.back')}</a>
		<p class="muted">{t(locale, 'workshop.noPdf')}</p>
	</div>
{:else}
	{#key data.file.id}
		<PdfViewer
			src={`/media/${data.file.storedPath}`}
			title={`${data.project.title} · ${data.file.filename}`}
			{locale}
			fixed
			onclose={back}
			start={data.reading ? { page: data.reading.page, offset: data.reading.pageOffset } : null}
			{onposition}
		>
			<div class="area" bind:this={area}>
				{#if rulerOn}
					<div class="ruler" style:top={`${rulerY * 100}%`}>
						<div class="band" onpointerdown={drag} role="slider" tabindex="0" aria-label={t(locale, 'workshop.ruler')} aria-valuenow={Math.round(rulerY * 100)} aria-valuemin={0} aria-valuemax={100}
							onkeydown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); nudge(-0.01); } else if (e.key === 'ArrowDown') { e.preventDefault(); nudge(0.01); } }}></div>
						<span class="grip" onpointerdown={drag} aria-hidden="true">⠿</span>
					</div>
				{/if}

				<div class="mini" aria-live="polite">
					{#if data.pdfs.length > 1}
						<select aria-label={t(locale, 'workshop.file')} value={data.file.id} onchange={(e) => goto(`?file=${e.currentTarget.value}`, { replaceState: true })}>
							{#each data.pdfs as f (f.id)}<option value={f.id}>{f.filename}</option>{/each}
						</select>
					{/if}
					<button type="button" class="toggle" aria-pressed={rulerOn} onclick={() => { rulerOn = !rulerOn; save(); }} title={t(locale, 'workshop.rulerHelp')}>📏</button>
					{#if keyCounters.length}<span class="key">✦ {keyCounters.map((c) => c.label).join(', ')}</span>{/if}
					{#if data.canEdit}
						<button type="button" onclick={() => step(-1)} disabled={row === 0} aria-label={t(locale, 'dash.removeRow')}>−</button>
					{/if}
					<strong>{row}{data.project.totalRows ? ` / ${data.project.totalRows}` : ''}</strong>
					{#if data.canEdit}
						<button type="button" class="plus" onclick={() => step(1)} aria-label={t(locale, 'projects.detail.addRow')}>+1</button>
					{/if}
					<span class="sr-only">{pct}%</span>
				</div>
			</div>
		</PdfViewer>
	{/key}
{/if}

<style>
	/* Over the pages, under the viewer's own bar. */
	.area {
		position: absolute;
		inset: 3.4rem 0 0;
		pointer-events: none;
	}
	.ruler {
		position: absolute;
		left: 0;
		right: 0;
		height: 2.4rem;
		transform: translateY(-50%);
		display: flex;
		align-items: stretch;
	}
	.band {
		flex: 1;
		pointer-events: auto;
		cursor: ns-resize;
		touch-action: none;
		background: color-mix(in srgb, var(--accent) 16%, transparent);
		border-top: 2px solid color-mix(in srgb, var(--accent) 75%, transparent);
		border-bottom: 2px solid color-mix(in srgb, var(--accent) 75%, transparent);
		/* Shade below the line: what is still to knit stays quieter. */
		box-shadow: 0 100vh 0 100vh color-mix(in srgb, #000 10%, transparent);
	}
	.grip {
		pointer-events: auto;
		touch-action: none;
		cursor: ns-resize;
		display: grid;
		place-items: center;
		width: 2.4rem;
		background: var(--accent);
		color: #fff;
		border-radius: 0 0 0 10px;
		font-size: 1.1rem;
	}
	.mini {
		pointer-events: auto;
		position: absolute;
		right: 1rem;
		bottom: max(1rem, env(safe-area-inset-bottom));
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.45rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface, var(--bg)) 92%, transparent);
		box-shadow: var(--drop);
	}
	.mini strong {
		min-width: 3.5rem;
		text-align: center;
		font-family: var(--display);
		font-weight: 400;
		font-size: 1.6rem;
		font-variant-numeric: tabular-nums;
	}
	.mini button {
		min-width: 48px;
		min-height: 48px;
		border-radius: 999px;
		font-size: 1.3rem;
	}
	.mini .plus {
		background: var(--accent);
		color: #fff;
		border: none;
		min-width: 64px;
		font-weight: 700;
	}
	.mini .toggle[aria-pressed='false'] {
		opacity: 0.5;
	}
	.mini .key {
		font-weight: 700;
		padding: 0 0.4rem;
	}
	.mini select {
		max-width: 10rem;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
</style>
