import { describe, expect, it } from 'vitest';
import { upsertEnvValue } from './envFileUpdater.ts';

describe('upsertEnvValue', () => {
  it('updates an existing key in place without modifying comments or multiline values', () => {
    const original = [
      '# Header comment',
      'GEMINI_API_KEY=secret-123',
      'ASSISTANT_PERSONA="line 1',
      'line 2"',
      'GOOGLE_OAUTH_REFRESH_TOKEN=',
      'APP_TIMEZONE=Africa/Cairo',
      '',
    ].join('\n');

    const updated = upsertEnvValue(original, 'GOOGLE_OAUTH_REFRESH_TOKEN', '1//new-token');

    expect(updated).toBe(
      [
        '# Header comment',
        'GEMINI_API_KEY=secret-123',
        'ASSISTANT_PERSONA="line 1',
        'line 2"',
        'GOOGLE_OAUTH_REFRESH_TOKEN=1//new-token',
        'APP_TIMEZONE=Africa/Cairo',
        '',
      ].join('\n'),
    );
  });

  it('appends the key cleanly if not present yet', () => {
    const original = 'GEMINI_API_KEY=secret-123';
    const updated = upsertEnvValue(original, 'GOOGLE_OAUTH_REFRESH_TOKEN', '1//added');

    expect(updated).toBe('GEMINI_API_KEY=secret-123\nGOOGLE_OAUTH_REFRESH_TOKEN=1//added\n');
  });
});
