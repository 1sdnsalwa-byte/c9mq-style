/**
 * Masks an email address so personal local-parts never appear in UI, audit logs,
 * error messages, or screenshots (e.g. "alice.smith@gmail.com" -> "a***h@gmail.com").
 */
export function maskEmail(rawEmail: string | null | undefined): string {
  if (!rawEmail) return '';
  const trimmed = rawEmail.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) {
    return '***';
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (!domain) return '***';
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}
