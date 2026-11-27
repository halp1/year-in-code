/** Path and message classification, ported from collect.py. */

export const LOCKFILES = new Set([
	'cargo.lock',
	'bun.lock',
	'bun.lockb',
	'package-lock.json',
	'pnpm-lock.yaml',
	'yarn.lock',
	'poetry.lock',
	'uv.lock',
	'package.resolved',
	'gemfile.lock'
]);

/** Extension to language. Anything unmapped is "Other". */
export const LANG: Record<string, string> = {
	ts: 'TypeScript', tsx: 'TypeScript', mts: 'TypeScript', cts: 'TypeScript',
	js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript',
	svelte: 'Svelte', vue: 'Vue',
	rs: 'Rust', swift: 'Swift', py: 'Python', go: 'Go', java: 'Java',
	kt: 'Kotlin', c: 'C', h: 'C', cpp: 'C++', cc: 'C++', hpp: 'C++',
	hh: 'C++', cxx: 'C++', m: 'Objective-C', mm: 'Objective-C',
	asm: 'Assembly', s: 'Assembly',
	css: 'CSS', scss: 'CSS', html: 'HTML', sql: 'SQL',
	sh: 'Shell', bash: 'Shell', zsh: 'Shell', fish: 'Shell',
	md: 'Markdown', mdx: 'Markdown', typ: 'Typst', tex: 'LaTeX',
	json: 'JSON', jsonc: 'JSON', yaml: 'YAML', yml: 'YAML', toml: 'TOML',
	kicad_pcb: 'KiCad', kicad_sch: 'KiCad', kicad_sym: 'KiCad',
	kicad_mod: 'KiCad', kicad_pro: 'KiCad', kicad_prl: 'KiCad',
	svg: 'SVG', nix: 'Nix', lua: 'Lua', zig: 'Zig', rb: 'Ruby',
	php: 'PHP', dart: 'Dart', cs: 'C#'
};

/** Languages that count as hand-written code for the "code lines" figure. */
export const CODE_LANGS = new Set([
	'TypeScript', 'JavaScript', 'Svelte', 'Vue', 'Rust', 'Swift', 'Python', 'Go',
	'Java', 'Kotlin', 'C', 'C++', 'Objective-C', 'CSS', 'HTML', 'SQL', 'Shell',
	'Lua', 'Zig', 'Ruby', 'PHP', 'Dart', 'C#', 'Nix'
]);

/** Generated, vendored or recorded data rather than written code. */
export const GENERATED =
	/(^|\/)(\.build|build|dist|out|target|node_modules|vendor|decompiled|data|DerivedData|\.svelte-kit|__pycache__)\/|\.(min\.js|map|pcm|o|d|dia|swiftmodule|swiftdeps|swiftdoc|swiftsourceinfo|pdf|png|jpg|gz|bin|woff2?)$/i;

export const CONVENTIONAL = /^([a-zA-Z]+)(\([^)]*\))?!?: /;
export const KNOWN_TYPES = new Set(['feat', 'fix', 'docs', 'chore', 'refactor', 'test', 'build', 'ci', 'style', 'perf']);

/** Messages that read like a person talking to themselves at their desk. */
export const FEELINGS =
	/\b(idk|no clu[ed]|no clue|guh|please save me|hope|i think|i mean|cooking|oops|fumbled|something something|or smt|or something|ig|lgtm|cooked|in theory|stil doesn't|doesn't work|actually works|i'm doing|im doing)\b/gi;

export const NO_CLUE = /no clu|idk|i have no/i;

export function extOf(path: string): string {
	const base = basename(path);
	if (!base.replace(/^\.+|\.+$/g, '').includes('.')) return '';
	return base.slice(base.lastIndexOf('.') + 1);
}

export function langOf(path: string): string {
	const base = basename(path);
	if (LOCKFILES.has(base)) return 'Lockfile';
	if (base === 'makefile' || base === 'dockerfile' || base === 'justfile') return 'Build';
	return LANG[extOf(path)] ?? 'Other';
}

export function isGenerated(path: string): boolean {
	return GENERATED.test(path);
}

export function commitType(subject: string, merge: boolean): string {
	if (merge) return 'merge';
	if (subject.startsWith('Revert ')) return 'revert';
	const type = CONVENTIONAL.exec(subject)?.[1].toLowerCase();
	return type && KNOWN_TYPES.has(type) ? type : 'freeform';
}

export function feelingHits(subject: string): number {
	return subject.match(FEELINGS)?.length ?? 0;
}

function basename(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1).toLowerCase();
}
