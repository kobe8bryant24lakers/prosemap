export type AtRisk = { document: boolean; diagram: boolean; shared: boolean };

/** What to offer before a document is left. Saving its file is only offered when that keeps everything at risk. */
export function leavingChoices({ document, diagram, shared }: AtRisk): 'leave' | 'save' | 'discard' {
  if (!document && !diagram && !shared) return 'leave';
  return document && !diagram && !shared ? 'save' : 'discard';
}
