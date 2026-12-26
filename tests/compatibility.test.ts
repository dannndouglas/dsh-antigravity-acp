import { readFileSync } from 'node:fs';
import { evaluatePluginCompatibility } from '@deepseek-ai/dsh-app-boot';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

describe('DSH installation compatibility', () => {
  it('accepts the installed DSH host without a profile exemption', () => {
    expect(evaluatePluginCompatibility(manifest)).toBeUndefined();
  });

  it.each([
    '0.2.0-rc.2',
    '0.2.1-alpha.1',
    '0.2.1-rc.2',
    '0.2.1-rc.3',
    '0.2.1-rc.5',
    '0.2.2-rc.1',
    '0.2.2-rc.2',
    '0.2.2-rc.3',
    '0.2.2-rc.4',
    '0.2.2-rc.5',
    '0.2.3-alpha.2',
    '0.2.3-alpha.3',
    '0.2.3-alpha.4',
    '0.3.0-rc.1',
    '0.3.0-rc.2',
    '0.3.0-rc.3',
    '0.3.0-rc.4',
    '0.3.0-rc.5',
    '0.4.0-rc.1',
  ])('passes the official installer preflight on DSH %s without an exemption', (runtimeVersion) => {
    expect(evaluatePluginCompatibility(manifest, {}, runtimeVersion)).toBeUndefined();
  });

  it.each([
    '0.1.7-rc.2',
    '0.2.1-rc.6',
    '0.2.2-rc.6',
    '0.2.3-alpha.5',
    '0.3.0-rc.6',
    '0.3.0',
    '0.4.0-alpha.3',
    '0.4.0-rc.2',
  ])('refuses unverified DSH %s instead of disabling version checks', (runtimeVersion) => {
    const issue = evaluatePluginCompatibility(manifest, {}, runtimeVersion);
    expect(issue?.exempted).toBe(false);
    expect(issue).toBeDefined();
  });
});
