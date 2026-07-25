import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const PROJECT_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TEXT_EXTENSIONS = new Set([
	'.css',
	'.html',
	'.js',
	'.json',
	'.md',
	'.svelte',
	'.svg',
	'.ts',
	'.txt',
	'.webmanifest'
]);
const EXCLUDED_SOURCE_FILES = /\.(?:e2e|spec|test)\.[^.]+$/u;

async function textFilesUnder(directory: string): Promise<string[]> {
	const entries = await readdir(directory, { withFileTypes: true });
	const files = await Promise.all(
		entries.map(async (entry) => {
			const entryPath = path.join(directory, entry.name);
			if (entry.isDirectory()) return textFilesUnder(entryPath);
			return TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase()) ? [entryPath] : [];
		})
	);
	return files.flat();
}

async function productionTextFiles(): Promise<string[]> {
	const directories = ['src', 'docs', 'static'];
	const nested = await Promise.all(
		directories.map((directory) => textFilesUnder(path.join(PROJECT_ROOT, directory)))
	);
	return [...nested.flat(), path.join(PROJECT_ROOT, 'README.md')].filter(
		(file) => !EXCLUDED_SOURCE_FILES.test(file)
	);
}

async function findViolations(pattern: RegExp): Promise<string[]> {
	const violations: string[] = [];
	for (const file of await productionTextFiles()) {
		const source = await readFile(file, 'utf8');
		for (const [index, line] of source.split(/\r?\n/u).entries()) {
			if (pattern.test(line)) {
				violations.push(`${path.relative(PROJECT_ROOT, file).replaceAll('\\', '/')}:${index + 1}`);
			}
			pattern.lastIndex = 0;
		}
	}
	return violations;
}

describe('production copy quality', () => {
	it('contains no literal em dashes or en dashes', async () => {
		expect(await findViolations(/[\u2013\u2014]/gu)).toEqual([]);
	});

	it('contains no decorative runs of five or more hyphens', async () => {
		expect(await findViolations(/-{5,}/gu)).toEqual([]);
	});
});
