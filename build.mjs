import { mkdir, rm, copyFile } from 'node:fs/promises';

const output = 'dist';
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'app.js', 'cloud-sync.js', 'identity-client.js', 'styles.css']) {
  await copyFile(file, `${output}/${file}`);
}
