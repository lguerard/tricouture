<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import Ouvrage from '$lib/components/Ouvrage.svelte';
	import { toasts } from '$lib/toast.svelte';
	import { listenCommand, PLUS_ONE, progressFrom, sendRow } from '$lib/rows';
	import { t } from '$lib/i18n';
	let { data } = $props();
	const locale = $derived(data.locale);

	// Full-screen counter, like the app's focus mode: the piece edge to edge,
	// the row in very large type, one big "+1 row". The screen stays on (Screen
	// Wake Lock); Space or ↑ count one more, ↓ one less, Esc leaves.
	let row = $state(0);
	let pct = $state(0);
	let pending = 0;
	$effect(() => {
		if (pending === 0) {
			row = data.project.currentRow;
			pct = data.project.progressPct;
		}
	});
	const total = $derived(data.project.totalRows);
	const sewing = $derived(data.project.craft === 'couture');
	const canCount = $derived(data.canEdit && !sewing);

	async function step(delta: number) {
		if (!canCount || (delta < 0 && row === 0)) return;
		row = Math.max(0, row + delta);
		pct = progressFrom(row, total, pct);
		pending++;
		const ok = await sendRow(data.project.id, delta);
		if (!ok) {
			row = Math.max(0, row - delta);
			pct = progressFrom(row, total, pct);
			toasts.push({ kind: 'error', key: 'toast.error' }, 6000);
		}
		pending--;
		if (pending === 0) void invalidateAll();
	}

	// Screen Wake Lock: released by the browser when the tab is hidden, so it
	// is asked again on return.
	let awake = $state<'on' | 'off' | 'unsupported'>('off');
	let lock: WakeLockSentinel | null = null;
	async function keepAwake() {
		if (!('wakeLock' in navigator)) {
			awake = 'unsupported';
			return;
		}
		try {
			lock = await navigator.wakeLock.request('screen');
			awake = 'on';
			lock.addEventListener('release', () => (awake = 'off'));
		} catch {
			awake = 'off';
		}
	}
	const back = () => goto(`/projects/${data.project.id}`);
	let full = $state(false);
	function toggleFull() {
		if (document.fullscreenElement) void document.exitFullscreen();
		else void document.documentElement.requestFullscreen?.().catch(() => {});
	}
	onMount(() => {
		void keepAwake();
		const onVisible = () => document.visibilityState === 'visible' && void keepAwake();
		const onFull = () => (full = !!document.fullscreenElement);
		document.addEventListener('visibilitychange', onVisible);
		document.addEventListener('fullscreenchange', onFull);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			document.removeEventListener('fullscreenchange', onFull);
			void lock?.release().catch(() => {});
			if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
		};
	});

	function onKey(e: KeyboardEvent) {
		if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
		if (e.key === ' ' || e.key === 'ArrowUp') {
			e.preventDefault();
			void step(1);
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			void step(-1);
		} else if (e.key === 'Escape' && !document.fullscreenElement) back();
	}

	let listening = $state(false);
	let heard = $state('');
	async function voice() {
		listening = true;
		heard = '';
		const r = await listenCommand();
		listening = false;
		if (r.error) heard = r.error.includes('.') ? t(locale, r.error) : r.error;
		else if (!r.text) heard = t(locale, 'projects.detail.heardNothing');
		else {
			heard = t(locale, 'projects.detail.heardQuote', { text: r.text });
			if (PLUS_ONE.test(r.text)) void step(1);
		}
	}
</script>

<svelte:window onkeydown={onKey} />
<svelte:head><title>{data.project.title} · {t(locale, 'focus.title')}</title></svelte:head>

