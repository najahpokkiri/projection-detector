export const TERMINAL_STATES = new Set(['SUCCEEDED', 'CANCELLED', 'CLEANED']);

export function nextTerminal(current, requested) {
  if (!TERMINAL_STATES.has(requested)) throw new Error('PF103_INVALID_TERMINAL_STATE');
  return current === 'RUNNING' ? requested : current;
}

export function applyTerminalRequests(current, requestedStates) {
  const transitions = [];
  for (const requested of requestedStates) {
    const next = nextTerminal(current, requested);
    if (current === 'RUNNING') transitions.push(next);
    current = next;
  }
  return { state: current, transitions };
}

export function artifactKey(jobId) {
  if (!/^pf103-[a-z0-9-]{1,80}$/.test(jobId)) throw new Error('PF103_INVALID_JOB_ID');
  return `${jobId}/output/pf103-proof.json`;
}

export function sanitizedCode(status) {
  return status === 200 ? null : `PF103_CONTAINER_${status}`;
}
