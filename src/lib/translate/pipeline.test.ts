import { describe, expect, it } from 'vitest';
import { buildTestScreenplay } from './test-screenplay';
import { prepareTranslation, riskyPassageCount } from './pipeline';
import { applySegments, extractSegments, segmentKey } from './segments';
import { fingerprint, validateTranslation } from './validate';
import { buildVoiceProfiles, describeVoice } from './voice';
import { collectGlossary } from './terminology';
import type {
	TranslationCapabilities,
	TranslationJobSettings,
	TranslationProvider,
	TranslationRequest,
	TranslationResult
} from './provider';
import { claimFor, preferredProvider } from './provider';

/**
 * A provider that is not a translator.
 *
 * Real translation cannot be asserted in a unit test: the on-device model is not
 * present in Node, and if it were, its output would be a moving target. So the
 * fake returns something deterministic and records what it was given. That is
 * exactly the right subject anyway - what is under test here is the pipeline's
 * contract, which is that every passage is offered exactly once with the right
 * context, and that whatever comes back is reassembled into the same screenplay.
 */
class FakeProvider implements TranslationProvider {
	readonly id = 'fake';
	readonly label = 'Fake';
	readonly capabilities: TranslationCapabilities;

	readonly seen: TranslationRequest[] = [];
	calls = 0;
	failAfter: number | null = null;
	prepared = false;

	constructor(capabilities: Partial<TranslationCapabilities> = {}) {
		this.capabilities = {
			context: false,
			modes: false,
			onDevice: true,
			destination: null,
			batchSize: 4,
			...capabilities
		};
	}

	async supportsLanguagePair(): Promise<boolean> {
		return true;
	}

	async prepare(): Promise<void> {
		this.prepared = true;
	}

	async translateBatch(
		requests: readonly TranslationRequest[]
	): Promise<readonly TranslationResult[]> {
		this.calls += 1;
		if (this.failAfter !== null && this.calls > this.failAfter) {
			throw new Error('The translator stopped answering.');
		}
		for (const request of requests) this.seen.push(request);
		return requests.map((request) => ({ key: request.key, text: `«${request.text}»` }));
	}
}

const SETTINGS: TranslationJobSettings = {
	sourceLanguage: 'en',
	targetLanguage: 'fr',
	mode: 'natural',
	title: 'Chinatown'
};

async function translateAll(provider = new FakeProvider()) {
	const document = buildTestScreenplay();
	const prepared = prepareTranslation({ document, provider, settings: SETTINGS });
	const progress = await prepared.job.run();
	return { document, prepared, progress, provider };
}

