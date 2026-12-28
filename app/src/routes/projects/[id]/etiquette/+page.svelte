<script lang="ts">
	import { t } from '$lib/i18n';
	let { data } = $props();
	const locale = $derived(data.locale);
	const l = $derived(data.label);
	const year = $derived(l.finishedAt ? new Date(l.finishedAt).getFullYear() : new Date().getFullYear());

	// The label as a PNG (A6 at 300 dpi), drawn on a canvas with the page's own
	// fonts: to send by message or print elsewhere.
	async function download() {
		await document.fonts.ready;
		const W = 1240;
		const H = 1748;
		const m = 110;
		const canvas = document.createElement('canvas');
		canvas.width = W;
		canvas.height = H;
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = '#fffaf2';
		ctx.fillRect(0, 0, W, H);
		ctx.setLineDash([18, 14]);
		ctx.strokeStyle = '#b9a58f';
		ctx.lineWidth = 4;
		ctx.strokeRect(40, 40, W - 80, H - 80);
		ctx.setLineDash([]);
		let y = m + 40;
		// Writes `text`, wrapped to the card's width; returns nothing, moves y.
		const write = (text: string, font: string, color: string, lh: number) => {
			ctx.font = font;
			ctx.fillStyle = color;
			for (const para of text.split('\n')) {
				let line = '';
				for (const word of para.split(/\s+/)) {
					const next = line ? `${line} ${word}` : word;
					if (ctx.measureText(next).width > W - 2 * m && line) {
						ctx.fillText(line, m, y);
						y += lh;
						line = word;
					} else line = next;
				}
				ctx.fillText(line, m, y);
				y += lh;
			}
		};
		const small = (text: string) => {
			y += 30;
			write(text.toUpperCase(), '600 34px "Instrument Sans", system-ui, sans-serif', '#8a6d55', 52);
		};
		write(t(locale, 'label.handmade').toUpperCase(), '600 34px "Instrument Sans", system-ui, sans-serif', '#8a6d55', 70);
		write(l.title, '400 118px Gloock, Georgia, serif', '#2c2228', 128);
		if (l.materials.length) {
			small(t(locale, 'label.composition'));
			for (const mat of l.materials) write(`${mat.name}${mat.detail ? ` — ${mat.detail}` : ''}`, '400 44px "Instrument Sans", system-ui, sans-serif', '#2c2228', 62);
		}
		small(t(locale, 'label.care'));
		write(l.care || t(locale, 'label.careDefault'), '400 44px "Instrument Sans", system-ui, sans-serif', '#2c2228', 62);
		y = Math.max(y + 40, H - m - 60);
		ctx.fillStyle = '#e6d8c6';
		ctx.fillRect(m, y - 70, W - 2 * m, 3);
		write(
			`${l.maker ? t(locale, 'label.by', { name: l.maker }) : t(locale, 'label.handmade')}${l.recipient ? ' ' + t(locale, 'label.for', { name: l.recipient }) : ''} · ${year}`,
			'italic 400 40px "Instrument Sans", system-ui, sans-serif',
			'#2c2228',
			56
		);
		const a = document.createElement('a');
		a.download = `${l.title.replace(/[^\p{L}\p{N}]+/gu, '-')}-etiquette.png`;
		a.href = canvas.toDataURL('image/png');
		a.click();
	}
</script>

<svelte:head><title>{l.title} · {t(locale, 'label.title')}</title></svelte:head>

<div class="container">
	<p class="no-print"><a href={`/projects/${l.id}`}>← {l.title}</a></p>

	<article class="label">
		<p class="kicker">{t(locale, 'label.handmade')}</p>
		<h1>{l.title}</h1>
		{#if l.materials.length}
			<section>
				<h2>{t(locale, 'label.composition')}</h2>
				<ul>
					{#each l.materials as m}
						<li>
							{#if m.colorHex}<span class="dot" style:background={m.colorHex}></span>{/if}
							<span>{m.name}{m.detail ? ` — ${m.detail}` : ''}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		<section>
			<h2>{t(locale, 'label.care')}</h2>
			<p class="care">{l.care || t(locale, 'label.careDefault')}</p>
		</section>
		<footer>
			{l.maker ? t(locale, 'label.by', { name: l.maker }) : t(locale, 'label.handmade')}{l.recipient ? ' ' + t(locale, 'label.for', { name: l.recipient }) : ''} · {year}
		</footer>
	</article>

	<div class="actions no-print">
		<button type="button" class="btn-primary" onclick={() => window.print()}>🖨 {t(locale, 'label.print')}</button>
		<button type="button" onclick={download}>⬇ {t(locale, 'label.png')}</button>
		{#if !l.care}<p class="muted small">{t(locale, 'label.careHint')}</p>{/if}
	</div>
</div>

<style>
	.label {
		box-sizing: border-box;
		width: min(100%, 105mm);
		margin: 1rem auto;
		padding: 1.4rem 1.5rem 1.2rem;
		border-radius: 14px;
		background: #fffaf2;
		color: #2c2228;
		border: 1px dashed #b9a58f;
		box-shadow: 0 10px 30px -18px rgba(0, 0, 0, 0.5);
		font-family: 'Instrument Sans', system-ui, sans-serif;
	}
	.kicker {
		margin: 0;
		font-size: 0.72rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #8a6d55;
	}
	h1 {
		margin: 0.2rem 0 0.8rem;
		font-family: Gloock, Georgia, serif;
		font-weight: 400;
		font-size: 1.9rem;
		line-height: 1.1;
	}
	h2 {
		margin: 0.8rem 0 0.25rem;
		font-size: 0.78rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: #8a6d55;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: 0.2rem;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-size: 0.92rem;
	}
	.dot {
		width: 0.8rem;
		height: 0.8rem;
		border-radius: 50%;
		flex: none;
		border: 1px solid rgba(0, 0, 0, 0.15);
	}
	.care {
		margin: 0;
		white-space: pre-line;
		font-size: 0.92rem;
	}
	footer {
		margin-top: 1rem;
		padding-top: 0.6rem;
		border-top: 1px solid #e6d8c6;
		font-size: 0.85rem;
		font-style: italic;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		justify-content: center;
		align-items: center;
	}
	@media print {
		:global(body) {
			background: #fff !important;
		}
		:global(nav, aside, header.app, .tabbar, .sidebar) {
			display: none !important;
		}
		.no-print {
			display: none !important;
		}
		.label {
			box-shadow: none;
			margin: 0;
		}
	}
</style>
