import { mkdirSync } from 'node:fs';

mkdirSync(new URL('../artifacts/', import.meta.url), { recursive: true });
