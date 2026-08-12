/**
 * Running a translation across a whole screenplay.
 *
 * The job owns everything that is Cadence's responsibility rather than the
 * provider's: what order passages go in, which ones are duplicates, how much
 * work a failure costs, and what the writer is told while it runs.
 *
 * The shape that matters is the checkpoint. Work advances in batches, and after
 * each batch the job holds a plain, serialisable record of every passage
 * translated so far. A cancel, a failure, a closed laptop or a provider that
 * stops answering costs the current batch and nothing else, because the
 * checkpoint can start a new run where the last one stopped. That is what makes
 * a 150-page screenplay a reasonable thing to attempt.
 *
 * Nothing here writes to the document. The job produces translations; applying
 * them and creating the copy happens afterwards, and only if the job finished.
 * A screenplay is never left half-translated in place, because it is never
 * translated in place at all.
 */

import { needsReview, type RegisterReading } from './register';
import { segmentKey, type TranslationSegment } from './segments';
import type {
	TranslationJobSettings,
	TranslationProvider,
	TranslationRequest,
	TranslationResult
} from './provider';
import { TranslationMemory, type MemoryEntry } from './terminology';
import type { Glossary } from './terminology';

export type JobPhase =
	'idle' | 'preparing' | 'translating' | 'paused' | 'done' | 'cancelled' | 'failed';

export interface JobProgress {
	phase: JobPhase;
	/** Distinct passages translated, and how many there are in total. */
	done: number;
	total: number;
	/** Scene position, for a message the writer can place in the script. */
	scene: number;
	sceneCount: number;
	/** Preparation, e.g. a language pack downloading, in [0, 1]. */
	preparation: number;
	/** Set when the phase is `failed`. */
	error: string | null;
}

/** A passage the writer should look at, and why. */
export interface ReviewItem {
	key: string;
	source: string;
	target: string;
	speaker: string | null;
	/** Why it was flagged: the register found in the source. */
	reading: RegisterReading;
	/** The provider's confidence, where it reported one. */
	confidence?: number;
	alternate?: string;
}

/**
 * Everything a run needs to be resumed.
 *
 * Plain data on purpose: it survives a structured clone, so it can be written
 * to IndexedDB or held across a reload without anything being reconstructed.
 */
export interface TranslationCheckpoint {
	settings: TranslationJobSettings;
	providerId: string;
	/** Distinct source payloads already translated, keyed by kind. */
	memory: readonly MemoryEntry[];
	/** Segment keys already resolved, so a resume skips them. */
	completedKeys: readonly string[];
}

export interface JobOptions {
	segments: readonly TranslationSegment[];
	provider: TranslationProvider;
	settings: TranslationJobSettings;
	glossary: Glossary;
	/** Builds the contextual payload for a segment. */
	toRequest: (segment: TranslationSegment) => TranslationRequest;
	/** Register readings by segment key, for review flagging. */
	readings?: ReadonlyMap<string, RegisterReading>;
	/** Total scenes, so progress can be reported in the writer's terms. */
	sceneCount?: number;
	/** Scene ordinal by segment key. */
	sceneIndexByKey?: ReadonlyMap<string, number>;
	onProgress?: (progress: JobProgress) => void;
	/** Resume from a previous run rather than starting over. */
	checkpoint?: TranslationCheckpoint | null;
}

const IDLE: JobProgress = {
	phase: 'idle',
	done: 0,
	total: 0,
	scene: 0,
	sceneCount: 0,
	preparation: 0,
	error: null
};

export class TranslationJob {
	private readonly options: JobOptions;
	private readonly memory: TranslationMemory;
	private readonly completed = new Set<string>();
	private readonly translations = new Map<string, string>();
	private readonly results = new Map<string, TranslationResult>();

	private controller: AbortController | null = null;
	private pauseRequested = false;
	private progress: JobProgress = IDLE;

	constructor(options: JobOptions) {
		this.options = options;
		this.memory = options.checkpoint
			? TranslationMemory.from(options.checkpoint.memory)
			: new TranslationMemory();
		for (const key of options.checkpoint?.completedKeys ?? []) this.completed.add(key);

		// A resumed job rebuilds its output from the memory rather than asking the
		// provider again: the memory is keyed by payload and kind, which is exactly
		// what a segment resolves to.
		for (const segment of options.segments) {
			const remembered = this.memory.recall(segment.text, segment.kind);
			if (remembered !== undefined) this.translations.set(segmentKey(segment), remembered);
		}
	}

	get state(): JobProgress {
		return this.progress;
	}

	/** The translations so far, safe to read at any point. */
	get output(): ReadonlyMap<string, string> {
		return this.translations;
	}

	get checkpoint(): TranslationCheckpoint {
		return {
			settings: this.options.settings,
			providerId: this.options.provider.id,
			memory: this.memory.all(),
			completedKeys: [...this.completed]
		};
	}

