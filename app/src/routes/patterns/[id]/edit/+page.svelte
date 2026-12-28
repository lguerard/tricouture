<script lang="ts">
	import { YARN_WEIGHTS } from '$lib/labels';
	import { enhance } from '$app/forms';
	import { withFeedback } from '$lib/feedback';
	import { craftLabel, CRAFTS, difficultyLabel } from '$lib/labels';
	import { t } from '$lib/i18n';
	let { data, form } = $props();
	const locale = $derived(data.locale);
	const p = $derived(data.pattern);
	const DIFFICULTY_LEVELS = [1, 2, 3, 4, 5];
	let submitting = $state(false);
</script>

<div class="container narrow">
	<a href={`/patterns/${p.id}`} class="muted">{t(locale, 'patterns.edit.back')}</a>
	<h1>{t(locale, 'patterns.edit.title')}</h1>

	<form
		method="POST"
		enctype="multipart/form-data"
		use:enhance={withFeedback({ success: 'toast.saved', inner: () => {
			submitting = true;
			return async ({ update }) => {
				await update();
				submitting = false;
			};
		} })}
	>
		<div class="field">
			<label for="title">{t(locale, 'patterns.new.titleLabel')}</label>
			<input id="title" name="title" required value={p.title} />
		</div>

		<div class="two">
			<div class="field">
				<label for="craft">{t(locale, 'patterns.new.typeLabel')}</label>
				<select id="craft" name="craft" required value={p.craft}>
					{#each CRAFTS as c}<option value={c}>{craftLabel(locale, c)}</option>{/each}
				</select>
			</div>
			<div class="field">
				<label for="garmentType">{t(locale, 'patterns.new.garmentTypeLabel')}</label>
				<input id="garmentType" name="garmentType" placeholder={t(locale, 'patterns.new.garmentTypePlaceholder')} value={p.garmentType ?? ''} />
			</div>
		</div>

		<div class="two">
			<div class="field">
				<label for="designer">{t(locale, 'patterns.new.designerLabel')}</label>
				<input id="designer" name="designer" value={p.designer ?? ''} />
			</div>
			<div class="field">
				<label for="source">{t(locale, 'patterns.new.sourceLabel')}</label>
				<input id="source" name="source" placeholder={t(locale, 'patterns.new.sourcePlaceholder')} value={p.source ?? ''} />
			</div>
		</div>

		<div class="two">
			<div class="field">
				<label for="difficulty">{t(locale, 'patterns.new.difficultyLabel')}</label>
				<select id="difficulty" name="difficulty" value={p.difficulty ?? ''}>
					<option value="">—</option>
					{#each DIFFICULTY_LEVELS as lvl}<option value={lvl}>{difficultyLabel(locale, lvl)}</option>{/each}
				</select>
			</div>
			<div class="field">
				<label for="language">{t(locale, 'patterns.new.languageLabel')}</label>
				<input id="language" name="language" placeholder={t(locale, 'patterns.new.languagePlaceholder')} value={p.language ?? ''} />
			</div>
		</div>

		<div class="two">
			<div class="field">
				<label for="sizes">{t(locale, 'patterns.new.sizesLabel')}</label>
				<input id="sizes" name="sizes" placeholder={t(locale, 'patterns.new.sizesPlaceholder')} value={p.sizes ?? ''} />
			</div>
			<div class="field">
				<label for="yardageRequired">{t(locale, 'patterns.new.yardageLabel')}</label>
				<input id="yardageRequired" name="yardageRequired" type="number" min="0" value={p.yardageRequired ?? ''} />
			</div>
		</div>

		<div class="two">
			<div class="field">
				<label for="gaugeStitches">{t(locale, 'patterns.new.gaugeStitchesLabel')}</label>
				<input id="gaugeStitches" name="gaugeStitches" type="number" min="0" value={p.gaugeStitches ?? ''} />
			</div>
			<div class="field">
				<label for="gaugeRows">{t(locale, 'patterns.new.gaugeRowsLabel')}</label>
				<input id="gaugeRows" name="gaugeRows" type="number" min="0" value={p.gaugeRows ?? ''} />
			</div>
		</div>

		<div class="field">
			<label for="yarnWeight">{t(locale, 'patterns.yarnWeight')}</label>
			<select id="yarnWeight" name="yarnWeight" value={p.yarnWeight ?? ''}>
				<option value="">{t(locale, 'patterns.yarnWeightAuto')}</option>
				{#each YARN_WEIGHTS as w}<option value={w}>{w}</option>{/each}
			</select>
		</div>

		<div class="field">
			<label for="tags">{t(locale, 'patterns.new.tagsLabel')}</label>
			<input id="tags" name="tags" placeholder={t(locale, 'patterns.new.tagsPlaceholder')} value={(p.tags ?? []).join(', ')} />
		</div>

		<div class="field">
			<label for="notes">{t(locale, 'patterns.new.notesLabel')}</label>
			<textarea id="notes" name="notes" rows="3">{p.notes ?? ''}</textarea>
		</div>

		<div class="field">
			<label for="files">{t(locale, 'patterns.edit.addFilesLabel')}</label>
			<input id="files" name="files" type="file" multiple accept=".pdf,image/*" />
			<span class="muted small">{t(locale, 'patterns.edit.addFilesHint')}</span>
		</div>

		{#if form?.error}<p class="error">{form.error}</p>{/if}

		<button class="btn-primary" type="submit" disabled={submitting}>
			{submitting ? t(locale, 'patterns.new.submitting') : t(locale, 'patterns.edit.submit')}
		</button>
	</form>
</div>

<style>
	.narrow {
		max-width: 680px;
	}
	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.8rem;
	}
	.small {
		font-size: 13px;
	}
	@media (max-width: 560px) {
		.two {
			grid-template-columns: 1fr;
		}
	}
</style>
