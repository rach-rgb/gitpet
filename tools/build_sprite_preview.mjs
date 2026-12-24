// Builds tools/sprite-preview.html, a self-contained preview of every sprite in src/sprites.
// Run: node tools/build_sprite_preview.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const paletteSource = read('src/shared/sprites.ts').match(/BASE_PALETTES[^=]*=\s*(\{[\s\S]*?\n\});/);
if (!paletteSource) throw new Error('BASE_PALETTES not found in src/shared/sprites.ts');
const palettes = new Function(`return ${paletteSource[1]}`)();

const eggSource = read('src/card/sprite-renderer.ts').match(/eggVariations\s*=\s*(\[[\s\S]*?\]);/);
if (!eggSource) throw new Error('eggVariations not found in src/card/sprite-renderer.ts');
const eggs = new Function(`return ${eggSource[1]}`)();

// A sprite counts as used when the card renderer or the trait map imports it.
const imports = read('src/sprites/index.ts') + read('src/card/renderer.ts');

const sprites = ['shared', 'traits'].flatMap((dir) =>
    readdirSync(new URL(`src/sprites/${dir}/`, root))
        .filter((file) => file.endsWith('.json'))
        .map((file) => ({
            path: `src/sprites/${dir}/${file}`,
            name: file.replace('.json', ''),
            used: imports.includes(`/${file}'`),
            data: JSON.parse(read(`src/sprites/${dir}/${file}`)),
        })),
);

// The committed version of a sprite, when the working copy differs from it.
for (const sprite of sprites) {
    try {
        const old = JSON.parse(execFileSync('git', ['show', `HEAD:${sprite.path}`], { cwd: fileURLToPath(root), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
        if (JSON.stringify(old) !== JSON.stringify(sprite.data)) sprite.before = old;
    } catch {
        // Not committed yet: nothing to compare with.
    }
}

// Style drafts (tools/draft_owls.py) are shown for comparison only.
palettes.draft = JSON.parse(read('tools/owl-drafts/palette.json'));
const drafts = ['original', 'a', 'a2', 'a3', 'b', 'c'].map((key) => ({
    key,
    sprites: [2, 3, 4].map((stage) => ({
        path: `tools/owl-drafts/${key}/owl${stage}.json`,
        name: `${key === 'original' ? '원본' : key.toUpperCase()} owl${stage}`,
        data: JSON.parse(read(`tools/owl-drafts/${key}/owl${stage}.json`)),
    })),
}));

const template = read('tools/sprite-preview.template.html');
const json = JSON.stringify({ palettes, eggs, sprites, drafts }).replace(/</g, '\\u003c');
writeFileSync(new URL('tools/sprite-preview.html', root), template.replace('__DATA__', () => json));
console.log(`${sprites.length} sprites (${sprites.filter((s) => s.used).length} used) -> ${fileURLToPath(new URL('tools/sprite-preview.html', root))}`);
