/**
 * 1200x630 share image: login, headline numbers and a year heatmap. Takes the
 * redacted deck, so nothing private can reach it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import type { DeckData } from '../../deck/types.ts';

const INK = '#131210';
const PAPER = '#f0ebdf';
const MUTED = 'rgba(240, 235, 223, 0.62)';
const ADD = '#3ad27f';
const REM = '#ff5c3b';
const DAY_MS = 86_400_000;

function fontsDir(): string {
	const candidates = [
		join(dirname(fileURLToPath(import.meta.url)), 'fonts'),
		join(process.cwd(), 'src', 'lib', 'server', 'og', 'fonts')
	];
	const found = candidates.find((d) => existsSync(join(d, 'ArchivoExtraCondensed-ExtraBold.ttf')));
	if (!found) throw new Error(`OG fonts not found in ${candidates.join(', ')}`);
	return found;
}

let fonts: { display: Buffer; mono: Buffer } | undefined;
function loadFonts() {
	if (!fonts) {
		const dir = fontsDir();
		fonts = {
			display: readFileSync(join(dir, 'ArchivoExtraCondensed-ExtraBold.ttf')),
			mono: readFileSync(join(dir, 'JetBrainsMono-Medium.ttf'))
		};
	}
	return fonts;
}

type Node = { type: string; props: Record<string, unknown> & { style?: Record<string, unknown>; children?: unknown } };
const h = (type: string, style: Record<string, unknown>, children?: unknown): Node => ({
	type,
	props: { style: { display: 'flex', ...style }, children }
});

const fmt = (n: number) => n.toLocaleString('en-US');
const compact = (n: number) =>
	n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 100_000 ? `${Math.round(n / 1000)}k` : fmt(n);
const level = (n: number) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 6 ? 2 : n <= 14 ? 3 : 4);
const FILL = ['rgba(240,235,223,0.08)', 'rgba(58,210,127,0.28)', 'rgba(58,210,127,0.5)', 'rgba(58,210,127,0.75)', ADD];

function heatmap(data: DeckData): Node {
	const start = Date.UTC(data.year, 0, 1);
	const end = Date.UTC(data.year, 11, 31);
	const lead = (new Date(start).getUTCDay() + 6) % 7;
	const last = data.last_commit?.date ?? data.through_at.slice(0, 10);
	const cell = 16;
	const gap = 4;
	const weeks: Node[] = [];
	for (let w = 0; w * 7 - lead <= (end - start) / DAY_MS; w++) {
		const days: Node[] = [];
		for (let r = 0; r < 7; r++) {
			const t = start + (w * 7 + r - lead) * DAY_MS;
			const inYear = t >= start && t <= end;
			const key = new Date(t).toISOString().slice(0, 10);
			const fill = !inYear ? 'transparent' : key > last ? 'rgba(240,235,223,0.03)' : FILL[level(data.per_day[key] ?? 0)];
			days.push(h('div', { width: cell, height: cell, borderRadius: 3, backgroundColor: fill }));
		}
		weeks.push(h('div', { flexDirection: 'column', gap }, days));
	}
	return h('div', { gap }, weeks);
}

function stat(value: string, label: string, color = PAPER): Node {
	return h('div', { flexDirection: 'column', borderTop: `3px solid ${PAPER}`, paddingTop: 14, flex: 1 }, [
		h('div', { fontFamily: 'Display', fontSize: 92, lineHeight: 0.9, color }, value),
		h('div', { fontFamily: 'Mono', fontSize: 22, color: MUTED, marginTop: 10 }, label)
	]);
}

export async function renderOg(login: string, data: DeckData): Promise<Buffer> {
	const f = loadFonts();
	const t = data.totals;
	const frame = h(
		'div',
		{ width: 1072, height: 526, flexDirection: 'column', justifyContent: 'space-between' },
		[
			h('div', { justifyContent: 'space-between', alignItems: 'flex-start' }, [
				h('div', { flexDirection: 'column' }, [
					h('div', { fontFamily: 'Mono', fontSize: 24, color: MUTED }, [`@@ -${data.year - 1} +${data.year} @@ `, h('span', { color: ADD, marginLeft: 8 }, `@${login}`)]),
					h('div', { fontFamily: 'Display', fontSize: 120, lineHeight: 0.86, marginTop: 18 }, `${data.year} in code`)
				]),
				h('div', { flexDirection: 'column', fontFamily: 'Mono', fontSize: 26, alignItems: 'flex-end', marginTop: 8 }, [
					h('div', { color: ADD }, `+${compact(t.add)}`),
					h('div', { color: REM }, `-${compact(t.rem)}`)
				])
			]),
			heatmap(data),
			h('div', { gap: 32 }, [
				stat(fmt(t.commits), 'commits'),
				stat(fmt(t.repos), t.repos === 1 ? 'repo' : 'repos'),
				stat(fmt(data.streak?.days ?? 0), 'day streak', ADD)
			])
		]
	);
	const tree = h('div', { width: 1200, height: 630, backgroundColor: INK, color: PAPER, alignItems: 'center', justifyContent: 'center' }, [frame]);
	const svg = await satori(tree as never, {
		width: 1200,
		height: 630,
		fonts: [
			{ name: 'Display', data: f.display, weight: 800, style: 'normal' },
			{ name: 'Mono', data: f.mono, weight: 500, style: 'normal' }
		]
	});
	return new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
}
