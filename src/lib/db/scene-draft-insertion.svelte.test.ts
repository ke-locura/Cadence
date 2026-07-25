import {
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFRawStream,
	type PDFPage
} from 'pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from './cadence-db';
import { documentsRepo, projectsRepo, snapshotsRepo } from './index';
import {
	createSceneDraftService,
	type DraftScenePreview,
	type SceneDraftProvider
} from '$lib/scene-draft';
import {
	createAction,
	createCharacterCue,
	createDialogue,
	createNote,
	createSceneHeading,
	createScriptDocument,
	createTitlePageField,
	DEFAULT_PDF_OPTIONS,
	deriveSceneRanges,
	paginateDocument,
	type ScreenplayElement,
	type ScriptDocument
} from '$lib/screenplay';
import { createPdfForDocument } from '$lib/screenplay/pdf';
import { EditorSession } from '$lib/stores/editor-store.svelte';
import { createProjectFromTemplate } from '$lib/stores/project-store';

const TS = '2026-07-23T12:00:00.000Z';
const WARNING_SENTINEL = 'INTERNAL_WARNING_SENTINEL';
const QUESTION_SENTINEL = 'CONTINUITY_QUESTION_SENTINEL';
const TARGET_SCENE_ID = 'scene-target';

async function clearDb(): Promise<void> {
	const db = getDb();
	await db.comments.clear();
	await db.projects.clear();
	await db.documents.clear();
	await db.snapshots.clear();
	await db.sessions.clear();
	await db.notes.clear();
	await db.workspaces.clear();
	await db.entities.clear();
}

beforeEach(clearDb);

afterEach(async () => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	await clearDb();
});

function decodeUtf16Be(hex: string): string {
	const bytes = Uint8Array.from(hex.match(/.{2}/gu) ?? [], (pair) => Number.parseInt(pair, 16));
	return new TextDecoder('utf-16be').decode(bytes);
}

function parseToUnicodeMap(cmap: string): Map<string, string> {
	const mapping = new Map<string, string>();
	for (const section of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/gu)) {
		for (const entry of section[1].matchAll(/<([\dA-F]+)>\s*<([\dA-F]+)>/giu)) {
			mapping.set(entry[1].toUpperCase(), decodeUtf16Be(entry[2]));
		}
	}
	for (const section of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/gu)) {
		for (const entry of section[1].matchAll(/<([\dA-F]+)>\s*<([\dA-F]+)>\s*<([\dA-F]+)>/giu)) {
			const start = Number.parseInt(entry[1], 16);
			const end = Number.parseInt(entry[2], 16);
			const unicodeStart = Number.parseInt(entry[3], 16);
			for (let code = start; code <= end; code += 1) {
				mapping.set(
					code.toString(16).padStart(entry[1].length, '0').toUpperCase(),
					decodeUtf16Be(
						(unicodeStart + code - start).toString(16).padStart(entry[3].length, '0').toUpperCase()
					)
				);
			}
		}
	}
	return mapping;
}

function decodedPageContents(page: PDFPage): string {
	const contents = page.node.Contents();
	if (!contents) return '';
	const streams =
		contents instanceof PDFArray
			? Array.from({ length: contents.size() }, (_, index) => contents.lookup(index, PDFRawStream))
			: contents instanceof PDFRawStream
				? [contents]
				: [];
	return streams
		.map((stream) => new TextDecoder().decode(decodePDFRawStream(stream).decode()))
		.join('\n');
}

function pageUnicodeMap(page: PDFPage): Map<string, string> {
	const mapping = new Map<string, string>();
	const resources = page.node.Resources();
	const fonts = resources?.lookupMaybe(PDFName.of('Font'), PDFDict);
	if (!fonts) return mapping;
	for (const [fontName] of fonts.entries()) {
		const font = fonts.lookupMaybe(fontName, PDFDict);
		const toUnicode = font?.lookup(PDFName.of('ToUnicode'));
		if (!(toUnicode instanceof PDFRawStream)) continue;
		const cmap = new TextDecoder().decode(decodePDFRawStream(toUnicode).decode());
		for (const [code, text] of parseToUnicodeMap(cmap)) mapping.set(code, text);
	}
	return mapping;
}

