import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QuarantineWriter } from '../../src/capabilities/ai-triage/quarantine/quarantine-writer';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';

function configuration(path: string, mode: 'hash' | 'full'): AiSettings {
  return { quarantinePath: path, quarantineMode: mode } as unknown as AiSettings;
}

function aRecord() {
  return {
    at: '2026-11-11T00:00:00.000Z',
    requestId: 'req_one',
    promptVersion: 'strata-classify-task.v1',
    model: 'a-model',
    taskId: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f',
    inputHash: 'a-hash',
    input: { title: 'A title', description: 'A body' },
    rawOutput: '{"category":"not-a-category"}',
    failures: ['category must be one of the permitted category values'],
    repairCount: 1,
  };
}

describe('the quarantine writer', () => {
  it('writes one JSON line without the input in hash mode', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'strata-quarantine-'));
    const path = join(directory, 'logs', 'quarantine.jsonl');
    const writer = new QuarantineWriter(configuration(path, 'hash'));

    await writer.append(aRecord());

    const lines = readFileSync(path, 'utf8').trim().split('\n');
    const record = JSON.parse(lines[0]!) as Record<string, unknown>;

    expect(lines).toHaveLength(1);
    expect(record['rawOutput']).toBe('{"category":"not-a-category"}');
    expect(record['promptVersion']).toBe('strata-classify-task.v1');
    expect(record['inputHash']).toBe('a-hash');
    expect(record['input']).toBeUndefined();
  });

  it('does not throw when the record cannot be written', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'strata-quarantine-'));
    const writer = new QuarantineWriter(configuration(directory, 'hash'));

    await expect(writer.append(aRecord())).resolves.toBeUndefined();
  });

  it('writes the input in full mode', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'strata-quarantine-'));
    const path = join(directory, 'quarantine.jsonl');
    const writer = new QuarantineWriter(configuration(path, 'full'));

    await writer.append(aRecord());

    const record = JSON.parse(readFileSync(path, 'utf8').trim()) as { input: unknown };

    expect(record.input).toEqual({ title: 'A title', description: 'A body' });
  });
});
