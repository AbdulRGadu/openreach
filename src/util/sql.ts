/** D1 exec expects one statement per line. Keep semicolons and comments inside literals intact. */
export function formatD1ExecScript(script: string): string {
  return (script.match(/'(?:''|[^'])*'|--[^\n\r]*|;|\s+|[^';\s-]+|-/g) ?? [])
    .map(token => token.startsWith('--') ? '' : token === ';' ? ';\n' : /^\s/.test(token) ? ' ' : token)
    .join('').split('\n').map(line => line.trim()).filter(Boolean).join('\n');
}
