/**
 * Replaces an existing `KEY=...` line or appends it at the end of a `.env` file
 * without disturbing comments, blank lines, or unrelated multi-line entries.
 */
export function upsertEnvValue(content: string, key: string, value: string): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const prefix = `${key}=`;
  let replaced = false;

  const nextLines = lines.map((line) => {
    if (!replaced && line.startsWith(prefix)) {
      replaced = true;
      return `${prefix}${value}`;
    }
    return line;
  });

  if (!replaced) {
    const hadTrailingEmpty = nextLines.length > 0 && nextLines[nextLines.length - 1] === '';
    if (hadTrailingEmpty) {
      nextLines.splice(nextLines.length - 1, 0, `${prefix}${value}`);
    } else {
      nextLines.push(`${prefix}${value}`, '');
    }
  }

  return nextLines.join(eol);
}
