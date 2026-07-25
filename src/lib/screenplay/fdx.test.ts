import { describe, expect, it } from 'vitest';
import {
	createAction,
	createCharacterCue,
	createDialogue,
	createParenthetical,
	createSceneHeading,
	createScriptDocument,
	createShot,
	createTitlePageField,
	createTransition
} from './index';
import { importFdxDocument, serializeToFdx } from './fdx';

function interchangeFixture() {
	return createScriptDocument({
		id: 'doc-fdx',
		projectId: 'project-fdx',
		title: 'Night & <Glass> "Cut"',
		metadata: { author: 'Zoë 李' },
		elements: [
			createTitlePageField({
				id: 'title',
				position: 0,
				text: 'Night & <Glass> "Cut"',
				metadata: { field: 'title' }
			}),
			createTitlePageField({
				id: 'author',
				position: 1,
				text: 'Zoë 李',
				metadata: { field: 'author' }
			}),
			createSceneHeading({
				id: 'heading-1',
				position: 2,
				sceneId: 'scene-1',
				text: 'INT. CAFÉ - NIGHT',
				metadata: {
					interiorExterior: 'INT.',
					location: 'CAFÉ',
					timeOfDay: 'NIGHT',
					sceneNumber: '1A&"',
					sceneNumberLocked: true
				}
			}),
			createAction({
				id: 'action-1',
				position: 3,
				sceneId: 'scene-1',
				text: '東京 rain taps the glass & falls <quietly>.'
			}),
			createCharacterCue({
				id: 'character-1',
				position: 4,
				sceneId: 'scene-1',
				characterId: 'maya',
				text: 'MAYA (V.O.)',
				metadata: { name: 'MAYA', extension: 'V.O.' }
			}),
			createParenthetical({
				id: 'parenthetical-1',
				position: 5,
				sceneId: 'scene-1',
				characterId: 'maya',
				text: 'softly'
			}),
			createDialogue({
				id: 'dialogue-1',
				position: 6,
				sceneId: 'scene-1',
				characterId: 'maya',
				text: 'Don’t wake them.'
			}),
			createShot({
				id: 'shot-1',
				position: 7,
				sceneId: 'scene-1',
				text: 'close on the window'
			}),
			createTransition({
				id: 'transition-1',
				position: 8,
				sceneId: 'scene-1',
				text: 'cut to:'
			}),
			createSceneHeading({
				id: 'heading-2',
				position: 9,
				sceneId: 'scene-2',
				text: 'EXT. RIVER - DAWN',
				metadata: {
					interiorExterior: 'EXT.',
					location: 'RIVER',
					timeOfDay: 'DAWN',
					sceneNumber: '2'
				}
			}),
			createAction({
				id: 'action-2',
				position: 10,
				sceneId: 'scene-2',
				text: 'Morning arrives.'
			})
		]
	});
}