<div class="focus">
	<Ouvrage craft={data.project.craft} {row} {total} {pct} colors={data.colors} motif={data.motif} />
	<div class="in">
		<header>
			<button type="button" class="round" onclick={back} aria-label={t(locale, 'focus.exit')} title={t(locale, 'focus.exit')}>←</button>
			<div class="name">
				<strong>{data.project.title}</strong>
				<span>
					{awake === 'on' ? t(locale, 'focus.screenOn') : awake === 'unsupported' ? t(locale, 'focus.noWakeLock') : ''}
				</span>
			</div>
			<button type="button" class="round" onclick={toggleFull} aria-pressed={full} title={t(locale, 'focus.fullscreen')} aria-label={t(locale, 'focus.fullscreen')}>⛶</button>
		</header>

		<div class="count" aria-live="polite">
			<strong>{sewing ? `${pct}%` : row}</strong>
			<span>
				{sewing ? t(locale, 'dash.sewProgress') : total ? t(locale, 'dash.rowsOf', { total }) : t(locale, 'dash.rows')}
			</span>
		</div>
		{#if canCount}<p class="keys">{t(locale, 'focus.keys')}</p>{/if}

		{#if canCount}
			<div class="bottom">
				{#if heard}<p class="heard">{heard}</p>{/if}
				<div class="bar">
					<div class="side">
						<button type="button" onclick={() => step(-1)} disabled={row === 0} aria-label={t(locale, 'dash.removeRow')} title={t(locale, 'dash.removeRow')}>−</button>
						<button type="button" onclick={voice} disabled={listening} aria-label={t(locale, 'projects.detail.micStart')} title={t(locale, 'projects.detail.micStart')}>
							{listening ? '…' : '🎙️'}
						</button>
					</div>
					<button type="button" class="plus" onclick={() => step(1)}>+ {t(locale, 'dash.oneRow')}</button>
				</div>
			</div>
		{/if}
	</div>
</div>

<style>
	/* Above the app's sidebar and tab bar: the whole screen is the counter. */
	.focus {
		position: fixed;
		inset: 0;
		z-index: 60;
		background: var(--bg);
		overflow: hidden;
	}
	.focus :global(.ouvrage) {
		height: 72vh;
	}
	.in {
		position: relative;
		height: 100%;
		display: flex;
		flex-direction: column;
		padding: max(1rem, env(safe-area-inset-top)) 1.25rem max(1rem, env(safe-area-inset-bottom));
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	.round {
		min-height: 0;
		width: 3rem;
		height: 3rem;
		padding: 0;
		border-radius: 50%;
		border: 1px solid var(--hair);
		background: var(--glass);
		color: var(--text);
		font-size: 1.3rem;
	}
	.name {
		flex: 1;
		display: grid;
		text-align: center;
		min-width: 0;
	}
	.name strong {
		font-size: 1.15rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name span {
		font-size: 0.85rem;
		opacity: 0.75;
		min-height: 1.1em;
	}
	.count {
		margin-top: 1.5rem;
		display: grid;
	}
	.count strong {
		font-family: var(--display);
		font-weight: 400;
		font-size: clamp(6rem, 22vw, 13rem);
		line-height: 0.9;
		letter-spacing: -0.02em;
	}
	.count span {
		font-size: 1.25rem;
		font-weight: 600;
	}
	.bottom {
		margin-top: auto;
		display: grid;
		gap: 0.5rem;
		justify-items: center;
	}
	.bar {
		width: min(100%, 560px);
		display: flex;
		gap: 0.6rem;
		padding: 0.6rem;
		border-radius: 2.25rem;
		background: color-mix(in srgb, var(--surface, var(--bg)) 86%, transparent);
		box-shadow: var(--drop);
		backdrop-filter: blur(8px);
	}
	.side {
		display: grid;
		gap: 0.6rem;
	}
	.side button {
		width: 4.5rem;
		height: 3.6rem;
		border-radius: 1.4rem;
		font-size: 1.5rem;
	}
	.plus {
		flex: 1;
		min-height: 7.8rem;
		border-radius: 1.8rem;
		background: var(--accent);
		color: var(--on-accent, #fff);
		border: none;
		font-size: clamp(1.8rem, 6vw, 2.6rem);
		font-weight: 700;
	}
	.heard {
		margin: 0;
		font-size: 0.85rem;
		text-align: center;
		padding: 0.2rem 0.7rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--bg) 80%, transparent);
	}
	.keys {
		margin: 0.4rem 0 0;
		font-size: 0.85rem;
		opacity: 0.75;
	}
	@media (hover: none) {
		.keys {
			display: none;
		}
	}
</style>
