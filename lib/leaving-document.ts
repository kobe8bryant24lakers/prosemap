export type AtRisk = { document: boolean; diagram: boolean; shared: boolean };

/**
 * What to offer before a document is left. Saving its file is only offered when that keeps
 * everything at risk, and when files can be written at all: the web editor cannot.
 */
export function leavingChoices({ document, diagram, shared }: AtRisk, canSave: boolean): 'leave' | 'save' | 'discard' {
  if (!document && !diagram && !shared) return 'leave';
  return canSave && document && !diagram && !shared ? 'save' : 'discard';
}
