import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import process from 'node:process';
import { preview } from 'vite';

const root = process.cwd();
const server = await preview({
	root,
	logLevel: 'info',
	preview: {
		host: '127.0.0.1',
		port: 4173,
		strictPort: true
	}
});

try {
	const playwrightCli = resolve(root, 'node_modules', '@playwright', 'test', 'cli.js');
	const child = spawn(
		process.execPath,
		[
			playwrightCli,
			'test',
			'src/routes/projects/history-stress.e2e.ts',
			'--workers=1',
			'--reporter=line'
		],
		{
			cwd: root,
			env: process.env,
			stdio: 'inherit',
			windowsHide: true
		}
	);

	const exitCode = await new Promise((resolveExit, reject) => {
		child.once('error', reject);
		child.once('exit', (code, signal) => {
			if (signal) {
				reject(new Error(`Playwright stopped with signal ${signal}.`));
				return;
			}
			resolveExit(code ?? 1);
		});
	});

	process.exitCode = exitCode;
} finally {
	await server.close();
}
