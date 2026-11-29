const MiB = 1024 * 1024;
export const legacyTextBytes = 2 * MiB;
export const maxSharedTextBytes = 10 * MiB;
export const maxSharedStateBytes = 16 * MiB;
// Updates contain one base64 field. A ready reply also includes its state vector.
const encodedState = 4 * Math.ceil(maxSharedStateBytes / 3);
const envelope = 64 * 1024;
export const maxRequestBytes = encodedState + envelope;
export const maxReplyBytes = 2 * encodedState + envelope;
export const fragmentBytes = 4 * MiB;
export const transferTimeout = 120_000;

export function serviceTextLimit(advertised: unknown) {
  return advertised === maxSharedTextBytes ? maxSharedTextBytes : legacyTextBytes;
}
