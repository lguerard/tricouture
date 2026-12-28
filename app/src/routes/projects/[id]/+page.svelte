<script lang="ts">
	import { openAssistant } from '$lib/assistant/store.svelte';
	import { enhance } from '$app/forms';
	import { withFeedback } from '$lib/feedback';
	import { undoableDelete } from '$lib/undo';
	import { mediaUrl } from '$lib/media';
	import { statusLabel, STATUS_ORDER, pieceStatusLabel, PIECE_STATUS_ORDER } from '$lib/labels';
	import { formatDeadline } from '$lib/format';
	import { t } from '$lib/i18n';
	import { onMount } from 'svelte';
	import { formatElapsed, isKeyRow } from '$lib/counters';
	import { toasts } from '$lib/toast.svelte';
	let { data } = $props();
	const p = $derived(data.project);
	const locale = $derived(data.locale);
	// 'owner' | 'edit' | 'view' — a shared project is someone else's: only its
	// owner sees the sharing panel and the delete button.
	const access = $derived(data.access);
	const isOwner = $derived(access === 'owner');
	const readOnly = $derived(access === 'view');

	const savings = $derived(
		p.retailPriceCents != null ? (p.retailPriceCents - p.costCents) / 100 : null
	);

	// The running session's clock, ticking once a second.
	let now = $state(Date.now());
	onMount(() => {
		const id = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(id);
	});
	const session = $derived.by(() => {
		if (!p.sessionStartedAt) return null;
		const start = new Date(p.sessionStartedAt).getTime();
		const end = p.sessionPausedAt ? new Date(p.sessionPausedAt).getTime() : now;
		return {
			paused: !!p.sessionPausedAt,
			elapsed: formatElapsed(end - start - p.sessionPausedMs),
			rows: Math.max(0, p.currentRow - (p.sessionStartRow ?? p.currentRow))
		};
	});
	// After "finish": say what was logged.
	const sessionDone = () => async ({ result, update }: { result: { type: string; data?: Record<string, unknown> }; update: () => Promise<void> }) => {
		if (result.type === 'success' && result.data && 'minutes' in result.data) {
			const minutes = Number(result.data.minutes);
			toasts.push({
				kind: minutes ? 'success' : 'info',
				message: minutes
					? t(locale, 'session.saved', { rows: Number(result.data.rowsDone), minutes })
					: t(locale, 'session.tooShort')
			});
		}
		await update();
	};

	function fmtHours(h: number | null): string {
		if (h == null) return '—';
		if (h < 1) return t(locale, 'projects.detail.minutesShort', { n: Math.round(h * 60) });
		return t(locale, 'projects.detail.hoursShort', { n: h.toFixed(1) });
	}

	// Hands-free voice command: records ~3 s, transcribes, +1 if a keyword is recognized.
	let listening = $state(false);
	let voiceMsg = $state('');
	let incForm = $state<HTMLFormElement | null>(null);

	async function voiceCount() {
		voiceMsg = '';
		let stream: MediaStream;
		try {
			stream = await navigator.mediaDevices.getUserMedia({ audio: true });
		} catch {
			voiceMsg = t(locale, 'projects.detail.micDenied');
			return;
		}
		const rec = new MediaRecorder(stream);
		const chunks: Blob[] = [];
		rec.ondataavailable = (e) => chunks.push(e.data);
		rec.onstop = async () => {
			stream.getTracks().forEach((tr) => tr.stop());
			const blob = new Blob(chunks, { type: 'audio/webm' });
			const fd = new FormData();
			fd.append('file', blob, 'cmd.webm');
			try {
				const res = await fetch('/api/ai/transcribe', { method: 'POST', body: fd });
				const data = await res.json();
				if (!res.ok) {
					voiceMsg = data.error ?? t(locale, 'projects.detail.transcribeUnavailable');
					return;
				}
				const heard = (data.text ?? '').toLowerCase();
				voiceMsg = heard
					? t(locale, 'projects.detail.heardQuote', { text: heard })
					: t(locale, 'projects.detail.heardNothing');
				if (/suivant|plus un|rang|incr|\bun\b|\+/.test(heard)) incForm?.requestSubmit();
			} catch {
				voiceMsg = t(locale, 'projects.detail.networkError');
			}
		};
		listening = true;
		rec.start();
		setTimeout(() => {
			rec.stop();
			listening = false;
		}, 3000);
	}