describe('Final Draft FDX interchange', () => {
	it('exports core paragraph types, title metadata, Unicode, and escaped XML', () => {
		const fdx = serializeToFdx(interchangeFixture());
		expect(fdx).toContain('<FinalDraft DocumentType="Script" Template="No" Version="3">');
		expect(fdx).toContain('Type="Scene Heading" Number="1A&amp;&quot;"');
		expect(fdx).toContain('Night &amp; &lt;Glass&gt; "Cut"');
		expect(fdx).toContain('東京 rain taps the glass &amp; falls &lt;quietly&gt;.');
		expect(fdx).toContain('<Paragraph Type="Character">');
		expect(fdx).toContain('<Text>MAYA (V.O.)</Text>');
		expect(fdx).toContain('<Paragraph Type="Parenthetical">');
		expect(fdx).toContain('<Text>(softly)</Text>');
		expect(fdx).toContain('<Paragraph Type="Shot">');
		expect(fdx).toContain('CadenceField="author"');
		expect(fdx).toContain('<Text>Zoë 李</Text>');
	});

	it('round-trips multiple scenes, extensions, scene numbers, and supported types', () => {
		const result = importFdxDocument(serializeToFdx(interchangeFixture()), {
			id: 'imported-doc',
			projectId: 'imported-project'
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.document.id).toBe('imported-doc');
		expect(result.document.projectId).toBe('imported-project');
		expect(result.document.title).toBe('Night & <Glass> "Cut"');
		expect(result.document.metadata.author).toBe('Zoë 李');
		expect(result.document.elements.map((element) => element.type)).toEqual([
			'title_page_field',
			'title_page_field',
			'scene_heading',
			'action',
			'character',
			'parenthetical',
			'dialogue',
			'shot',
			'transition',
			'scene_heading',
			'action'
		]);
		const headings = result.document.elements.filter((element) => element.type === 'scene_heading');
		expect(headings.map((heading) => heading.metadata.sceneNumber)).toEqual(['1A&"', '2']);
		const character = result.document.elements.find((element) => element.type === 'character');
		expect(character?.metadata).toEqual({ name: 'MAYA', extension: 'V.O.' });
		expect(result.document.elements.some((element) => element.text.includes('東京 rain'))).toBe(
			true
		);
	});

	it('imports multiple Text runs, numeric entities, and generic paragraphs without data loss', () => {
		const raw = `<?xml version="1.0" encoding="UTF-8"?>
<FinalDraft DocumentType="Script" Template="No" Version="3">
  <Content>
    <Paragraph Type="Scene Heading" Number="7"><Text>INT. LAB - NIGHT</Text></Paragraph>
    <Paragraph Type="General"><Text>Fish &amp; chips </Text><Text>&#x1F680;</Text></Paragraph>
    <Paragraph Type="Character"><Text>MAYA (O.S.)</Text></Paragraph>
    <Paragraph Type="Dialogue"><Text>Signal &#38; noise.</Text></Paragraph>
  </Content>
  <TitlePage><Content><Paragraph Type="General"><Text>Fallback Title</Text></Paragraph></Content></TitlePage>
</FinalDraft>`;
		const result = importFdxDocument(raw);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.document.title).toBe('Fallback Title');
		expect(result.document.elements.map((element) => element.type)).toEqual([
			'title_page_field',
			'scene_heading',
			'action',
			'character',
			'dialogue'
		]);
		expect(result.document.elements[2].text).toBe('Fish & chips 🚀');
		const character = result.document.elements[3];
		expect(character.type === 'character' ? character.metadata.extension : null).toBe('O.S.');
		expect(result.document.elements[4].text).toBe('Signal & noise.');
	});

	it('rejects empty, malformed, non-script, and content-free FDX', () => {
		expect(importFdxDocument('   ')).toEqual({
			ok: false,
			error: 'The Final Draft file is empty.'
		});
		expect(
			importFdxDocument('<FinalDraft DocumentType="Script"><Content></FinalDraft>')
		).toMatchObject({ ok: false });
		expect(
			importFdxDocument('<FinalDraft DocumentType="Text"><Content /></FinalDraft>')
		).toMatchObject({ ok: false });
		expect(importFdxDocument('<FinalDraft DocumentType="Script"><Content /></FinalDraft>')).toEqual(
			{
				ok: false,
				error: 'No screenplay content was found in the Final Draft file.'
			}
		);
	});

	it('rejects DTDs and undeclared entities instead of expanding them', () => {
		const withDoctype = `<!DOCTYPE FinalDraft [<!ENTITY secret "unsafe">]>
<FinalDraft DocumentType="Script"><Content><Paragraph Type="Action"><Text>&secret;</Text></Paragraph></Content></FinalDraft>`;
		expect(importFdxDocument(withDoctype)).toMatchObject({ ok: false });
		const withUnknownEntity =
			'<FinalDraft DocumentType="Script"><Content><Paragraph Type="Action"><Text>&secret;</Text></Paragraph></Content></FinalDraft>';
		expect(importFdxDocument(withUnknownEntity)).toMatchObject({ ok: false });
		const withBareAmpersand =
			'<FinalDraft DocumentType="Script"><Content><Paragraph Type="Action"><Text>A & B</Text></Paragraph></Content></FinalDraft>';
		expect(importFdxDocument(withBareAmpersand)).toMatchObject({ ok: false });
	});
});
