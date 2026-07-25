import type { ElementType } from './constants';
import { US_LETTER_LAYOUT, type ScreenplayLayoutConfig } from './pagination';

const CSS_PIXELS_PER_POINT = 4 / 3;

function px(points: number): string {
	return `${points * CSS_PIXELS_PER_POINT}px`;
}

function cssElementName(type: ElementType): string {
	return type.replaceAll('_', '-');
}

/**
 * Expose the typed pagination/PDF measurements to the editor as CSS custom
 * properties. This is the only bridge between page geometry and editor CSS.
 */
export function screenplayLayoutCssText(layout: ScreenplayLayoutConfig = US_LETTER_LAYOUT): string {
	const declarations = [
		`--sp-page-width:${px(layout.page.widthPt)}`,
		`--sp-page-min-height:${px(layout.page.heightPt)}`,
		`--sp-pad-top:${px(layout.page.marginTopPt)}`,
		`--sp-pad-right:${px(layout.page.marginRightPt)}`,
		`--sp-pad-bottom:${px(layout.page.marginBottomPt)}`,
		`--sp-pad-left:${px(layout.page.marginLeftPt)}`,
		`--sp-line-height:${px(layout.lineHeightPt)}`
	];
	for (const [type, element] of Object.entries(layout.elements) as Array<
		[ElementType, ScreenplayLayoutConfig['elements'][ElementType]]
	>) {
		const name = cssElementName(type);
		declarations.push(`--sp-${name}-indent:${px(element.indentPt)}`);
		declarations.push(`--sp-${name}-width:${px(element.widthPt)}`);
	}
	return declarations.join(';');
}