	/**
	 * Passages worth a second look.
	 *
	 * Only genuinely ambiguous content, per the brief: a screenplay is mostly
	 * contractions, and a review list containing every one of them is a list
	 * nobody finishes. With a provider that cannot read context, the risky lines
	 * are flagged because that is the honest report - not because the translation
	 * is known to be wrong, but because nothing in the pipeline could have got it
	 * right.
	 */
	review(): ReviewItem[] {
		const contextual = this.options.provider.capabilities.context;
		const items: ReviewItem[] = [];
		const seen = new Set<string>();

		for (const segment of this.options.segments) {
			const key = segmentKey(segment);
			const target = this.translations.get(key);
			if (target === undefined || seen.has(segment.text)) continue;

			const reading = this.options.readings?.get(key);
			const result = this.results.get(key);
			const flagged = reading ? needsReview(reading, contextual ? 0.85 : 0.6) : false;
			const lowConfidence = result?.confidence !== undefined && result.confidence < 0.6;
			if (!flagged && !lowConfidence) continue;

			seen.add(segment.text);
			items.push({
				key,
				source: segment.text,
				target,
				speaker: this.options.toRequest(segment).speaker,
				reading: reading ?? { flags: [], risk: 0, matches: [] },
				confidence: result?.confidence,
				alternate: result?.alternate
			});
		}

		return items.sort((a, b) => b.reading.risk - a.reading.risk);
	}

	pause(): void {
		if (this.progress.phase === 'translating') this.pauseRequested = true;
	}

	cancel(): void {
		this.controller?.abort();
	}

	private emit(patch: Partial<JobProgress>): void {
		this.progress = { ...this.progress, ...patch };
		this.options.onProgress?.(this.progress);
	}

	/**
	 * Run, or resume.
	 *
	 * Returns when the work is finished, paused or cancelled; the phase says
	 * which. Calling it again after a pause continues from the checkpoint.
	 */
	async run(): Promise<JobProgress> {
		const { segments, provider, settings, glossary, toRequest } = this.options;

		// Distinct payloads, not occurrences: a screenplay repeats itself
		// constantly, and each distinct phrase should cost one call rather than one
		// per appearance. Kind is part of the identity so a word can differ between
		// a heading and a line of dialogue.
		const pending = new Map<string, TranslationSegment>();
		for (const segment of segments) {
			const identity = `${segment.kind} ${segment.text}`;
			if (this.memory.has(segment.text, segment.kind)) continue;
			if (!pending.has(identity)) pending.set(identity, segment);
		}

		const queue = [...pending.values()];
		const total = queue.length + this.memory.size;

		this.pauseRequested = false;
		this.controller = new AbortController();
		this.emit({
			phase: 'preparing',
			done: this.memory.size,
			total,
			sceneCount: this.options.sceneCount ?? 0,
			error: null
		});

		try {
			if (provider.prepare) {
				await provider.prepare(settings, (fraction) => this.emit({ preparation: fraction }));
			}
			this.emit({ phase: 'translating', preparation: 1 });

			const size = Math.max(1, provider.capabilities.batchSize);
			for (let start = 0; start < queue.length; start += size) {
				if (this.pauseRequested) {
					this.emit({ phase: 'paused' });
					return this.progress;
				}

				const batch = queue.slice(start, start + size);
				const requests = batch.map(toRequest);
				const results = await provider.translateBatch(requests, settings, this.controller.signal);

				// A provider that returns a short batch would show up downstream as
				// passages that silently kept their source text. Caught here instead.
				if (results.length !== requests.length) {
					throw new Error(
						`The translator returned ${results.length} of ${requests.length} passages.`
					);
				}

				const byKey = new Map(results.map((result) => [result.key, result]));
				for (const segment of batch) {
					const key = segmentKey(segment);
					const result = byKey.get(key);
					if (!result) throw new Error('The translator returned a passage that was not requested.');

					this.results.set(key, result);
					this.memory.remember({
						source: segment.text,
						target: result.text,
						kind: segment.kind,
						speaker: requests.find((request) => request.key === key)?.speaker ?? null,
						sceneId: null
					});
					glossary.choose(segment.text, result.text);
				}

				// Fan the batch's decisions out to every occurrence, including the
				// duplicates that were never queued.
				for (const segment of segments) {
					const remembered = this.memory.recall(segment.text, segment.kind);
					if (remembered === undefined) continue;
					const key = segmentKey(segment);
					this.translations.set(key, remembered);
					this.completed.add(key);
				}

				const scene = this.sceneAt(batch[batch.length - 1]);
				this.emit({ done: this.memory.size, total, scene });
			}

			this.emit({ phase: 'done', done: this.memory.size, total });
			return this.progress;
		} catch (cause) {
			const aborted = cause instanceof DOMException && cause.name === 'AbortError';
			this.emit({
				phase: aborted ? 'cancelled' : 'failed',
				error: aborted
					? null
					: cause instanceof Error && cause.message
						? cause.message
						: 'The screenplay could not be translated.'
			});
			return this.progress;
		} finally {
			this.controller = null;
		}
	}

	private sceneAt(segment: TranslationSegment | undefined): number {
		if (!segment) return this.progress.scene;
		return this.options.sceneIndexByKey?.get(segmentKey(segment)) ?? this.progress.scene;
	}
}
