<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { t } from '$lib/i18n';
	import { toasts } from '$lib/toast.svelte';
	import { mediaUrl } from '$lib/media';
	import { digitize, sewingMinutes, HOOP_MM, type Design, type PatchShape, type RasterImage } from '$lib/embroidery/digitize';
	import { writePes } from '$lib/embroidery/pes';
	import { readPes } from '$lib/embroidery/pesRead';
	import { PEC_THREADS, threadHex } from '$lib/embroidery/threads';
	import { canvasBlob, drawStitches, renderThumbnail, stitchTotal } from '$lib/embroidery/render';
	import { DEFAULT_PICTURE, DEFAULT_TEXT, FONT_CATEGORIES, PICTURE_SCALE, composeWithPicture, MAX_CHARS, MAX_LINES, TEXT_FONTS, cleanText, fontOf, loadFont, renderText, textColorCount, type FontCategory, type TextSettings } from '$lib/embroidery/text';
	import '$lib/embroidery/fonts';
	import ThreadPicker from '$lib/components/ThreadPicker.svelte';
	import type { PageData } from './$types';

	let { data } = $props();
	type EmbroideryDesign = PageData['designs'][number];
	type EmbroiderySettings = EmbroideryDesign['settings'];
	const locale = $derived(data.locale);

	const threadByIndex = new Map(PEC_THREADS.map((th) => [th.index, th]));
	const DENSITY = { light: 0.5, normal: 0.4, dense: 0.33 } as const;
	const MAX_PIXELS = 600; // the picture is downscaled to this before digitizing

	// What the patch is made from: a picture, or text drawn in a font.
	let mode = $state<'image' | 'text'>('image');
	let text = $state<TextSettings>({ ...DEFAULT_TEXT });
	// The font family shown in the picker (only its fonts are downloaded).
	let fontCat = $state<FontCategory>(fontOf(DEFAULT_TEXT.font).cat);
	// Text mode: the optional small picture next to the text (downscaled), kept
	// as the patch's source image so it can be reopened.
	let picture = $state.raw<HTMLCanvasElement | null>(null);
	let pictureUrl = $state<string | null>(null);
	let image = $state<RasterImage | null>(null);
	let imageUrl = $state<string | null>(null);
	let title = $state('');
	let sizeMm = $state(70);
	let colors = $state(4);
	let removeBackground = $state(true);
	let shape = $state<PatchShape>('circle');
	let borderThread = $state(20); // Black
	let backgroundThread = $state(0); // 0: no background fill
	let density = $state<keyof typeof DENSITY>('normal');
	let fabric = $state('#f3efe7');
	// Threads swapped by hand after digitizing: original index → chosen one.
	let swaps = $state<Record<number, number>>({});
	let design = $state<Design | null>(null);
	let busy = $state(false);
	let dragging = $state(false);
	let canvas = $state<HTMLCanvasElement>();
	let inApp = $state(false);

	// Library: every patch made here is saved automatically (picture, preview,
	// .pes and settings); changes to the open one update the same entry.
	let sourceCanvas: HTMLCanvasElement | null = null; // the downscaled picture
	let currentId = $state<string | null>(null);
	let session = $state(0); // bumps with each picture loaded
	let savedKey = '';
	let saveState = $state<'idle' | 'saving' | 'saved' | 'error'>('idle');

	onMount(() => {
		// Opened inside the Android app (WebView): file downloads don't reach the phone there.
		inApp = / wv\)/.test(navigator.userAgent);
		// Opened from the native Android app's library (?edit=<id>): reopen that patch.
		const edit = new URLSearchParams(location.search).get('edit');
		const toEdit = edit ? data.designs.find((d) => d.id === edit && d.source !== 'import') : undefined;
		if (toEdit) void reopen(toEdit);
	});

	const threads = $derived(design ? design.threads.map((i) => swaps[i] ?? i) : []);
	const uniqueThreads = $derived([...new Set(design?.threads ?? [])]);

	// File name for a title: ASCII, no spaces (machines and Artspira are picky).
	function safeName(s: string) {
		return (
			s
				.normalize('NFD')
				.replace(/[^A-Za-z0-9_-]+/g, '_')
				.replace(/^_+|_+$/g, '')
				.slice(0, 40) || 'ecusson'
		);
	}
	const fileBase = $derived(safeName(title));

	function currentSettings(): EmbroiderySettings {
		return {
			sizeMm,
			colors,
			removeBackground,
			shape,
			borderThread,
			backgroundThread,
			density,
			fabric,
			swaps,
			...(mode === 'text' ? { text: { ...text } } : {})
		};
	}
	const keyFor = () => JSON.stringify({ session, title, settings: currentSettings() });

	// A copy at most MAX_PIXELS on its longest side: what is digitized and kept.
	function downscaled(src: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
		const scale = Math.min(1, MAX_PIXELS / Math.max(width, height));
		const c = document.createElement('canvas');
		c.width = Math.max(1, Math.round(width * scale));
		c.height = Math.max(1, Math.round(height * scale));
		c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
		return c;
	}

	function useSource(c: HTMLCanvasElement) {
		sourceCanvas = c;
		image = { width: c.width, height: c.height, data: c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data };
	}

	// Text mode: a new text patch, or one reopened from the library.
	function startText(from?: EmbroideryDesign) {
		if (imageUrl) URL.revokeObjectURL(imageUrl);
		imageUrl = null;
		mode = 'text';
		session++;
		setPicture(null);
		if (from?.settings.text) {
			const st = from.settings;
			({ sizeMm, colors, removeBackground, shape, borderThread, backgroundThread, density, fabric } = st);
			swaps = Object.fromEntries(Object.entries(st.swaps ?? {}).map(([k, v]) => [Number(k), v]));
			text = JSON.parse(JSON.stringify(st.text)); // a copy: the library's entry stays as it is
			fontCat = fontOf(text.font).cat;
			if (text.picture) loadPicture(`/media/${from.imagePath}`);
			title = from.title;
			currentId = from.id;
			savedKey = keyFor(); // already in the library as it is
			saveState = 'saved';
		} else {
			text = { ...DEFAULT_TEXT, content: text.content };
			delete text.picture;
			swaps = {};
			currentId = null;
			saveState = 'idle';
			image = null;
			design = null;
			sourceCanvas = null;
		}
	}

	function setPicture(c: HTMLCanvasElement | null) {
		picture = c;
		if (pictureUrl) URL.revokeObjectURL(pictureUrl);
		pictureUrl = null;
		c?.toBlob((b) => b && picture === c && (pictureUrl = URL.createObjectURL(b)));
	}

	async function loadPicture(src: File | string) {
		try {
			const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
			const bitmap = await createImageBitmap(blob);
			setPicture(downscaled(bitmap, bitmap.width, bitmap.height));
			bitmap.close();
			text.picture ??= { ...DEFAULT_PICTURE };
		} catch {
			toasts.push({ kind: 'error', key: 'embroidery.errorImage' }, 6000);
		}
	}

	function removePicture() {
		setPicture(null);
		delete text.picture;
	}

	// Redraws the text (once its font is loaded) whenever it, its style or its
	// picture change.
	let textRun = 0;
	$effect(() => {
		if (mode !== 'text') return;
		const t = JSON.parse(JSON.stringify(text)) as TextSettings;
		const pic = picture;
		const run = ++textRun;
		loadFont(t.font)
			.catch(() => {})
			.then(() => {
				if (run !== textRun || mode !== 'text') return;
				const c = pic && t.picture ? composeWithPicture(renderText(t), pic, t.picture) : renderText(t);
				if (!c) {
					image = null;
					design = null;
					sourceCanvas = null;
					return;
				}
				// The first line names a new patch, until the name is changed by hand.
				if (!currentId && (!title || title === autoTitle)) title = autoTitle = t.content.split('\n')[0].trim().slice(0, 200);
				useSource(downscaled(c, c.width, c.height));
			});
	});
	let autoTitle = '';

	// `from`: a design reopened from the library, to edit in place.
	async function load(file: File | undefined, from?: EmbroideryDesign) {
		if (!file) return;
		try {
			const bitmap = await createImageBitmap(file);
			const c = downscaled(bitmap, bitmap.width, bitmap.height);
			bitmap.close();
			mode = 'image';
			if (imageUrl) URL.revokeObjectURL(imageUrl);
			imageUrl = URL.createObjectURL(file);
			session++;
			if (from) {
				const st = from.settings;
				({ sizeMm, colors, removeBackground, shape, borderThread, backgroundThread, density, fabric } = st);
				swaps = Object.fromEntries(Object.entries(st.swaps ?? {}).map(([k, v]) => [Number(k), v]));
				title = from.title;
				currentId = from.id;
				savedKey = keyFor(); // already in the library as it is
				saveState = 'saved';
			} else {
				title = file.name.replace(/\.[^.]+$/, '').slice(0, 200) || 'Écusson';
				swaps = {};
				currentId = null;
				saveState = 'idle';
			}
			useSource(c);
		} catch {
			toasts.push({ kind: 'error', key: 'embroidery.errorImage' }, 6000);
		}
	}

	// Re-digitize (debounced) whenever the picture or an option changes.
	$effect(() => {
		const img = image;
		const isText = mode === 'text';
		const withPicture = isText && !!picture && !!text.picture;
		const opts = {
			sizeMm,
			// A text is drawn cropped, on a transparent background, in known threads.
			// With a picture, its colours come on top of the text's, matched to
			// the nearest threads like any picture.
			colors: isText ? textColorCount(text) + (withPicture ? text.picture!.colors : 0) : colors,
			removeBackground: isText ? false : removeBackground,
			threads: isText && !withPicture ? [text.thread, ...(text.outline !== 'none' ? [text.outlineThread] : [])] : undefined,
			shape,
			borderThread,
			backgroundThread: backgroundThread || null,
			spacing: DENSITY[density]
		};
		if (!img) return;
		busy = true;
		const timer = setTimeout(() => {
			try {
				design = digitize(img, opts);
			} catch (e) {
				console.error(e);
				design = null;
				toasts.push({ kind: 'error', key: 'toast.error' }, 6000);
			}
			busy = false;
		}, 250);
		return () => clearTimeout(timer);
	});

	// Sewing simulation: the stitches appear one after the other, colour by
	// colour, as the machine will sew them (about 8 s, whatever the size).
	let sim = $state<number | null>(null); // stitches shown, null = whole design
	let simBlock = $state(0);
	let simFrame = 0;
	function simulate() {
		const d = design;
		if (!d) return;
		cancelAnimationFrame(simFrame);
		const total = stitchTotal(d.commands);
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const start = performance.now();
		const length = reduce ? 0 : 8000;
		const tick = (now: number) => {
			const k = length ? Math.min(1, (now - start) / length) : 1;
			sim = Math.round(total * k);
			if (k < 1) simFrame = requestAnimationFrame(tick);
			else setTimeout(() => (sim = null), 1200);
		};
		simFrame = requestAnimationFrame(tick);
	}
	function stopSim() {
		cancelAnimationFrame(simFrame);
		sim = null;
	}

	// Stitch preview: every stitch as a line in its thread colour.
	$effect(() => {
		const d = design;
		const th = threads;
		const bg = fabric;
		const upTo = sim ?? Infinity;
		if (!canvas || !d) return;
		const dpr = window.devicePixelRatio || 1;
		const px = canvas.clientWidth * dpr;
		if (!px) return;
		canvas.width = px;
		canvas.height = px;
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = bg;
		ctx.fillRect(0, 0, px, px);
		// The 100 mm hoop area, design centred like on the machine.
		simBlock = drawStitches(ctx, d.commands, th, px / (HOOP_MM * 10), px / 2, px / 2, upTo).block;
		// Hoop outline.
		ctx.strokeStyle = 'rgba(0,0,0,0.25)';
		ctx.setLineDash([6 * dpr, 6 * dpr]);
		ctx.lineWidth = dpr;
		ctx.strokeRect(dpr, dpr, px - 2 * dpr, px - 2 * dpr);
	});

	// Autosave, a moment after the design stops changing.
	$effect(() => {
		const d = design;
		const key = keyFor();
		if (!d || busy || key === savedKey) return;
		const timer = setTimeout(save, 1200);
		return () => clearTimeout(timer);
	});

	let saving: Promise<void> | null = null;
	async function save(): Promise<void> {
		while (saving) await saving;
		const d = design;
		const key = keyFor();
		if (!d || !sourceCanvas || busy || key === savedKey) return;
		const th = [...threads];
		// A text patch with a picture keeps the picture, to be redrawn on reopening.
		const src = mode === 'text' && picture && text.picture ? picture : sourceCanvas;
		saving = (async () => {
			saveState = 'saving';
			try {
				const form = new FormData();
				form.set(
					'meta',
					JSON.stringify({
						title: title.trim() || 'Écusson',
						settings: currentSettings(),
						threads: th,
						widthMm: d.widthMm,
						heightMm: d.heightMm,
						stitchCount: d.stitchCount
					})
				);
				form.set('image', await canvasBlob(src), 'source');
				form.set('preview', await canvasBlob(renderThumbnail(d.commands, th)), 'preview');
				form.set('pes', new Blob([writePes(d.commands, th, fileBase)]), 'design.pes');
				const send = (id: string | null) =>
					fetch(id ? `/api/embroidery/${id}` : '/api/embroidery', { method: id ? 'PUT' : 'POST', body: form });
				let res = await send(currentId);
				if (res.status === 404 && currentId) res = await send(null); // deleted meanwhile
				if (!res.ok) throw new Error(`save failed: ${res.status}`);
				currentId = (await res.json()).id;
				savedKey = key;
				saveState = 'saved';
				await invalidateAll();
			} catch (e) {
				console.error(e);
				saveState = 'error';
			}
		})();
		await saving;
		saving = null;
	}

	function pesFile(): File | null {
		if (!design) return null;
		const bytes = writePes(design.commands, threads, fileBase);
		return new File([bytes], `${fileBase}.pes`, { type: 'application/octet-stream' });
	}

	function download() {
		const file = pesFile();
		if (!file) return;
		const url = URL.createObjectURL(file);
		const a = document.createElement('a');
		a.href = url;
		a.download = file.name;
		document.body.append(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
		save();
	}

	const canShare = $derived.by(() => {
		if (typeof navigator === 'undefined' || !navigator.canShare) return false;
		try {
			return navigator.canShare({ files: [new File([new Uint8Array(1)], 'x.pes', { type: 'application/octet-stream' })] });
		} catch {
			return false;
		}
	});

	async function share() {
		const file = pesFile();
		if (!file) return;
		const shared = navigator.share({ files: [file], title: file.name });
		save();
		try {
			await shared;
		} catch (e) {
			if ((e as Error).name !== 'AbortError') toasts.push({ kind: 'error', key: 'embroidery.errorShare' }, 6000);
		}
	}

	async function shareSaved(d: EmbroideryDesign) {
		try {
			const blob = await (await fetch(`/media/${d.pesPath}`)).blob();
			await navigator.share({ files: [new File([blob], `${safeName(d.title)}.pes`, { type: 'application/octet-stream' })], title: d.title });
		} catch (e) {
			if ((e as Error).name !== 'AbortError') toasts.push({ kind: 'error', key: 'embroidery.errorShare' }, 6000);
		}
	}

	// Links a patch to a project (shown on the project page), or unlinks it.
	async function linkProject(d: EmbroideryDesign, projectId: string | null) {
		const res = await fetch(`/api/embroidery/${d.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ projectId })
		});
		if (!res.ok) toasts.push({ kind: 'error', key: 'toast.error' }, 6000);
		await invalidateAll();
	}

	async function reopen(d: EmbroideryDesign) {
		if (d.settings.text) {
			startText(d);
			window.scrollTo({ top: 0, behavior: 'smooth' });
			return;
		}
		try {
			const blob = await (await fetch(`/media/${d.imagePath}`)).blob();
			await load(new File([blob], d.title, { type: blob.type }), d);
			window.scrollTo({ top: 0, behavior: 'smooth' });
		} catch {
			toasts.push({ kind: 'error', key: 'toast.error' }, 6000);
		}
	}

	// `toImage`: back to picture mode (from the mode switch).
	function clearEditor(toImage = false) {
		if (toImage) mode = 'image';
		if (mode === 'text') text = { ...DEFAULT_TEXT };
		setPicture(null);
		image = null;
		design = null;
		sourceCanvas = null;
		currentId = null;
		saveState = 'idle';
		if (imageUrl) URL.revokeObjectURL(imageUrl);
		imageUrl = null;
	}

	// Permanent: the entry and its files are gone, no undo.
	async function remove(d: EmbroideryDesign) {
		if (!confirm(t(locale, 'embroidery.confirmDelete', { title: d.title }))) return;
		const res = await fetch(`/api/embroidery/${d.id}`, { method: 'DELETE' });
		if (!res.ok && res.status !== 404) {
			toasts.push({ kind: 'error', key: 'toast.error' }, 6000);
			return;
		}
		if (d.id === currentId) clearEditor();
		toasts.push({ kind: 'success', key: 'embroidery.deleted' });
		await invalidateAll();
	}

	// .pes files made elsewhere go into the library as they are: the preview
	// is drawn from their stitches, and they can't be reopened in the editor.
	let importing = $state(false);
	const isPes = (f: File) => /\.pes$/i.test(f.name);

	async function importPes(files: File[]) {
		if (!files.length || importing) return;
		importing = true;
		let done = 0;
		for (const file of files) {
			try {
				const read = readPes(new Uint8Array(await file.arrayBuffer()));
				const form = new FormData();
				form.set(
					'meta',
					JSON.stringify({
						title: file.name.replace(/\.pes$/i, '').trim().slice(0, 200) || 'Écusson',
						source: 'import',
						threads: read.threads,
						widthMm: read.widthMm,
						heightMm: read.heightMm,
						stitchCount: read.stitchCount
					})
				);
				form.set('preview', await canvasBlob(renderThumbnail(read.commands, read.threads)), 'preview');
				form.set('pes', file, 'design.pes');
				const res = await fetch('/api/embroidery', { method: 'POST', body: form });
				if (!res.ok) throw new Error(`import failed: ${res.status}`);
				done++;
			} catch (e) {
				console.error(e);
				toasts.push({ kind: 'error', message: t(locale, 'embroidery.errorPes', { name: file.name }) }, 6000);
			}
		}
		importing = false;
		if (done) {
			toasts.push({ kind: 'success', message: t(locale, 'embroidery.importDone', { n: done }) });
			await invalidateAll();
		}
	}

	// Imported patches only: the editor's ones are renamed in the editor.
	async function rename(d: EmbroideryDesign) {
		const name = prompt(t(locale, 'embroidery.renamePrompt'), d.title)?.trim();
		if (!name || name === d.title) return;
		const res = await fetch(`/api/embroidery/${d.id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ title: name })
		});
		if (!res.ok) {
			toasts.push({ kind: 'error', key: 'toast.error' }, 6000);
			return;
		}
		await invalidateAll();
	}

	const dateFmt = $derived(new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }));

	const minutes = $derived(design ? Math.max(1, Math.round(sewingMinutes(design))) : 0);
