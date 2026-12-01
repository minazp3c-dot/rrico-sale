import { mkdir, rm, copyFile } from 'node:fs/promises';
import { build } from 'esbuild';

const output = 'dist';
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'app.js', 'cloud-sync.js', 'styles.css']) {
  await copyFile(file, `${output}/${file}`);
}
await build({
  entryPoints: ['identity-client.js'],
  outfile: `${output}/identity-client.bundle.js`,
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: ['es2022']
});