</script>

<div class="container">
	<a href="/projects/board" class="muted">{t(locale, 'projects.detail.back')}</a>

	<header class="head">
		<h1>{p.title}</h1>
		{#if data.ai}
			<button type="button" class="ask-assistant" onclick={() => openAssistant({ kind: 'project', id: p.id, title: p.title, row: p.currentRow })}>
				🤖 {t(locale, 'chat.ask')}
			</button>
		{/if}
		{#if isOwner}
			<form
				method="POST"
				action="?/delete"
				onsubmit={(e) => {
					if (!confirm(t(locale, 'projects.detail.confirmDelete'))) e.preventDefault();
				}}
			>
				<button type="submit">{t(locale, 'projects.detail.delete')}</button>
			</form>
		{/if}
	</header>

	{#if !isOwner}
		<p class="shared-banner">
			{t(locale, 'projects.share.sharedWithMe')}{readOnly
				? ` — ${t(locale, 'projects.share.readOnly')}`
				: ''}
		</p>
	{/if}

	{#if data.pattern}
		<p class="muted">
			{t(locale, 'projects.detail.patternLabel')}
			<a href={`/patterns/${data.pattern.id}`}>{data.pattern.title}</a>
		</p>
	{/if}

	<div class="cols">
		<!-- Row counter (not for sewing: it moves forward piece by piece) -->
		{#if data.pattern?.craft !== 'couture'}
		<section class="card counter">
			<h2>{t(locale, 'projects.detail.counterTitle')}</h2>
			<div class="count-display">{p.currentRow}{p.totalRows ? ` / ${p.totalRows}` : ''}</div>
			<div class="bar"><div class="fill" style={`width:${p.progressPct}%`}></div></div>
			<div class="count-btns">
				<form method="POST" action="?/row" use:enhance={withFeedback()}>
					<input type="hidden" name="delta" value="-1" />
					<button type="submit" class="big">−</button>
				</form>
				<form method="POST" action="?/row" use:enhance={withFeedback()} bind:this={incForm}>
					<input type="hidden" name="delta" value="1" />
					<button type="submit" class="big btn-primary">{t(locale, 'projects.detail.addRow')}</button>
				</form>
			</div>
			<div class="count-extra">
				<button class="voice" class:on={listening} onclick={voiceCount} disabled={listening}>
					{listening ? t(locale, 'projects.detail.micListening') : t(locale, 'projects.detail.micStart')}
				</button>
				{#if !readOnly}<a class="focus-link" href={`/projects/${p.id}/focus`}>⛶ {t(locale, 'focus.title')}</a>{/if}
				{#if data.pdfs.length}<a class="focus-link" href={`/projects/${p.id}/atelier`}>📖 {t(locale, 'workshop.open')}</a>{/if}
			</div>

			<!-- Secondary counters -->
			<div class="counters">
				<h3>{t(locale, 'counters.title')}</h3>
				{#if data.counters.length}
					<ul>
						{#each data.counters as c (c.id)}
							{@const key = isKeyRow(c.value, c.every)}
							<li class:key>
								<span class="c-label">
									{c.label}
									{#if c.linked}<span class="badge">{t(locale, 'counters.linkedBadge')}</span>{/if}
								</span>
								<strong class="c-value">{c.every ? t(locale, 'counters.of', { n: c.value, every: c.every }) : c.value}</strong>
								{#if key}<span class="c-key" role="status">{t(locale, 'counters.keyRow')}</span>{/if}
								{#if !readOnly}
									<span class="c-btns">
										<form method="POST" action="?/stepCounter" use:enhance={withFeedback()}>
											<input type="hidden" name="counterId" value={c.id} /><input type="hidden" name="delta" value="-1" />
											<button type="submit" aria-label="−1">−</button>
										</form>
										<form method="POST" action="?/stepCounter" use:enhance={withFeedback()}>
											<input type="hidden" name="counterId" value={c.id} /><input type="hidden" name="delta" value="1" />
											<button type="submit" aria-label="+1">+</button>
										</form>
										<form method="POST" action="?/stepCounter" use:enhance={withFeedback()}>
											<input type="hidden" name="counterId" value={c.id} /><input type="hidden" name="reset" value="1" />
											<button type="submit" title={t(locale, 'counters.reset')} aria-label={t(locale, 'counters.reset')}>↺</button>
										</form>
										<form method="POST" action="?/deleteCounter" use:enhance={withFeedback()}>
											<input type="hidden" name="counterId" value={c.id} />
											<button type="submit" title={t(locale, 'counters.delete', { label: c.label })} aria-label={t(locale, 'counters.delete', { label: c.label })}>×</button>
										</form>
									</span>
								{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<p class="muted small">{t(locale, 'counters.help')}</p>
				{/if}
				{#if !readOnly}
					<details class="add-counter">
						<summary>{t(locale, 'counters.add')}</summary>
						<form method="POST" action="?/addCounter" use:enhance={withFeedback({ success: 'toast.saved' })}>
							<label>{t(locale, 'counters.label')} <input name="label" required maxlength="120" placeholder={t(locale, 'counters.labelPh')} /></label>
							<label>{t(locale, 'counters.every')} <input name="every" type="number" min="2" max="999" placeholder={t(locale, 'counters.everyPh')} /></label>
							<label class="check"><input type="checkbox" name="linked" checked /> {t(locale, 'counters.linked')}</label>
							<button type="submit" class="btn-primary">{t(locale, 'counters.add')}</button>
						</form>
					</details>
				{/if}
			</div>
			{#if voiceMsg}<div class="muted small">{voiceMsg}</div>{/if}
			<span class="muted small">{t(locale, 'projects.detail.percentDone', { n: p.progressPct })}</span>
		</section>
		{/if}

		<!-- Pace & deadline prediction -->
		<section class="card">
			<h2>{t(locale, 'projects.detail.paceTitle')}</h2>
			<dl>
				<dt>{t(locale, 'projects.detail.speed')}</dt>
				<dd>
					{data.rowsPerHour
						? t(locale, 'projects.detail.rowsPerHour', { n: data.rowsPerHour.toFixed(1) })
						: t(locale, 'projects.detail.noDataYet')}
				</dd>
				<dt>{t(locale, 'projects.detail.rowsRemaining')}</dt><dd>{data.remaining ?? '—'}</dd>
				<dt>{t(locale, 'projects.detail.timeRemaining')}</dt><dd>{fmtHours(data.hoursLeft)}</dd>
				<dt>{t(locale, 'projects.detail.timeSpent')}</dt>
				<dd>
					{t(locale, 'projects.detail.timeSpentValue', {
						h: Math.floor(p.timeSpentMinutes / 60),
						m: p.timeSpentMinutes % 60
					})}
				</dd>
				{#if p.deadline}<dt>{t(locale, 'projects.detail.deadline')}</dt><dd>{formatDeadline(locale, p.deadline)}</dd>{/if}
			</dl>
			{#if !readOnly}
				<div class="session" class:running={!!session}>
					<h3>{t(locale, 'session.title')}</h3>
					{#if session}
						<p class="clock" aria-live="off">
							<strong>{session.elapsed}</strong>
							<span class="muted small">{session.paused ? t(locale, 'session.paused') + ' · ' : ''}{t(locale, 'session.rows', { n: session.rows })}</span>
						</p>
						<div class="session-btns">
							<form method="POST" action="?/session" use:enhance={withFeedback()}>
								<input type="hidden" name="do" value="pause" />
								<button type="submit">{session.paused ? t(locale, 'session.resume') : t(locale, 'session.pause')}</button>
							</form>
							<form method="POST" action="?/session" use:enhance={withFeedback({ inner: sessionDone })}>
								<input type="hidden" name="do" value="finish" />
								<button type="submit" class="btn-primary">{t(locale, 'session.finish')}</button>
							</form>
							<form method="POST" action="?/session" use:enhance={withFeedback()}>
								<input type="hidden" name="do" value="cancel" />
								<button type="submit" class="link">{t(locale, 'session.cancel')}</button>
							</form>
						</div>
					{:else}
						<p class="muted small">{t(locale, 'session.help')}</p>
						<form method="POST" action="?/session" use:enhance={withFeedback()}>
							<input type="hidden" name="do" value="start" />
							<button type="submit" class="btn-primary">▶ {t(locale, 'session.start')}</button>
						</form>
					{/if}
				</div>
			{/if}
			<form
				method="POST"
				action="?/logPace"
				use:enhance={withFeedback({ success: 'toast.saved', inner: () => async ({ update }) => update({ reset: true }) })}
				class="pace"
			>
				<input
					name="rowsDone"
					type="number"
					placeholder={t(locale, 'projects.detail.rowsDonePlaceholder')}
					min="1"
					required
				/>
				<input
					name="minutes"
					type="number"
					placeholder={t(locale, 'projects.detail.minutesPlaceholder')}
					min="1"
					required
				/>
				<button type="submit">{t(locale, 'projects.detail.logSession')}</button>
			</form>
		</section>

		{#if data.patches.length}
			<section class="card patches">
				<h2>{t(locale, 'embroidery.forProject')}</h2>
				<div class="patch-row">
					{#each data.patches as d (d.id)}
						<a href={d.source === 'import' ? '/embroidery' : `/embroidery?edit=${d.id}`} class="patch">
							<img src={mediaUrl(d.previewPath, 200)} alt="" loading="lazy" />
							<span>{d.title}</span>
						</a>
					{/each}
				</div>
			</section>
		{/if}

		<!-- Pieces (from the linked pattern, per-project progress) -->
		{#if data.pattern && data.pieces.length > 0}
			<section class="card pieces">
				<h2>{t(locale, 'projects.detail.piecesTitle')}</h2>
				<ul class="piece-checklist">
					{#each data.pieces as piece}
						<li class="piece-row">
							{#if data.pattern.craft === 'couture'}
								<span class:done={piece.status === 'fini'}>
									{piece.name}{#if piece.quantity}<span class="muted small"> ×{piece.quantity}</span>{/if}
								</span>
								<form method="POST" action="?/setPieceStatus" use:enhance={withFeedback()}>
									<input type="hidden" name="pieceId" value={piece.id} />
									<select
										name="status"
										disabled={readOnly}
										onchange={(e) => e.currentTarget.form?.requestSubmit()}
									>
										{#each PIECE_STATUS_ORDER as s}
											<option value={s} selected={(piece.status ?? 'a_couper') === s}>{pieceStatusLabel(locale, s)}</option>
										{/each}
									</select>
								</form>
							{:else if piece.totalRows}
								<span class:done={piece.completed}>{piece.name}</span>
								<div class="piece-rows">
									<form method="POST" action="?/setPieceRow" use:enhance={withFeedback()}>
										<input type="hidden" name="pieceId" value={piece.id} />
										<input type="hidden" name="delta" value="-1" />
										<button type="submit" disabled={readOnly}>−</button>
									</form>
									<span class="muted small">{piece.currentRow} / {piece.totalRows}</span>
									<form method="POST" action="?/setPieceRow" use:enhance={withFeedback()}>
										<input type="hidden" name="pieceId" value={piece.id} />
										<input type="hidden" name="delta" value="1" />
										<button type="submit" disabled={readOnly}>+</button>
									</form>
								</div>
							{:else}
								<form method="POST" action="?/togglePiece" use:enhance={withFeedback()}>
									<input type="hidden" name="pieceId" value={piece.id} />
									<input type="hidden" name="completed" value={(!piece.completed).toString()} />
									<label>
										<input
											type="checkbox"
											checked={piece.completed}
											disabled={readOnly}
											onchange={(e) => e.currentTarget.form?.requestSubmit()}
										/>
										<span class:done={piece.completed}>{piece.name}</span>
									</label>
								</form>
								<form method="POST" action="?/setPieceTotalRows" use:enhance={withFeedback()} class="piece-target">
									<input type="hidden" name="pieceId" value={piece.id} />
									<input
										name="totalRows"
										type="number"
										min="1"
										placeholder={t(locale, 'projects.detail.pieceRowsPlaceholder')}
										disabled={readOnly}
										onchange={(e) => e.currentTarget.form?.requestSubmit()}
									/>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
				<span class="muted small">
					{t(locale, 'projects.detail.piecesDone', {
						done: data.pieces.filter((x) => x.completed).length,
						total: data.pieces.length
					})}
				</span>
			</section>
		{/if}

		<!-- Details / editing -->
		<section class="card detail">
			<h2>{t(locale, 'projects.detail.detailsTitle')}</h2>
			<form method="POST" action="?/update" use:enhance={withFeedback({ success: 'toast.saved' })}>
				<div class="two">
					<div class="field">
						<label for="status">{t(locale, 'projects.detail.column')}</label>
						<select id="status" name="status">
							{#each STATUS_ORDER as s}<option value={s} selected={p.status === s}>{statusLabel(locale, s)}</option>{/each}
						</select>
					</div>
					<div class="field">
						<label for="progressPct">{t(locale, 'projects.detail.progress')}</label>
						<input id="progressPct" name="progressPct" type="number" min="0" max="100" value={p.progressPct} />
					</div>
				</div>
				<div class="two">
					<div class="field">
						<label for="totalRows">{t(locale, 'projects.detail.totalRows')}</label>
						<input id="totalRows" name="totalRows" type="number" min="0" value={p.totalRows ?? ''} />
					</div>
					<div class="field">
						<label for="deadline">{t(locale, 'projects.detail.deadline')}</label>
						<input id="deadline" name="deadline" type="date" value={p.deadline ?? ''} />
					</div>
				</div>
				<div class="two">
					<div class="field">
						<label for="cost">{t(locale, 'projects.detail.cost')}</label>
						<input id="cost" name="cost" type="number" step="0.01" value={(p.costCents / 100).toFixed(2)} />
					</div>
					<div class="field">
						<label for="retail">{t(locale, 'projects.detail.retail')}</label>
						<input
							id="retail"
							name="retail"
							type="number"
							step="0.01"
							value={p.retailPriceCents != null ? (p.retailPriceCents / 100).toFixed(2) : ''}
						/>
					</div>
				</div>
				{#if savings != null}
					<p class="savings">{t(locale, 'projects.detail.savingsLabel')} <strong>{savings.toFixed(2)} €</strong></p>
				{/if}
				<div class="field">
					<label for="location">{t(locale, 'projects.detail.location')}</label>
					<input id="location" name="location" value={p.location ?? ''} />
				</div>
				<div class="field">
					<label for="notes">{t(locale, 'projects.detail.notes')}</label>
					<textarea id="notes" name="notes" rows="3">{p.notes ?? ''}</textarea>
				</div>
				<div class="field">
					<label for="care">{t(locale, 'label.care')}</label>
					<textarea id="care" name="careInstructions" rows="2" placeholder={t(locale, 'label.carePh')}>{p.careInstructions ?? ''}</textarea>
					<a class="muted small" href={`/projects/${p.id}/etiquette`}>🏷️ {t(locale, 'label.open')}</a>
				</div>
				<input type="hidden" name="timeSpentMinutes" value={p.timeSpentMinutes} />
				<button class="btn-primary" type="submit">{t(locale, 'projects.detail.save')}</button>
			</form>
		</section>

		<!-- Materials used: logging consumption here deducts from the real stash. -->
		<section class="card detail materials">
			<h2>{t(locale, 'projects.detail.materialsTitle')}</h2>
			<p class="muted small">{t(locale, 'projects.detail.materialsHint')}</p>
			<div class="mat-cols">
				<div class="mat-col">
					<h3>{t(locale, 'projects.detail.yarnSectionTitle')}</h3>
					{#if data.usedYarns.length === 0}
						<p class="muted small">{t(locale, 'projects.detail.noYarnUsed')}</p>
					{:else}
						<ul class="used-list">
							{#each data.usedYarns as u}
								<li>
									<span>
										{[u.brand, u.name, u.colorway].filter(Boolean).join(' ') || t(locale, 'projects.detail.deletedYarn')}
										— {t(locale, 'projects.detail.skeinsAmount', { n: u.skeinsUsed })}
									</span>
									<form method="POST" action="?/undoYarnUse" use:enhance={withFeedback()}>
										<input type="hidden" name="id" value={u.id} />
										<button type="submit" class="undo" title={t(locale, 'projects.detail.undoUse')}>↩</button>
									</form>
								</li>
							{/each}
						</ul>
					{/if}
					{#if data.yarnStash.length === 0}
						<p class="muted small">
							{t(locale, 'projects.detail.noYarnsInStash')} <a href="/stash">{t(locale, 'projects.detail.goToStash')}</a>
						</p>
					{:else}
						<form method="POST" action="?/useYarn" use:enhance={withFeedback({ success: 'toast.saved', inner: () => async ({ update }) => update({ reset: true }) })} class="use-form">
							<select name="yarnId" required>
								<option value="">{t(locale, 'projects.detail.selectYarn')}</option>
								{#each data.yarnStash as y}
									<option value={y.id}>
										{[y.brand, y.name, y.colorway].filter(Boolean).join(' ')} ({t(locale, 'projects.detail.stashRemainingSkeins', { n: y.skeins })})
									</option>
								{/each}
							</select>
							<input name="skeinsUsed" type="number" min="0" step="0.1" placeholder={t(locale, 'projects.detail.skeinsUsedPlaceholder')} required />
							<button type="submit">{t(locale, 'projects.detail.useMaterial')}</button>
						</form>
					{/if}
				</div>

				<div class="mat-col">
					<h3>{t(locale, 'projects.detail.fabricSectionTitle')}</h3>
					{#if data.usedFabrics.length === 0}
						<p class="muted small">{t(locale, 'projects.detail.noFabricUsed')}</p>
					{:else}
						<ul class="used-list">
							{#each data.usedFabrics as u}
								<li>
									<span>
										{[u.name, u.fabricType].filter(Boolean).join(' ') || t(locale, 'projects.detail.deletedFabric')}
										— {t(locale, 'projects.detail.lengthAmount', { n: u.lengthUsedCm })}
									</span>
									<form method="POST" action="?/undoFabricUse" use:enhance={withFeedback()}>
										<input type="hidden" name="id" value={u.id} />
										<button type="submit" class="undo" title={t(locale, 'projects.detail.undoUse')}>↩</button>
									</form>
								</li>
							{/each}
						</ul>
					{/if}
					{#if data.fabricStash.length === 0}
						<p class="muted small">
							{t(locale, 'projects.detail.noFabricsInStash')} <a href="/stash">{t(locale, 'projects.detail.goToStash')}</a>
						</p>
					{:else}
						<form method="POST" action="?/useFabric" use:enhance={withFeedback({ success: 'toast.saved', inner: () => async ({ update }) => update({ reset: true }) })} class="use-form">
							<select name="fabricId" required>
								<option value="">{t(locale, 'projects.detail.selectFabric')}</option>
								{#each data.fabricStash as f}
									<option value={f.id}>
										{[f.name, f.fabricType].filter(Boolean).join(' ')} ({t(locale, 'projects.detail.stashRemainingCm', { n: f.lengthCm ?? 0 })})
									</option>
								{/each}
							</select>
							<input name="lengthUsedCm" type="number" min="0" step="1" placeholder={t(locale, 'projects.detail.lengthUsedPlaceholder')} required />
							<button type="submit">{t(locale, 'projects.detail.useMaterial')}</button>
						</form>
					{/if}
				</div>
			</div>
		</section>

		<!-- Progress / finished-object photos (also feed the gallery once finished). -->
		<section class="card detail photos">
			<h2>{t(locale, 'projects.photos.title')}</h2>
			{#if data.photos.length === 0}
				<p class="muted small">{t(locale, 'projects.photos.empty')}</p>
			{:else}
				<ul class="photo-grid">
					{#each data.photos as ph (ph.id)}
						<li data-undo-item>
							<a href={mediaUrl(ph.storedPath)} target="_blank" rel="noopener">
								<img src={mediaUrl(ph.storedPath, 400)} alt={ph.caption ?? p.title} loading="lazy" />
							</a>
							{#if ph.caption}<span class="small muted">{ph.caption}</span>{/if}
							{#if !readOnly}
								<form method="POST" action="?/deletePhoto" use:enhance={undoableDelete()}>
									<input type="hidden" name="photoId" value={ph.id} />
									<button type="submit" class="photo-del" aria-label={t(locale, 'projects.photos.delete')}>✕</button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if !readOnly}
				<form
					class="photo-form"
					method="POST"
					action="?/addPhoto"
					enctype="multipart/form-data"
					use:enhance={withFeedback({
						success: 'projects.photos.added',
						inner: () => async ({ update }) => update({ reset: true })
					})}
				>
					<input name="photos" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple required />
					<input name="caption" maxlength="255" placeholder={t(locale, 'projects.photos.captionPlaceholder')} />
					<button type="submit">{t(locale, 'projects.photos.add')}</button>
				</form>
				{#if p.status === 'fini'}
					<p class="muted small">{t(locale, 'projects.photos.galleryHint')}</p>
				{/if}
			{/if}
		</section>

	{#if isOwner}
		<section class="card detail share">
			<h2>{t(locale, 'projects.share.title')}</h2>

			{#if data.sharedWith.length === 0}
				<p class="muted">{t(locale, 'projects.share.none')}</p>
			{:else}
				<ul class="share-list">
					{#each data.sharedWith as s (s.userId)}
						<li>
							<span>
								{s.displayName}
								<span class="muted small">{s.email}</span>
							</span>
							<span class="small">
								{s.role === 'edit'
									? t(locale, 'projects.share.roleEdit')
									: t(locale, 'projects.share.roleView')}
							</span>
							<form method="POST" action="?/unshare" use:enhance={withFeedback()}>
								<input type="hidden" name="userId" value={s.userId} />
								<button type="submit">{t(locale, 'projects.share.revoke')}</button>
							</form>
						</li>
					{/each}
				</ul>
			{/if}

			{#if data.people.length === 0}
				<p class="muted small">{t(locale, 'projects.share.noAccounts')}</p>
			{:else}
				<form
					method="POST"
					action="?/share"
					use:enhance={withFeedback({ inner: () => async ({ update }) => update({ reset: true }) })}
					class="share-form"
				>
					<label>
						{t(locale, 'projects.share.with')}
						<select name="userId" required>
							{#each data.people as u (u.id)}
								<option value={u.id}>{u.displayName} — {u.email}</option>
							{/each}
						</select>
					</label>
					<label>
						{t(locale, 'projects.share.role')}
						<select name="role">
							<option value="view">{t(locale, 'projects.share.roleView')}</option>
							<option value="edit">{t(locale, 'projects.share.roleEdit')}</option>
						</select>
					</label>
					<button type="submit">{t(locale, 'projects.share.submit')}</button>
				</form>
			{/if}
		</section>
	{/if}
	</div>
</div>

<style>
	.ask-assistant {
		margin-left: auto;
	}
	.photo-grid {
		list-style: none;
		padding: 0;
		margin: 0 0 0.8rem;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: 0.6rem;
	}
	.photo-grid li {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.photo-grid img {
		width: 100%;
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: var(--radius);
		display: block;
	}
	.photo-del {
		position: absolute;
		top: 0.3rem;
		right: 0.3rem;
		padding: 0.1rem 0.45rem;
		font-size: 13px;
		opacity: 0.85;
	}
	.photo-form {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}
	.photo-form input[type='file'] {
		flex: 1 1 14rem;
	}
	.photo-form input[name='caption'] {
		flex: 1 1 10rem;
		width: auto;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.cols {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1.2rem;
		margin-top: 1rem;
	}
	.detail {
		grid-column: 1 / -1;
	}
	.piece-checklist {
		list-style: none;
		margin: 0.6rem 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.piece-checklist label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		cursor: pointer;
	}
	.piece-checklist .done {
		text-decoration: line-through;
		color: var(--muted);
	}
	.piece-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.piece-row select {
		width: auto;
	}
	.piece-rows {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.piece-rows button {
		padding: 0.1rem 0.6rem;
		line-height: 1.4;
	}
	.piece-target input {
		width: 4.5rem;
	}
	.counter {
		text-align: center;
	}
	.count-display {
		font: 400 48px/56px var(--display);
		color: var(--accent);
		margin: 8px 0;
	}
	.count-btns {
		display: flex;
		gap: 0.6rem;
		justify-content: center;
		margin: 0.6rem 0;
	}
	.big {
		font-size: 1.3rem;
		padding: 0.6rem 1.4rem;
	}
	.voice {
		margin: 0.4rem auto;
		display: block;
	}
	.voice.on {
		background: var(--danger);
		color: #fff;
		border-color: var(--danger);
	}
	.bar {
		height: 8px;
		background: var(--accent-soft);
		border-radius: 999px;
		overflow: hidden;
	}
	.fill {
		height: 100%;
		background: var(--accent);
	}
	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.3rem 0.8rem;
	}
	dt {
		color: var(--muted);
		font-size: 0.85rem;
	}
	dd {
		margin: 0;
	}
	.pace {
		display: flex;
		gap: 0.4rem;
		margin-top: 0.8rem;
		flex-wrap: wrap;
	}
	.pace input {
		width: auto;
		flex: 1;
		min-width: 100px;
	}
	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.8rem;
	}
	.materials {
		margin-top: 1.2rem;
	}
	.mat-cols {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1.2rem;
		margin-top: 0.6rem;
	}
	.mat-col h3 {
		font-size: 0.95rem;
		margin: 0 0 0.4rem;
	}
	.used-list {
		list-style: none;
		margin: 0 0 0.6rem;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.used-list li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		background: var(--accent-soft);
		border-radius: var(--radius);
		padding: 0.35rem 0.6rem;
		font-size: 0.85rem;
	}
	.used-list .undo {
		background: none;
		border: none;
		cursor: pointer;
		font-size: 1rem;
		padding: 0 0.2rem;
	}
	.use-form {
		display: flex;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	.use-form select {
		flex: 2;
		min-width: 160px;
	}
	.use-form input {
		flex: 1;
		min-width: 90px;
		width: auto;
	}
	@media (max-width: 720px) {
		.mat-cols {
			grid-template-columns: 1fr;
		}
	}
	.savings {
		background: var(--ok-soft);
		color: var(--ok);
		padding: 0.5rem 0.7rem;
		border-radius: var(--radius);
	}
	.small {
		font-size: 0.82rem;
	}
	@media (max-width: 960px) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	.shared-banner {
		background: var(--info-soft);
		border-radius: var(--radius);
		padding: 0.5rem 0.7rem;
		font-size: 0.9rem;
	}
	.share-list {
		list-style: none;
		padding: 0;
		margin: 0 0 0.8rem;
		display: grid;
		gap: 0.4rem;
	}
	.share-list li {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		justify-content: space-between;
		flex-wrap: wrap;
	}
	.share-form {
		display: flex;
		gap: 0.6rem;
		align-items: flex-end;
		flex-wrap: wrap;
	}
	.count-extra {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}
	.focus-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 1rem;
		border-radius: 999px;
		border: 1px solid var(--hair);
		font-weight: 600;
		text-decoration: none;
	}
	.counters,
	.session {
		margin-top: 1rem;
		display: grid;
		gap: 0.5rem;
	}
	.counters h3,
	.session h3 {
		margin: 0;
		font-size: 1rem;
	}
	.counters ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.4rem;
	}
	.counters li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.7rem;
		border-radius: 12px;
		background: var(--fill);
	}
	.counters li.key {
		background: color-mix(in srgb, var(--gold2, #e8a552) 30%, transparent);
		outline: 2px solid color-mix(in srgb, var(--gold2, #e8a552) 70%, transparent);
	}
	.c-label {
		flex: 1;
		font-weight: 600;
	}
	.c-value {
		font-variant-numeric: tabular-nums;
	}
	.c-key {
		font-weight: 700;
	}
	.c-btns {
		display: flex;
		gap: 0.25rem;
	}
	.c-btns button {
		min-width: 40px;
		min-height: 40px;
		padding: 0;
	}
	.badge {
		font-size: 0.75rem;
		font-weight: 600;
		padding: 0.05rem 0.45rem;
		border-radius: 999px;
		background: var(--accent-soft);
		margin-left: 0.3rem;
	}
	.add-counter form {
		display: grid;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}
	.session .clock {
		margin: 0;
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		flex-wrap: wrap;
	}
	.session .clock strong {
		font-family: var(--display);
		font-weight: 400;
		font-size: 2.2rem;
		font-variant-numeric: tabular-nums;
	}
	.session-btns {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.session-btns .link {
		background: none;
		border: none;
		text-decoration: underline;
	}
	.patch-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.8rem;
	}
	.patch {
		display: grid;
		gap: 0.3rem;
		width: 7rem;
		text-decoration: none;
		font-size: 0.85rem;
	}
	.patch img {
		width: 7rem;
		height: 7rem;
		object-fit: contain;
		border-radius: 12px;
		background: var(--fill);
	}
</style>