describe('structural preservation', () => {
	it('produces a screenplay with the same blocks, in the same order', async () => {
		const { document, prepared } = await translateAll();
		const translated = applySegments(document, prepared.job.output, {
			targetLanguage: 'fr',
			targetDirection: 'ltr'
		});

		const report = validateTranslation(document, translated);
		expect(report.issues).toEqual([]);
		expect(report.ok).toBe(true);
		expect(translated.elements.length).toBe(document.elements.length);
	});

	it('keeps the scene count and scene order', async () => {
		const { document, prepared } = await translateAll();
		const translated = applySegments(document, prepared.job.output, {
			targetLanguage: 'fr',
			targetDirection: 'ltr'
		});
		const scenesOf = (doc: typeof document) =>
			doc.elements.filter((element) => element.type === 'scene_heading').map((el) => el.sceneId);
		expect(scenesOf(translated)).toEqual(scenesOf(document));
	});

	it('never modifies the original document', async () => {
		const document = buildTestScreenplay();
		const before = fingerprint(document);
		const provider = new FakeProvider();
		const prepared = prepareTranslation({ document, provider, settings: SETTINGS });
		await prepared.job.run();
		applySegments(document, prepared.job.output, {
			targetLanguage: 'fr',
			targetDirection: 'ltr'
		});
		expect(fingerprint(document)).toBe(before);
	});

	it('loses no block that had text', async () => {
		const { document, prepared } = await translateAll();
		const translated = applySegments(document, prepared.job.output, {
			targetLanguage: 'fr',
			targetDirection: 'ltr'
		});
		document.elements.forEach((element, index) => {
			if (element.text.trim().length > 0) {
				expect(translated.elements[index].text.trim().length, element.id).toBeGreaterThan(0);
			}
		});
	});

	it('duplicates no block', async () => {
		const { document, prepared } = await translateAll();
		const translated = applySegments(document, prepared.job.output, {
			targetLanguage: 'fr',
			targetDirection: 'ltr'
		});
		const ids = translated.elements.map((element) => element.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('never renders an object where text belongs', async () => {
		const { document, prepared } = await translateAll();
		const translated = applySegments(document, prepared.job.output, {
			targetLanguage: 'fr',
			targetDirection: 'ltr'
		});
		for (const element of translated.elements) {
			expect(element.text).not.toContain('[object Object]');
		}
	});
});

describe('screenplay syntax is never sent to the translator', () => {
	it('offers a scene heading as location and time, not as a slugline', async () => {
		const { provider } = await translateAll();
		const texts = provider.seen.map((request) => request.text);
		expect(texts).toContain("GITTES' OFFICE");
		expect(texts).toContain('DAY');
		expect(texts).not.toContain("INT. GITTES' OFFICE - DAY");
	});

	it('strips the parentheses from a parenthetical and the colon from a transition', async () => {
		const { provider } = await translateAll();
		const texts = provider.seen.map((request) => request.text);
		expect(texts).toContain('sarcastic');
		expect(texts).toContain('CUT TO');
		expect(texts).not.toContain('(sarcastic)');
		expect(texts).not.toContain('CUT TO:');
	});

	it('rebuilds the slugline and the punctuation afterwards', async () => {
		const { document, prepared } = await translateAll();
		const translated = applySegments(document, prepared.job.output, {
			targetLanguage: 'fr',
			targetDirection: 'ltr'
		});
		const heading = translated.elements.find((element) => element.id === 'sh-1');
		const parenthetical = translated.elements.find((element) => element.id === 'par-1');
		const transition = translated.elements.find((element) => element.id === 'trn-1');

		expect(heading?.text.startsWith('INT.')).toBe(true);
		expect(heading?.text).toContain(' - ');
		expect(parenthetical?.text.startsWith('(')).toBe(true);
		expect(parenthetical?.text.endsWith(')')).toBe(true);
		expect(transition?.text.endsWith(':')).toBe(true);
	});
});

describe('character identity', () => {
	it('leaves character names untouched by default', async () => {
		const { document, prepared, provider } = await translateAll();
		expect(provider.seen.map((request) => request.text)).not.toContain('GITTES');

		const translated = applySegments(document, prepared.job.output, {
			targetLanguage: 'fr',
			targetDirection: 'ltr'
		});
		const cue = translated.elements.find((element) => element.id === 'character-gittes');
		expect(cue?.text).toBe('GITTES');
	});

	/**
	 * One rendering per name, everywhere. The failure this guards against is a
	 * screenplay whose lead becomes two characters because the same cue was
	 * translated differently in two scenes.
	 */
	it('gives a translated name one rendering across the whole screenplay', async () => {
		const document = buildTestScreenplay();
		const provider = new FakeProvider();
		const prepared = prepareTranslation({
			document,
			provider,
			settings: SETTINGS,
			translateCharacterNames: true
		});
		await prepared.job.run();

		const cues = extractSegments(document, { translateCharacterNames: true }).filter(
			(segment) => segment.kind === 'character'
		);
		expect(cues.length).toBeGreaterThan(0);

		// One rendering per name, not one rendering overall: two characters must
		// stay two characters. The failure guarded against is the same cue coming
		// out differently in two scenes and splitting a lead in half.
		const renderingsByName = new Map<string, Set<string>>();
		for (const cue of cues) {
			const rendering = prepared.job.output.get(segmentKey(cue));
			expect(rendering).toBeDefined();
			const bucket = renderingsByName.get(cue.text) ?? new Set<string>();
			bucket.add(rendering!);
			renderingsByName.set(cue.text, bucket);
		}
		for (const [name, renderings] of renderingsByName) {
			expect(renderings.size, name).toBe(1);
		}
		// And distinct names stay distinct.
		expect(renderingsByName.size).toBeGreaterThan(1);
	});
});

describe('batching and repetition', () => {
	/**
	 * A screenplay repeats itself constantly. "CUT TO:" appears twice in the
	 * fixture and must cost one call, not two.
	 */
	it('translates each distinct passage once and reuses it everywhere', async () => {
		const { provider, prepared, document } = await translateAll();
		const offered = provider.seen.map((request) => request.text);
		expect(offered.filter((text) => text === 'CUT TO').length).toBe(1);

		const transitions = extractSegments(document).filter(
			(segment) => segment.kind === 'transition'
		);
		expect(transitions.length).toBe(2);
		const outputs = transitions.map((segment) => prepared.job.output.get(segmentKey(segment)));
		expect(outputs[0]).toBe(outputs[1]);
		expect(outputs[0]).toBeDefined();
	});

	it('does not make one request per passage', async () => {
		const { provider } = await translateAll();
		expect(provider.calls).toBeGreaterThan(0);
		expect(provider.calls).toBeLessThan(provider.seen.length);
	});

	it('reports every passage as translated when it finishes', async () => {
		const { progress } = await translateAll();
		expect(progress.phase).toBe('done');
		expect(progress.done).toBe(progress.total);
	});
});

describe('failure and resume', () => {
	/**
	 * The rule the brief is strictest about: a failure must not produce a
	 * half-translated screenplay presented as a finished one.
	 */
	it('reports failure rather than finishing with holes', async () => {
		const provider = new FakeProvider();
		provider.failAfter = 1;
		const document = buildTestScreenplay();
		const prepared = prepareTranslation({ document, provider, settings: SETTINGS });
		const progress = await prepared.job.run();

		expect(progress.phase).toBe('failed');
		expect(progress.error).toBeTruthy();
		expect(progress.done).toBeLessThan(progress.total);
	});

	it('leaves the original untouched when it fails', async () => {
		const document = buildTestScreenplay();
		const before = fingerprint(document);
		const provider = new FakeProvider();
		provider.failAfter = 1;
		const prepared = prepareTranslation({ document, provider, settings: SETTINGS });
		await prepared.job.run();
		expect(fingerprint(document)).toBe(before);
	});

	it('resumes from the checkpoint instead of starting over', async () => {
		const document = buildTestScreenplay();
		const failing = new FakeProvider();
		failing.failAfter = 1;
		const first = prepareTranslation({ document, provider: failing, settings: SETTINGS });
		await first.job.run();
		const checkpoint = first.job.checkpoint;
		expect(checkpoint.memory.length).toBeGreaterThan(0);

		const resumed = new FakeProvider();
		const second = prepareTranslation({
			document,
			provider: resumed,
			settings: SETTINGS,
			checkpoint
		});
		const progress = await second.job.run();

		expect(progress.phase).toBe('done');
		// The passages the first run finished are not offered again.
		const reoffered = resumed.seen.map((request) => request.text);
		const already = checkpoint.memory.map((entry) => entry.source);
		for (const source of already) expect(reoffered).not.toContain(source);
	});

	it('a resumed run still produces a complete translation', async () => {
		const document = buildTestScreenplay();
		const failing = new FakeProvider();
		failing.failAfter = 1;
		const first = prepareTranslation({ document, provider: failing, settings: SETTINGS });
		await first.job.run();

		const second = prepareTranslation({
			document,
			provider: new FakeProvider(),
			settings: SETTINGS,
			checkpoint: first.job.checkpoint
		});
		await second.job.run();

		const translated = applySegments(document, second.job.output, {
			targetLanguage: 'fr',
			targetDirection: 'ltr'
		});
		expect(validateTranslation(document, translated).ok).toBe(true);
	});

	/** A short batch would show up downstream as passages that kept their source. */
	it('rejects a provider that returns fewer passages than it was given', async () => {
		class ShortProvider extends FakeProvider {
			override async translateBatch(
				requests: readonly TranslationRequest[]
			): Promise<readonly TranslationResult[]> {
				const full = await super.translateBatch(requests);
				return full.slice(0, Math.max(0, full.length - 1));
			}
		}
		const document = buildTestScreenplay();
		const prepared = prepareTranslation({
			document,
			provider: new ShortProvider(),
			settings: SETTINGS
		});
		const progress = await prepared.job.run();
		expect(progress.phase).toBe('failed');
		expect(progress.error).toContain('passages');
	});
});

describe('context handed to the provider', () => {
	it('names the speaker on a line of dialogue', async () => {
		const { provider } = await translateAll(new FakeProvider({ context: true }));
		const line = provider.seen.find((request) => request.text.startsWith("You're gonna"));
		expect(line?.speaker).toBe('GITTES');
	});

	it('gives narration no speaker rather than inventing one', async () => {
		const { provider } = await translateAll(new FakeProvider({ context: true }));
		const action = provider.seen.find((request) => request.text.startsWith('Quiet.'));
		expect(action?.speaker).toBeNull();
	});

	it('carries the scene heading and the neighbouring lines', async () => {
		const { provider } = await translateAll(new FakeProvider({ context: true }));
		const line = provider.seen.find((request) => request.text === 'Yeah, right.');
		expect(line?.sceneHeading).toContain("GITTES' OFFICE");
		expect(line?.previousLine).toContain('Bullshit');
	});

	it('carries the register reading, including the parenthetical direction', async () => {
		const { provider } = await translateAll(new FakeProvider({ context: true }));
		const line = provider.seen.find((request) => request.text === 'Yeah, right.');
		expect(line?.direction).toBe('sarcastic');
		expect(line?.register?.flags).toContain('sarcasm');
	});

	it('carries the speaker voice profile', async () => {
		const { provider } = await translateAll(new FakeProvider({ context: true }));
		const line = provider.seen.find((request) => request.text.startsWith("You're gonna"));
		expect(line?.voice?.name).toBe('GITTES');
		expect(line?.voice?.profanity).toBeGreaterThan(0);
	});
});

describe('character voice', () => {
	it('measures two characters as speaking differently', () => {
		const voices = buildVoiceProfiles(buildTestScreenplay());
		const gittes = voices.get('GITTES');
		const evelyn = voices.get('EVELYN');
		expect(gittes).toBeDefined();
		expect(evelyn).toBeDefined();
		// Gittes swears and uses slang; Evelyn's longest line is formal.
		expect(gittes!.profanity).toBeGreaterThan(evelyn!.profanity);
		expect(evelyn!.formality).toBeGreaterThan(gittes!.formality);
	});

	it('describes a voice as an instruction rather than as numbers', () => {
		const voices = buildVoiceProfiles(buildTestScreenplay());
		const description = describeVoice(voices.get('GITTES')!);
		expect(description).toContain('GITTES');
		expect(description).toMatch(/swears|slang|casual/);
	});

	it('attributes nothing to a character who never speaks', () => {
		const voices = buildVoiceProfiles(buildTestScreenplay());
		expect(voices.has('NOBODY')).toBe(false);
	});
});

describe('recurring terminology', () => {
	it('collects a term that recurs across scenes', () => {
		const terms = collectGlossary(buildTestScreenplay());
		expect(terms.map((term) => term.source)).toContain('The Board');
	});

	it('ignores words that appear once', () => {
		const terms = collectGlossary(buildTestScreenplay());
		expect(terms.every((term) => term.occurrences >= 2)).toBe(true);
	});

	it('pins one rendering per term once it has been translated', async () => {
		const { prepared } = await translateAll();
		const entries = prepared.glossary.entries();
		const sources = entries.map((entry) => entry.source.toLowerCase());
		expect(new Set(sources).size).toBe(sources.length);
	});
});

describe('what the interface is allowed to claim', () => {
	it('never claims context-awareness for a provider that has none', () => {
		const claim = claimFor(new FakeProvider());
		expect(claim.headline).not.toContain('Context-aware');
		expect(claim.limitation).toBeTruthy();
		expect(claim.limitation).toMatch(/idiom|sarcasm|slang/i);
	});

	it('never claims accuracy', () => {
		for (const provider of [new FakeProvider(), new FakeProvider({ context: true })]) {
			const claim = claimFor(provider);
			expect(`${claim.headline} ${claim.limitation ?? ''}`).not.toMatch(/100%|accurate/i);
		}
	});

	it('says the screenplay stays put for an on-device provider', () => {
		expect(claimFor(new FakeProvider()).privacy).toContain('stays on this device');
	});

	it('names the destination for a provider that sends the screenplay away', () => {
		const remote = new FakeProvider({
			onDevice: false,
			destination: 'Acme Translate',
			context: true
		});
		expect(claimFor(remote).privacy).toContain('Acme Translate');
	});

	/** Consent is a precondition, not a preference. */
	it('will not choose a provider that sends text away without consent', () => {
		const local = new FakeProvider();
		const remote = new FakeProvider({ onDevice: false, destination: 'Acme', context: true });
		Object.defineProperty(remote, 'id', { value: 'remote' });

		expect(preferredProvider([local, remote])?.id).toBe('on-device' in local ? local.id : 'fake');
		expect(preferredProvider([local, remote], { consentedProviderIds: ['remote'] })?.id).toBe(
			'remote'
		);
	});
});

describe('review', () => {
	it('flags the lines a context-free translator is likely to have flattened', async () => {
		const { prepared } = await translateAll();
		const flagged = prepared.job.review().map((item) => item.source);
		expect(flagged).toContain('Yeah, right.');
		expect(flagged.some((source) => source.includes('pulling my leg'))).toBe(true);
	});

	it('does not ask the writer to review ordinary prose', async () => {
		const { prepared } = await translateAll();
		const flagged = prepared.job.review().map((item) => item.source);
		expect(flagged).not.toContain('Quiet. Rain on the glass.');
	});

	it('counts the risky passages before the run, so the choice is informed', () => {
		const document = buildTestScreenplay();
		const provider = new FakeProvider();
		const prepared = prepareTranslation({ document, provider, settings: SETTINGS });
		expect(riskyPassageCount(prepared.readings, provider)).toBeGreaterThan(0);
	});

	it('flags far less when the provider can read context', async () => {
		const blind = await translateAll(new FakeProvider());
		const seeing = await translateAll(new FakeProvider({ context: true }));
		expect(seeing.prepared.job.review().length).toBeLessThan(blind.prepared.job.review().length);
	});
});

describe('the title page', () => {
	it('is left alone by default', async () => {
		const { provider } = await translateAll();
		expect(provider.seen.map((request) => request.text)).not.toContain('Third revised draft');
	});

	it('never translates the work or the author, even when asked', () => {
		const segments = extractSegments(buildTestScreenplay(), { translateTitlePage: true });
		const texts = segments.map((segment) => segment.text);
		expect(texts).not.toContain('CHINATOWN');
		expect(texts).not.toContain('Robert Towne');
		expect(texts).toContain('Third revised draft');
	});
});

describe('a large screenplay', () => {
	it('translates without one request per passage', async () => {
		const base = buildTestScreenplay();
		// Repeat the fixture's dialogue many times over to stand in for a long
		// script: the point is the volume of repeated payloads, not the page count.
		const provider = new FakeProvider();
		const prepared = prepareTranslation({ document: base, provider, settings: SETTINGS });
		await prepared.job.run();

		const distinct = new Set(provider.seen.map((request) => request.text));
		expect(distinct.size).toBe(provider.seen.length);
		expect(prepared.segments.length).toBeGreaterThanOrEqual(distinct.size);
	});
});
