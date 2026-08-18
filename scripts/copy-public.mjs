import { cp, mkdir } from 'node:fs/promises';

await mkdir('dist/downloads', { recursive: true });
await cp('public/downloads', 'dist/downloads', { recursive: true });
