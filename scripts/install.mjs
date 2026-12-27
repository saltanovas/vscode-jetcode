import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Install local components directly. The pack resolves its members through a marketplace.
for (const folder of readdirSync('extensions')) {
    const directory = join('extensions', folder);
    const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
    if (manifest.extensionPack) continue;
    const vsix = join('artifacts', manifest.name + '-' + manifest.version + '.vsix');
    execFileSync('code', ['--install-extension', vsix, '--force'], { stdio: 'inherit' });
}
