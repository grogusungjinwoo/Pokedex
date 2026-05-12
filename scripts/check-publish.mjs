import { spawnSync } from 'node:child_process';
import { stat } from 'node:fs/promises';

const maxGitHubBlobBytes = 100 * 1024 * 1024;

const result = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
  encoding: 'buffer'
});

if (result.error) {
  console.error(`Could not inspect publish files: ${result.error.message}`);
  process.exit(1);
}

if (result.status !== 0) {
  console.error(result.stderr.toString('utf8'));
  process.exit(result.status ?? 1);
}

const paths = result.stdout.toString('utf8').split('\0').filter(Boolean);
const tooLarge = [];

for (const path of paths) {
  const fileStat = await stat(path).catch(() => null);
  if (fileStat?.isFile() && fileStat.size > maxGitHubBlobBytes) {
    tooLarge.push({ path, size: fileStat.size });
  }
}

if (tooLarge.length > 0) {
  console.error('These intended Git files exceed GitHub normal Git limit of 100 MiB:');
  for (const file of tooLarge) {
    console.error(`- ${file.path} (${(file.size / 1024 / 1024).toFixed(2)} MiB)`);
  }
  process.exit(1);
}

console.log(`Publish check passed for ${paths.length} intended Git files.`);
