/**
 * release.yml has two paths: a tag push reaches staging only, a dispatch from
 * the tag is the promote. These assertions read the workflow file so a later
 * edit cannot quietly hand a tag push the prod token or the `latest` move.
 */
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const yaml = readFileSync(path.join(REPO, '.github/workflows/release.yml'), 'utf8')
  .split('\n')
  .filter((l) => !/^\s*#/.test(l))
  .join('\n');

function step(name) {
  const part = yaml.split(`- name: ${name}`)[1];
  expect(part, `step "${name}" exists`).toBeDefined();
  return part.split(/\n\s+- name:/)[0];
}

test('keeps the repo guard, the release environment and both triggers', () => {
  expect(yaml).toContain("github.repository == 'vincentt-xr/v2-template'");
  expect(yaml).toMatch(/^\s+environment:\s*release\s*$/m);
  expect(yaml).toMatch(/push:\s*\n\s+tags:/);
  expect(yaml).toMatch(/workflow_dispatch:/);
});

test('moving `latest` is promote-only', () => {
  const move = step('Move `latest`');
  expect(move).toContain("github.event_name == 'workflow_dispatch'");
  expect(yaml.match(/git push --force origin refs\/tags\/latest/g)).toHaveLength(1);
});

test('the tag push writes the staging row with no prod token', () => {
  const s = step('Write the staging release row');
  expect(s).toContain("github.event_name == 'push'");
  expect(s).toContain('--target staging');
  expect(s).not.toContain('TOKEN_PROD');
});

test('the prod token reaches only the promote row step', () => {
  const s = step('Write the prod release row');
  expect(s).toContain("github.event_name == 'workflow_dispatch'");
  expect(s).toContain('--target prod');
  expect(s).not.toContain('TOKEN_STAGING');
  expect(yaml.match(/secrets\.RELEASE_PUBLISHER_TOKEN_PROD/g)).toHaveLength(1);
});

test('the promote is gated before `latest` moves, and the dispatch ref must be the tag', () => {
  expect(yaml.indexOf('check-release-pointer.mjs --promote')).toBeGreaterThan(0);
  expect(yaml.indexOf('check-release-pointer.mjs --promote')).toBeLessThan(yaml.indexOf('- name: Move `latest`'));
  expect(yaml).toMatch(/REF_TYPE"\s*!=\s*"tag"/);
  expect(yaml).toMatch(/REF_NAME"\s*!=\s*"\$INPUT_REF"/);
});

test('the checkout keeps no credential, and only the `latest` move is given one', () => {
  expect(step('Checkout')).toContain('persist-credentials: false');
  const move = step('Move `latest`');
  expect(move).toContain('GH_TOKEN: ${{ github.token }}');
  expect(move).toContain('GIT_CONFIG_VALUE_0=');
  expect(yaml.match(/github\.token|secrets\.GITHUB_TOKEN/g)).toHaveLength(1);
});

test('installs run no dependency lifecycle scripts', () => {
  expect(step('Install (frozen lockfile)')).toContain('--ignore-scripts');
  expect(step('Install the Vincentt CLI')).toContain('--ignore-scripts');
});

// Named, not globbed: this test ships into scaffolded projects, whose own
// workflows are not ours to judge.
test('the template workflows pin every third-party action to a commit', () => {
  const loose = ['release', 'release-row', 'release-pointer', 'smoke-build', 'tag-guard'].flatMap((name) =>
    [...readFileSync(path.join(REPO, `.github/workflows/${name}.yml`), 'utf8').matchAll(/^\s*(?:-\s+)?uses:\s*(.+)$/gm)]
      .map((m) => m[1].trim())
      .filter((u) => !/^(actions\/|\.\/)/.test(u) && !/^[^@\s]+@[0-9a-f]{40}\s+#\s*v\d/.test(u))
      .map((u) => `${name}.yml: ${u}`),
  );
  expect(loose).toEqual([]);
});
