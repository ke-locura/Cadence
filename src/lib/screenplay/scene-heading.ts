import {
	INTERIOR_EXTERIOR,
	SCENE_HEADING_PREFIXES,
	TIME_OF_DAY,
	type InteriorExterior
} from './constants';

export interface ParsedSceneHeading {
	interiorExterior: InteriorExterior | null;
	location: string | null;
	timeOfDay: string | null;
}

const PREFIX_BY_LENGTH = [...INTERIOR_EXTERIOR].sort((a, b) => b.length - a.length);

/**
 * Split a scene-heading line into its prefix, location and time-of-day parts.
 * Tolerant of casing and of a missing prefix or time so partially typed
 * headings still yield useful structure for inspectors and suggestions.
 */
export function parseSceneHeading(raw: string): ParsedSceneHeading {
	const text = raw.trim().replace(/\s+/g, ' ');
	if (text.length === 0) {
		return { interiorExterior: null, location: null, timeOfDay: null };
	}

	const upper = text.toUpperCase();
	let interiorExterior: InteriorExterior | null = null;
	let rest = text;

	for (const prefix of PREFIX_BY_LENGTH) {
		if (upper === prefix || upper.startsWith(`${prefix} `)) {
			interiorExterior = prefix;
			rest = text.slice(prefix.length).trim();
			break;
		}
	}

	let location: string | null;
	let timeOfDay: string | null = null;

	const separators = [...rest.matchAll(/\s[-\u2013\u2014]\s/gu)];
	const separator = separators.at(-1);
	if (separator?.index !== undefined) {
		location = rest.slice(0, separator.index).trim() || null;
		timeOfDay = rest.slice(separator.index + separator[0].length).trim() || null;
	} else {
		location = rest.trim() || null;
	}

	return {
		interiorExterior,
		location: location ? location.toUpperCase() : null,
		timeOfDay: timeOfDay ? timeOfDay.toUpperCase() : null
	};
}

/** Compose a canonical uppercase scene heading from its parts. */
export function formatSceneHeading(parts: ParsedSceneHeading): string {
	const segments: string[] = [];
	if (parts.interiorExterior) segments.push(parts.interiorExterior);
	if (parts.location) segments.push(parts.location.toUpperCase());
	let heading = segments.join(' ').trim();
	if (parts.timeOfDay) {
		heading =
			heading.length > 0
				? `${heading} - ${parts.timeOfDay.toUpperCase()}`
				: parts.timeOfDay.toUpperCase();
	}
	return heading;
}

/** Suggest scene-heading prefixes matching what the writer has typed so far. */
export function suggestScenePrefixes(input: string): InteriorExterior[] {
	const needle = input.trim().toUpperCase();
	if (needle.length === 0) return [...SCENE_HEADING_PREFIXES];
	return SCENE_HEADING_PREFIXES.filter((prefix) =>
		prefix.replace(/\./g, '').startsWith(needle.replace(/\./g, ''))
	);
}

/** Suggest time-of-day tokens matching the trailing fragment of a heading. */
export function suggestTimeOfDay(input: string): string[] {
	const needle = input.trim().toUpperCase();
	if (needle.length === 0) return [...TIME_OF_DAY];
	return TIME_OF_DAY.filter((time) => time.startsWith(needle));
}

/** True when the text begins with a recognised interior/exterior prefix. */
export function hasScenePrefix(text: string): boolean {
	const upper = text.trim().toUpperCase();
	return INTERIOR_EXTERIOR.some((prefix) => upper === prefix || upper.startsWith(`${prefix} `));
}
