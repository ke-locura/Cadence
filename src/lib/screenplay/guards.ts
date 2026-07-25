import type {
	CharacterElement,
	CharacterMetadata,
	DialogueElement,
	ParentheticalElement,
	ScreenplayElement,
	SceneHeadingElement,
	TitlePageFieldElement
} from './types';

export function isSceneHeading(element: ScreenplayElement): element is SceneHeadingElement {
	return element.type === 'scene_heading';
}

export function isCharacterCue(element: ScreenplayElement): element is CharacterElement {
	return element.type === 'character';
}

export function isDialogue(element: ScreenplayElement): element is DialogueElement {
	return element.type === 'dialogue';
}

export function isTitlePageField(element: ScreenplayElement): element is TitlePageFieldElement {
	return element.type === 'title_page_field';
}

export function isDialogueRelatedElement(
	element: ScreenplayElement
): element is CharacterElement | DialogueElement | ParentheticalElement {
	return (
		element.type === 'character' || element.type === 'dialogue' || element.type === 'parenthetical'
	);
}

export function getElementsForScene(
	elements: readonly ScreenplayElement[],
	sceneId: string
): ScreenplayElement[] {
	return elements.filter((element) => element.sceneId === sceneId);
}

export function sortElementsByPosition(
	elements: readonly ScreenplayElement[]
): ScreenplayElement[] {
	return [...elements].sort((a, b) => a.position - b.position);
}

export function getCharacterDisplayName(character: CharacterMetadata): string {
	return character.extension ? `${character.name} (${character.extension})` : character.name;
}