</script>

<div class="container">
	<h1>{t(locale, 'embroidery.title')}</h1>
	<p class="muted">{t(locale, 'embroidery.subtitle')}</p>

	{#if inApp}
		<p class="card note">{t(locale, 'embroidery.inApp')}</p>
	{/if}

	<div class="layout" class:has-image={!!image}>
		<section class="card settings">
			<div class="seg mode" role="radiogroup" aria-label={t(locale, 'embroidery.mode')}>
				<button type="button" role="radio" aria-checked={mode === 'image'} class:on={mode === 'image'} onclick={() => mode !== 'image' && clearEditor(true)}>
					🖼️ {t(locale, 'embroidery.mode.image')}
				</button>
				<button type="button" role="radio" aria-checked={mode === 'text'} class:on={mode === 'text'} onclick={() => mode !== 'text' && startText()}>
					🔤 {t(locale, 'embroidery.mode.text')}
				</button>
			</div>

			{#if mode === 'text'}
				<div class="field">
					<label for="emb-text">{t(locale, 'embroidery.text')}</label>
					<textarea
						id="emb-text"
						rows={Math.min(MAX_LINES, Math.max(1, text.content.split('\n').length))}
						maxlength={MAX_CHARS}
						placeholder={t(locale, 'embroidery.textPlaceholder')}
						value={text.content}
						oninput={(e) => {
							const v = cleanText((e.currentTarget as HTMLTextAreaElement).value);
							if (v !== (e.currentTarget as HTMLTextAreaElement).value) (e.currentTarget as HTMLTextAreaElement).value = v;
							text.content = v;
						}}
					></textarea>
					<span class="muted small">{t(locale, 'embroidery.textHint', { n: MAX_LINES })}</span>
				</div>
				<div class="field">
					<span class="label">{t(locale, 'embroidery.font')}</span>
					<div class="seg cats" role="tablist" aria-label={t(locale, 'embroidery.font')}>
						{#each FONT_CATEGORIES as c}
							<button type="button" role="tab" aria-selected={fontCat === c} class:on={fontCat === c} onclick={() => (fontCat = c)}>
								{t(locale, `embroidery.fontCat.${c}`)}
							</button>
						{/each}
					</div>
					<div class="fonts" role="radiogroup" aria-label={t(locale, 'embroidery.font')}>
						{#each TEXT_FONTS.filter((f) => f.cat === fontCat) as f (f.id)}
							<button
								type="button"
								role="radio"
								aria-checked={text.font === f.id}
								class:on={text.font === f.id}
								style:font-family={`"${f.family}"`}
								style:font-weight={f.weight}
								title={f.family}
								aria-label={f.family}
								onclick={() => (text.font = f.id)}
							>
								{text.content.split('\n')[0].trim().slice(0, 10) || 'Abc'}
							</button>
						{/each}
					</div>
					<span class="muted small">{fontOf(text.font).family}</span>
				</div>
				<div class="field">
					<span class="label">{t(locale, 'embroidery.textThread')}</span>
					<ThreadPicker bind:value={text.thread} label={t(locale, 'embroidery.textThread')} />
				</div>
				<div class="field">
					<span class="label">{t(locale, 'embroidery.outline')}</span>
					<div class="seg" role="radiogroup" aria-label={t(locale, 'embroidery.outline')}>
						{#each [['none', 'embroidery.outline.none'], ['thin', 'embroidery.outline.thin'], ['thick', 'embroidery.outline.thick']] as [value, key]}
							<button type="button" role="radio" aria-checked={text.outline === value} class:on={text.outline === value} onclick={() => (text.outline = value as TextSettings['outline'])}>
								{t(locale, key)}
							</button>
						{/each}
					</div>
				</div>
				{#if text.outline !== 'none'}
					<div class="field">
						<span class="label">{t(locale, 'embroidery.outlineThread')}</span>
						<ThreadPicker bind:value={text.outlineThread} label={t(locale, 'embroidery.outlineThread')} />
					</div>
				{/if}
				{#if text.content.includes('\n')}
					<div class="field">
						<span class="label">{t(locale, 'embroidery.align')}</span>
						<div class="seg" role="radiogroup" aria-label={t(locale, 'embroidery.align')}>
							{#each [['left', 'embroidery.align.left'], ['center', 'embroidery.align.center'], ['right', 'embroidery.align.right']] as [value, key]}
								<button type="button" role="radio" aria-checked={text.align === value} class:on={text.align === value} onclick={() => (text.align = value as TextSettings['align'])}>
									{t(locale, key)}
								</button>
							{/each}
						</div>
					</div>
				{/if}
				<div class="field">
					<span class="label">{t(locale, 'embroidery.picture')}</span>
					{#if pictureUrl && text.picture}
						<div class="pic-row">
							<img src={pictureUrl} alt="" />
							<button type="button" class="danger" onclick={removePicture}>✕ {t(locale, 'embroidery.pictureRemove')}</button>
						</div>
					{:else}
						<label class="btn pic-add">
							➕ {t(locale, 'embroidery.pictureAdd')}
							<input
								type="file"
								accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
								onchange={(e) => {
									const input = e.currentTarget as HTMLInputElement;
									const file = input.files?.[0];
									if (file) loadPicture(file);
									input.value = '';
								}}
							/>
						</label>
						<span class="muted small">{t(locale, 'embroidery.pictureHint')}</span>
					{/if}
				</div>
				{#if picture && text.picture}
					<div class="field">
						<span class="label">{t(locale, 'embroidery.picturePosition')}</span>
						<div class="seg" role="radiogroup" aria-label={t(locale, 'embroidery.picturePosition')}>
							{#each [['below', 'embroidery.picture.below'], ['above', 'embroidery.picture.above'], ['left', 'embroidery.picture.left'], ['right', 'embroidery.picture.right']] as [value, key]}
								<button type="button" role="radio" aria-checked={text.picture.position === value} class:on={text.picture.position === value} onclick={() => (text.picture!.position = value as typeof text.picture.position)}>
									{t(locale, key)}
								</button>
							{/each}
						</div>
					</div>
					<div class="field">
						<label for="emb-pic-scale">{t(locale, 'embroidery.pictureScale', { n: Math.round(text.picture.scale * 100) })}</label>
						<input id="emb-pic-scale" type="range" min={PICTURE_SCALE.min} max={PICTURE_SCALE.max} step="0.1" bind:value={text.picture.scale} />
					</div>
					<div class="field">
						<label for="emb-pic-colors">{t(locale, 'embroidery.colors', { n: text.picture.colors })}</label>
						<input id="emb-pic-colors" type="range" min="1" max="6" step="1" bind:value={text.picture.colors} />
					</div>
					<div class="field check">
						<input id="emb-pic-bg" type="checkbox" bind:checked={text.picture.removeBackground} />
						<label for="emb-pic-bg">{t(locale, 'embroidery.removeBackground')}</label>
					</div>
				{/if}
			{:else}
			<label
				class="drop"
				class:dragging
				ondragover={(e) => {
					e.preventDefault();
					dragging = true;
				}}
				ondragleave={() => (dragging = false)}
				ondrop={(e) => {
					e.preventDefault();
					dragging = false;
					const files = [...(e.dataTransfer?.files ?? [])];
					// A .pes dropped here goes straight into the library.
					if (files.some(isPes)) importPes(files.filter(isPes));
					else load(files[0]);
				}}
			>
				{#if imageUrl}
					<img src={imageUrl} alt="" />
				{:else}
					<span class="drop-ico" aria-hidden="true">🖼️</span>
				{/if}
				<span>{t(locale, imageUrl ? 'embroidery.change' : 'embroidery.pick')}</span>
				<input
					type="file"
					accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
					onchange={(e) => {
						const input = e.currentTarget as HTMLInputElement;
						load(input.files?.[0]);
						input.value = ''; // picking the same file again still counts
					}}
				/>
			</label>
			{/if}

			{#if image}
				<div class="field">
					<label for="emb-title">{t(locale, 'embroidery.name')}</label>
					<input id="emb-title" maxlength="200" bind:value={title} />
				</div>
			{/if}
			<div class="field">
				<label for="emb-size">{t(locale, 'embroidery.size', { n: sizeMm })}</label>
				<input id="emb-size" type="range" min="30" max={HOOP_MM} step="5" bind:value={sizeMm} />
			</div>
			{#if mode === 'image'}
				<div class="field">
					<label for="emb-colors">{t(locale, 'embroidery.colors', { n: colors })}</label>
					<input id="emb-colors" type="range" min="1" max="8" step="1" bind:value={colors} />
				</div>
				<div class="field check">
					<input id="emb-bg" type="checkbox" bind:checked={removeBackground} />
					<label for="emb-bg">{t(locale, 'embroidery.removeBackground')}</label>
				</div>
			{/if}
			<div class="field">
				<span class="label">{t(locale, 'embroidery.shape')}</span>
				<div class="seg" role="radiogroup" aria-label={t(locale, 'embroidery.shape')}>
					{#each [['circle', 'embroidery.shape.circle'], ['rounded', 'embroidery.shape.rounded'], ['none', 'embroidery.shape.none']] as [value, key]}
						<button type="button" role="radio" aria-checked={shape === value} class:on={shape === value} onclick={() => (shape = value as PatchShape)}>
							{t(locale, key)}
						</button>
					{/each}
				</div>
			</div>
			{#if shape !== 'none'}
				<div class="field">
					<span class="label">{t(locale, 'embroidery.border')}</span>
					<ThreadPicker bind:value={borderThread} label={t(locale, 'embroidery.border')} />
				</div>
				<div class="field">
					<span class="label">{t(locale, 'embroidery.background')}</span>
					<ThreadPicker bind:value={backgroundThread} label={t(locale, 'embroidery.background')} none={t(locale, 'embroidery.background.none')} />
				</div>
			{/if}
			<div class="field">
				<label for="emb-density">{t(locale, 'embroidery.density')}</label>
				<select id="emb-density" bind:value={density}>
					<option value="light">{t(locale, 'embroidery.density.light')}</option>
					<option value="normal">{t(locale, 'embroidery.density.normal')}</option>
					<option value="dense">{t(locale, 'embroidery.density.dense')}</option>
				</select>
			</div>
		</section>

		<section class="card result">
			{#if !image}
				<p class="muted empty">{t(locale, mode === 'text' ? 'embroidery.emptyText' : 'embroidery.empty')}</p>
			{:else}
				<div class="preview" class:busy>
					<canvas bind:this={canvas} aria-label={t(locale, 'embroidery.preview')}></canvas>
					<input class="fabric" type="color" bind:value={fabric} title={t(locale, 'embroidery.fabric')} aria-label={t(locale, 'embroidery.fabric')} />
				</div>
				{#if design}
					<div class="sim">
						{#if sim === null}
							<button type="button" onclick={simulate}>▶ {t(locale, 'embroidery.simulate')}</button>
						{:else}
							<button type="button" onclick={stopSim}>■ {t(locale, 'embroidery.simStop')}</button>
							{@const th = threadByIndex.get(threads[simBlock] ?? -1)}
							<span class="muted small">
								{t(locale, 'embroidery.simThread', { n: simBlock + 1, total: threads.length, name: th?.name ?? '' })}
							</span>
						{/if}
					</div>
					<p class="stats">
						{t(locale, 'embroidery.stats', {
							w: Math.round(design.widthMm),
							h: Math.round(design.heightMm),
							n: design.stitchCount.toLocaleString(locale),
							c: new Set(threads).size,
							m: minutes
						})}
					</p>
					<h2>{t(locale, 'embroidery.threads')}</h2>
					<ol class="threads">
						{#each uniqueThreads as orig}
							{@const th = threadByIndex.get(swaps[orig] ?? orig)}
							<li>
								<ThreadPicker value={th?.index ?? orig} label={t(locale, 'embroidery.swap')} onpick={(v) => (swaps = { ...swaps, [orig]: v })} />
							</li>
						{/each}
					</ol>
					<div class="actions">
						<button class="btn-primary" type="button" onclick={download}>⬇ {t(locale, 'embroidery.download')}</button>
						{#if canShare}
							<button type="button" onclick={share}>📤 {t(locale, 'embroidery.share')}</button>
						{/if}
					</div>
					<p class="save-state small" class:error={saveState === 'error'} aria-live="polite">
					{#if saveState === 'saving'}{t(locale, 'embroidery.saving')}{:else if saveState === 'saved'}✓ {t(locale, 'embroidery.saved')}{:else if saveState === 'error'}{t(locale, 'embroidery.saveError')}{/if}
				</p>
				<p class="muted small">{t(locale, 'embroidery.howto')}</p>
				{/if}
			{/if}
		</section>
	</div>

	<section class="library">
		<div class="lib-head">
			<h2>{t(locale, 'embroidery.library')} <span class="muted">({data.designs.length})</span></h2>
			<label class="btn import" class:disabled={importing}>
				{importing ? t(locale, 'embroidery.importing') : `📥 ${t(locale, 'embroidery.import')}`}
				<input
					type="file"
					accept=".pes"
					multiple
					disabled={importing}
					onchange={(e) => {
						const input = e.currentTarget as HTMLInputElement;
						importPes([...(input.files ?? [])]);
						input.value = '';
					}}
				/>
			</label>
		</div>
		<p class="muted small">{t(locale, 'embroidery.importHint')}</p>
		{#if data.designs.length === 0}
			<p class="muted">{t(locale, 'embroidery.libraryEmpty')}</p>
		{:else}
			<div class="lib-grid">
				{#each data.designs as d (d.id)}
					<article class="card lib-item" id={`design-${d.id}`} class:current={d.id === currentId}>
						{#if d.source === 'import'}
							<div class="lib-thumb" style:background={d.settings.fabric}>
								<img src={mediaUrl(d.previewPath, 400)} alt={d.title} loading="lazy" />
								<span class="badge">{t(locale, 'embroidery.imported')}</span>
							</div>
						{:else}
							<button type="button" class="lib-thumb" style:background={d.settings.fabric} onclick={() => reopen(d)} aria-label={t(locale, 'embroidery.edit')}>
								<img src={mediaUrl(d.previewPath, 400)} alt={d.title} loading="lazy" />
							</button>
						{/if}
						<strong class="lib-title">{d.title}</strong>
						<span class="muted small">
							{t(locale, 'embroidery.libraryMeta', {
								w: Math.round(d.widthMm),
								h: Math.round(d.heightMm),
								n: d.stitchCount.toLocaleString(locale),
								date: dateFmt.format(new Date(d.updatedAt))
							})}
						</span>
						<span class="lib-swatches">
							{#each [...new Set(d.threads)] as idx}
								{@const th = threadByIndex.get(idx)}
								<span class="swatch-sm" style:background={th ? threadHex(th) : '#000'} title={th?.name}></span>
							{/each}
						</span>
						{#if data.projectChoices.length || d.projectId}
							<label class="lib-project">
								<span class="muted small">{t(locale, 'embroidery.project')}</span>
								<select value={d.projectId ?? ''} onchange={(e) => linkProject(d, e.currentTarget.value || null)}>
									<option value="">—</option>
									{#each data.projectChoices as p (p.id)}<option value={p.id}>{p.title}</option>{/each}
								</select>
							</label>
						{/if}
						<div class="lib-actions">
							<a class="btn" href={`/media/${d.pesPath}`} download={`${safeName(d.title)}.pes`}>⬇ .pes</a>
							{#if canShare}
								<button type="button" onclick={() => shareSaved(d)} aria-label={t(locale, 'embroidery.share')}>📤</button>
							{/if}
							{#if d.source === 'import'}
								<button type="button" onclick={() => rename(d)}>✏️ {t(locale, 'embroidery.rename')}</button>
							{:else}
								<button type="button" onclick={() => reopen(d)}>✏️ {t(locale, 'embroidery.edit')}</button>
							{/if}
							<button type="button" class="danger" onclick={() => remove(d)} aria-label={t(locale, 'embroidery.delete')} title={t(locale, 'embroidery.delete')}>🗑</button>
						</div>
					</article>
				{/each}
			</div>
		{/if}
	</section>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 320px) minmax(0, 1fr);
		gap: 1rem;
		align-items: start;
		margin-top: 1rem;
	}
	@media (max-width: 760px) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}
		/* Once there is a picture, the preview comes first on a phone. */
		.layout.has-image .result {
			order: -1;
		}
	}
	.note {
		margin-top: 1rem;
		border-color: var(--accent);
	}
	.drop {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		min-height: 140px;
		padding: 0.8rem;
		margin-bottom: 1rem;
		border: 2px dashed var(--border);
		border-radius: var(--radius);
		cursor: pointer;
		text-align: center;
		color: var(--text);
		font-size: 0.95rem;
	}
	.drop.dragging,
	.drop:hover {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.drop img {
		max-height: 140px;
		object-fit: contain;
	}
	.drop-ico {
		font-size: 2rem;
	}
	.drop input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
	}
	.label {
		display: block;
		font-size: 0.85rem;
		color: var(--muted);
		margin-bottom: 0.25rem;
	}
	input[type='range'] {
		padding: 0;
		min-height: 44px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.check input {
		width: 22px;
		height: 22px;
		flex: none;
	}
	.check label {
		margin: 0;
		font-size: 0.95rem;
		color: var(--text);
	}
	.seg {
		display: flex;
		gap: 0.3rem;
		flex-wrap: wrap;
	}
	.seg button {
		flex: 1;
		min-height: 44px;
	}
	.mode {
		margin-bottom: 1rem;
	}
	.pic-row {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.pic-row img {
		width: 64px;
		height: 64px;
		object-fit: contain;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: #fff;
	}
	.pic-row .danger {
		color: var(--danger);
	}
	.pic-add {
		position: relative;
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		cursor: pointer;
	}
	.pic-add input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
	}
	.cats {
		margin-bottom: 0.4rem;
	}
	.cats button {
		min-height: 44px;
		font-size: 0.85rem;
		padding: 0.2rem 0.5rem;
	}
	.fonts {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
		gap: 0.3rem;
	}
	.fonts button {
		min-height: 44px;
		font-size: 1.15rem;
		line-height: 1.1;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		padding: 0.2rem 0.4rem;
	}
	.fonts button.on {
		border-color: var(--accent);
		background: var(--accent-soft);
		outline: 2px solid var(--accent);
	}
	textarea {
		width: 100%;
		font-size: 1.05rem;
		resize: vertical;
	}
	.seg button.on {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
	}
	.empty {
		text-align: center;
		padding: 3rem 1rem;
	}
	.preview {
		position: relative;
		max-width: 520px;
		margin: 0 auto;
	}
	.preview canvas {
		display: block;
		width: 100%;
		aspect-ratio: 1;
		border-radius: var(--radius);
		transition: opacity 0.2s;
	}
	.preview.busy canvas {
		opacity: 0.5;
	}
	.fabric {
		position: absolute;
		right: 0.5rem;
		bottom: 0.5rem;
		width: 40px;
		height: 40px;
		padding: 2px;
	}
	.stats {
		text-align: center;
		margin: 0.8rem 0;
	}
	h2 {
		font-size: 1.05rem;
		margin: 1rem 0 0.5rem;
	}
	.threads {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 0.4rem;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
	}
	.threads li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		margin: 1rem 0 0.5rem;
	}
	.actions button {
		min-height: 44px;
		flex: 1 1 180px;
	}
	.small {
		font-size: 0.85rem;
	}
	.save-state {
		min-height: 1.2em;
		margin: 0 0 0.3rem;
		color: var(--ok);
	}
	.save-state.error {
		color: var(--danger);
	}
	.library {
		margin-top: 2rem;
	}
	.library h2 {
		font-size: 1.2rem;
	}
	.lib-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.import {
		position: relative;
		min-height: 44px;
		display: inline-flex;
		align-items: center;
		cursor: pointer;
	}
	.import.disabled {
		opacity: 0.6;
		cursor: progress;
	}
	.import input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
	}
	.lib-grid {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
	}
	.lib-item {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		min-width: 0;
	}
	.lib-item.current,
	.lib-item:target {
		outline: 2px solid var(--accent);
	}
	.lib-thumb {
		position: relative;
		padding: 0;
		border-radius: var(--radius);
		aspect-ratio: 1;
		overflow: hidden;
		display: block;
		width: 100%;
	}
	.lib-thumb img {
		width: 100%;
		height: 100%;
		object-fit: contain;
		display: block;
	}
	.badge {
		position: absolute;
		top: 0.4rem;
		left: 0.4rem;
		padding: 0.1rem 0.45rem;
		border-radius: 999px;
		font-size: 13px;
		background: var(--accent);
		color: var(--on-accent);
	}
	.lib-title {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.lib-swatches {
		display: flex;
		gap: 3px;
		flex-wrap: wrap;
	}
	.swatch-sm {
		width: 16px;
		height: 16px;
		border-radius: 50%;
		border: 1px solid var(--border);
	}
	.lib-actions {
		display: flex;
		gap: 0.3rem;
		flex-wrap: wrap;
		margin-top: auto;
		padding-top: 0.3rem;
	}
	.lib-actions > * {
		min-height: 44px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}
	.lib-actions .btn {
		text-decoration: none;
	}
	.lib-actions .danger {
		margin-left: auto;
		color: var(--danger);
	}
	.sim {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		flex-wrap: wrap;
		margin-top: 0.6rem;
	}
	.lib-project {
		display: grid;
		gap: 0.2rem;
	}
	.lib-project select {
		width: 100%;
	}
</style>