function extractPageText(page: PDFPage): string {
	const mapping = pageUnicodeMap(page);
	return Array.from(decodedPageContents(page).matchAll(/<([\dA-F]+)>\s*Tj\b/giu))
		.map((draw) =>
			(draw[1].match(/.{4}/gu) ?? []).map((code) => mapping.get(code.toUpperCase()) ?? '').join('')
		)
		.join('\n');
}

async function extractPdfText(blob: Blob): Promise<string> {
	const pdf = await PDFDocument.load(await blob.arrayBuffer());
	return pdf.getPages().map(extractPageText).join('\n');
}

async function createDraftingSession(): Promise<{
	session: EditorSession;
	document: ScriptDocument;
}> {
	const project = await createProjectFromTemplate({
		title: 'Draft Scene Persistence',
		format: 'blank'
	});
	const initial = await documentsRepo.getDocument(project.documentId);
	expect(initial).toBeDefined();
	if (!initial) throw new Error('Starter document was not created.');

	const document = createScriptDocument({
		...initial,
		id: initial.id,
		projectId: project.id,
		title: project.title,
		revision: 7,
		createdAt: TS,
		updatedAt: TS,
		metadata: { ...initial.metadata },
		elements: [
			createTitlePageField({
				id: 'title',
				position: 0,
				text: project.title,
				createdAt: TS,
				updatedAt: TS,
				metadata: { field: 'title' }
			}),
			createSceneHeading({
				id: 'heading-previous',
				position: 1,
				sceneId: 'scene-previous',
				text: 'INT. CORRIDOR - NIGHT',
				createdAt: TS,
				updatedAt: TS,
				metadata: {
					interiorExterior: 'INT.',
					location: 'CORRIDOR',
					timeOfDay: 'NIGHT',
					summary: 'Maya reaches the vault alone.',
					keyTakeaways: ['She no longer trusts Daniel.'],
					cardStatus: 'complete'
				}
			}),
			createAction({
				id: 'action-previous',
				position: 2,
				sceneId: 'scene-previous',
				text: 'Maya checks the empty corridor.',
				createdAt: TS,
				updatedAt: TS
			}),
			createCharacterCue({
				id: 'cue-maya',
				position: 3,
				sceneId: 'scene-previous',
				characterId: 'character-maya',
				text: 'MAYA',
				createdAt: TS,
				updatedAt: TS,
				metadata: { name: 'MAYA' }
			}),
			createDialogue({
				id: 'dialogue-previous',
				position: 4,
				sceneId: 'scene-previous',
				characterId: 'character-maya',
				text: 'One chance.',
				createdAt: TS,
				updatedAt: TS
			}),
			createSceneHeading({
				id: 'heading-target',
				position: 5,
				sceneId: TARGET_SCENE_ID,
				text: 'INT. VAULT - NIGHT',
				createdAt: TS,
				updatedAt: TS,
				metadata: {
					interiorExterior: 'INT.',
					location: 'VAULT',
					timeOfDay: 'NIGHT',
					summary: 'Maya opens the vault and finds it empty.',
					keyTakeaways: ['The theft happened before Maya arrived.', 'Maya hides her fear.'],
					cardStatus: 'complete'
				}
			}),
			createAction({
				id: 'existing-target-action',
				position: 6,
				sceneId: TARGET_SCENE_ID,
				text: 'EXISTING_TARGET_BODY_SENTINEL',
				createdAt: TS,
				updatedAt: TS,
				formatting: { italic: true }
			}),
			createNote({
				id: 'target-note',
				position: 7,
				sceneId: TARGET_SCENE_ID,
				text: 'Keep the missing ledger ambiguous.',
				createdAt: TS,
				updatedAt: TS,
				metadata: { noteKind: 'general' }
			}),
			createSceneHeading({
				id: 'heading-next',
				position: 8,
				sceneId: 'scene-next',
				text: 'EXT. SERVICE ROAD - DAWN',
				createdAt: TS,
				updatedAt: TS,
				metadata: {
					interiorExterior: 'EXT.',
					location: 'SERVICE ROAD',
					timeOfDay: 'DAWN',
					summary: 'Daniel waits for an answer.',
					keyTakeaways: [],
					cardStatus: 'draft'
				}
			}),
			createAction({
				id: 'action-next',
				position: 9,
				sceneId: 'scene-next',
				text: 'NEXT_SCENE_SENTINEL',
				createdAt: TS,
				updatedAt: TS
			})
		]
	});
	await documentsRepo.saveDocument(document);
	await projectsRepo.saveProject({ ...project, writingMode: 'cards', updatedAt: TS });
	return { session: new EditorSession(project, document), document };
}

