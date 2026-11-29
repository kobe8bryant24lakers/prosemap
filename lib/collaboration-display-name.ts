export const maxDisplayNameLength = 32;

// An empty name requests the service's temporary ID. Invalid input may never
// supply a label, even when a client bypasses the form.
export function normalizeDisplayName(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 256) return undefined;
  const name = value.trim().normalize('NFC').replace(/\p{Zs}+/gu, ' ');
  if (!name) return '';
  if (Array.from(name).length > maxDisplayNameLength
    || !/^[\p{L}\p{M}\p{N}\p{P}\p{S} \u200c\u200d]+$/u.test(name)
    || !/[\p{L}\p{N}\p{P}\p{S}]/u.test(name)) return undefined;
  return name;
}
