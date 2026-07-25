<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends HTMLInputAttributes {
		label: string;
		/** Visually hide the label while keeping it available to assistive tech. */
		hideLabel?: boolean;
		/** Error message; also flags the field as invalid. */
		error?: string;
		/** Optional leading adornment, e.g. a search icon. */
		leading?: Snippet;
		value?: string;
	}

	let {
		label,
		hideLabel = false,
		error,
		leading,
		id,
		disabled,
		value = $bindable(''),
		class: className,
		...rest
	}: Props = $props();

	const uid = $props.id();
	const inputId = $derived(id ?? `input-${uid}`);
	const errorId = $derived(`${inputId}-error`);
</script>

<div class={['field', className]}>
	<label class={['field__label', hideLabel && 'sr-only']} for={inputId}>{label}</label>
	<div class={['field__control', error && 'field__control--error', disabled && 'is-disabled']}>
		{#if leading}
			<span class="field__leading" aria-hidden="true">{@render leading()}</span>
		{/if}
		<input
			id={inputId}
			class="field__input"
			{disabled}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? errorId : undefined}
			bind:value
			{...rest}
		/>
	</div>
	{#if error}
		<p id={errorId} class="field__error">{error}</p>
	{/if}
</div>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.field__label {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--color-text-secondary);
	}

	.field__control {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		height: 38px;
		padding: 0 var(--space-3);
		background: var(--color-surface-1);
		border: 1px solid var(--color-border-default);
		border-radius: var(--radius-md);
		transition:
			border-color 0.15s ease,
			box-shadow 0.15s ease;
	}

	.field__control:focus-within {
		border-color: var(--color-accent);
		box-shadow: var(--shadow-focus);
	}

	.field__control--error {
		border-color: var(--color-danger);
	}

	.field__control--error:focus-within {
		border-color: var(--color-danger);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-danger) 20%, transparent);
	}

	.field__control.is-disabled {
		opacity: 0.5;
	}

	.field__leading {
		display: inline-flex;
		color: var(--color-text-muted);
	}

	.field__input {
		flex: 1;
		min-width: 0;
		height: 100%;
		color: var(--color-text-primary);
		background: transparent;
	}

	.field__input::placeholder {
		color: var(--color-text-muted);
	}

	.field__input:disabled {
		cursor: not-allowed;
	}

	.field__error {
		font-size: 0.75rem;
		color: var(--color-danger);
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}
</style>