function draftProvider(): SceneDraftProvider {
	return {
		async prepare() {
			return {
				fountain: `INT. VAULT - NIGHT

Maya turns the cold key. The empty racks stare back.

MAYA
It still fits.`,
				warnings: [WARNING_SENTINEL],
				continuityQuestions: [QUESTION_SENTINEL]
			};
		}
	};
}

async function preparePreview(document: ScriptDocument): Promise<DraftScenePreview> {
	return createSceneDraftService(draftProvider()).prepare(document, TARGET_SCENE_ID);
}

function contentWithoutPosition(element: ScreenplayElement): Omit<ScreenplayElement, 'position'> {
	const { position, ...content } = element;
	void position;
	return content;
}

async function expectPreviewTextOutsideExports(
	session: EditorSession,
	preview: DraftScenePreview
): Promise<void> {
	expect(preview.warnings).toContain(WARNING_SENTINEL);
	expect(preview.continuityQuestions).toContain(QUESTION_SENTINEL);
	const exported = [
		JSON.stringify(session.document),
		session.exportFountain(),
		await session.exportFdx(),
		JSON.stringify(paginateDocument(session.document))
	];
	for (const output of exported) {
		expect(output).not.toContain(WARNING_SENTINEL);
		expect(output).not.toContain(QUESTION_SENTINEL);
	}
}

describe('scene draft insertion persistence', () => {
	it('prepares and discards a preview without changing the screenplay or snapshots', async () => {
		const { session, document } = await createDraftingSession();
		let preview: DraftScenePreview | null = await preparePreview(document);

		expect(preview.sourceRevision).toBe(document.revision);
		expect(preview.sceneId).toBe(TARGET_SCENE_ID);
		await expectPreviewTextOutsideExports(session, preview);
		expect(session.document).toEqual(document);
		expect(await documentsRepo.getDocument(document.id)).toEqual(document);
		expect(await snapshotsRepo.listSnapshots(document.id)).toEqual([]);

		preview = null;
		expect(preview).toBeNull();
		expect(session.document).toEqual(document);
		expect(await documentsRepo.getDocument(document.id)).toEqual(document);
		expect(await snapshotsRepo.listSnapshots(document.id)).toEqual([]);
	});

	it('snapshots, appends, saves, and restores the exact pre-insert screenplay content', async () => {
		const { session, document } = await createDraftingSession();
		const before = structuredClone(document);
		const preview = await preparePreview(document);

		const insertion = await session.insertSceneDraftPreview(preview);

		expect(insertion.ok).toBe(true);
		if (!insertion.ok) return;
		expect(insertion.firstElementId).not.toBeNull();
		expect(session.notice).toBe('Draft inserted. Snapshot saved.');
		expect(session.saveStatus).toBe('saved');

		const snapshots = await snapshotsRepo.listSnapshots(document.id);
		expect(snapshots).toHaveLength(1);
		const recovery = snapshots[0];
		expect(recovery.kind).toBe('auto');
		expect(recovery.label).toBeNull();
		expect(recovery.document).toEqual(before);

		const storedAfterInsert = await documentsRepo.getDocument(document.id);
		expect(storedAfterInsert).toEqual(session.document);
		expect(session.document.revision).toBe(before.revision + 1);

		const originalIds = new Set(before.elements.map((element) => element.id));
		const inserted = session.document.elements.filter((element) => !originalIds.has(element.id));
		expect(inserted.map((element) => element.type)).toEqual(['action', 'character', 'dialogue']);
		expect(inserted.every((element) => element.sceneId === TARGET_SCENE_ID)).toBe(true);
		expect(inserted.map((element) => element.id)).toContain(insertion.firstElementId);

		const targetBefore = deriveSceneRanges(before).find((scene) => scene.id === TARGET_SCENE_ID);
		const targetAfter = deriveSceneRanges(session.document).find(
			(scene) => scene.id === TARGET_SCENE_ID
		);
		expect(targetBefore).toBeDefined();
		expect(targetAfter).toBeDefined();
		if (!targetBefore || !targetAfter) return;
		expect(targetAfter.elements[0]).toEqual(targetBefore.elements[0]);
		expect(targetAfter.elements.find((element) => element.id === 'existing-target-action')).toEqual(
			targetBefore.elements.find((element) => element.id === 'existing-target-action')
		);
		expect(targetAfter.elements.map((element) => element.id)).toEqual([
			'heading-target',
			'existing-target-action',
			...inserted.map((element) => element.id),
			'target-note'
		]);
		expect(
			contentWithoutPosition(targetAfter.elements.find((element) => element.id === 'target-note')!)
		).toEqual(
			contentWithoutPosition(targetBefore.elements.find((element) => element.id === 'target-note')!)
		);
		expect(targetAfter.elements[0]).toMatchObject({
			text: 'INT. VAULT - NIGHT',
			metadata: {
				summary: 'Maya opens the vault and finds it empty.',
				keyTakeaways: ['The theft happened before Maya arrived.', 'Maya hides her fear.'],
				cardStatus: 'complete'
			}
		});
		expect(session.document.elements.find((element) => element.id === 'action-next')).toMatchObject(
			{
				text: 'NEXT_SCENE_SENTINEL',
				sceneId: 'scene-next'
			}
		);
		await expectPreviewTextOutsideExports(session, preview);

		const insertedDocument = JSON.parse(session.exportJson()) as ScriptDocument;
		expect(await session.restoreSnapshot(recovery.id)).toBe(true);
		expect(session.document.elements).toEqual(before.elements);
		expect((await documentsRepo.getDocument(document.id))?.elements).toEqual(before.elements);

		const snapshotsAfterRestore = await snapshotsRepo.listSnapshots(document.id);
		const restoreSafetyCopy = snapshotsAfterRestore.find((snapshot) => snapshot.kind === 'manual');
		expect(restoreSafetyCopy).toBeDefined();
		expect(restoreSafetyCopy?.document.elements).toEqual(insertedDocument.elements);
		expect(
			session.document.elements.some((element) => inserted.some((item) => item.id === element.id))
		).toBe(false);
	});

	it('keeps preview warnings and continuity questions out of the exported PDF', async () => {
		const { session, document } = await createDraftingSession();
		const preview = await preparePreview(document);
		const insertion = await session.insertSceneDraftPreview(preview);
		expect(insertion.ok).toBe(true);

		const { blob } = await createPdfForDocument(session.document, {
			...DEFAULT_PDF_OPTIONS,
			fileName: 'draft-scene-sentinel-regression.pdf',
			includeTitlePage: false
		});
		const exportedText = await extractPdfText(blob);

		expect(exportedText).toContain('Maya turns the cold key.');
		expect(exportedText).toContain('It still fits.');
		expect(exportedText).not.toContain(WARNING_SENTINEL);
		expect(exportedText).not.toContain(QUESTION_SENTINEL);
	});

	it('leaves the screenplay untouched when its pre-insert snapshot cannot be written', async () => {
		const { session, document } = await createDraftingSession();
		const preview = await preparePreview(document);
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		vi.spyOn(getDb().snapshots, 'add').mockRejectedValueOnce(new Error('Storage unavailable'));

		const insertion = await session.insertSceneDraftPreview(preview);

		expect(insertion).toEqual({
			ok: false,
			error: 'A recovery snapshot could not be saved. The screenplay is unchanged.'
		});
		expect(session.document).toEqual(document);
		expect(await documentsRepo.getDocument(document.id)).toEqual(document);
		expect(await snapshotsRepo.listSnapshots(document.id)).toEqual([]);
	});

	it('restores the screenplay when persistence fails after the recovery snapshot is saved', async () => {
		const { session, document } = await createDraftingSession();
		const before = structuredClone(document);
		const preview = await preparePreview(document);
		const documents = getDb().documents;
		const putDocument = documents.put.bind(documents);
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		vi.spyOn(documents, 'put')
			.mockImplementationOnce(putDocument)
			.mockRejectedValueOnce(new Error('Document persistence unavailable'));

		const insertion = await session.insertSceneDraftPreview(preview);

		expect(insertion).toEqual({
			ok: false,
			error: 'The draft could not be saved. The previous screenplay was restored.'
		});
		expect(session.document).toEqual(before);
		expect(session.saveStatus).toBe('saved');
		expect(await documentsRepo.getDocument(document.id)).toEqual(before);

		const snapshots = await snapshotsRepo.listSnapshots(document.id);
		expect(snapshots).toHaveLength(1);
		expect(snapshots[0]).toMatchObject({
			documentId: document.id,
			projectId: document.projectId,
			revision: before.revision,
			kind: 'auto',
			label: null,
			document: before
		});
	});
});
