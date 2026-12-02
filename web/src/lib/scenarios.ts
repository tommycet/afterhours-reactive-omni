/**
 * The only scenario ids the localhost trace server will execute, and the only ids the
 * console will request. Labels describe the acceptance vector; they are not trace data.
 * Canonical test paths and functions always come from the harness output itself.
 */

export const SCENARIO_ALLOWLIST = [
  'golden-settlement',
  'replay',
  'scheduled-half-pair',
  'partial-coverage',
  'under-margined-reopen',
  'early-open',
  'conflicting-close',
  'gap-reopen',
  'bounded-random',
] as const;

export type ScenarioId = (typeof SCENARIO_ALLOWLIST)[number];

export type ScenarioDefinition = {
  id: ScenarioId;
  label: string;
  question: string;
  path: 'close' | 'replay' | 'recovery' | 'open';
};

export const SCENARIO_DEFINITIONS: readonly ScenarioDefinition[] = [
  {
    id: 'golden-settlement',
    label: 'Golden settlement',
    question: 'A complete close settles one pair. Do claims and deficit reconcile exactly?',
    path: 'close',
  },
  {
    id: 'replay',
    label: 'Replay',
    question: 'The same close arrives again. Does accounting change, or only the journal?',
    path: 'replay',
  },
  {
    id: 'scheduled-half-pair',
    label: 'Scheduled half-pair',
    question: 'The market clock reaches cut-off with one side unmatched. What can the remaining party recover?',
    path: 'close',
  },
  {
    id: 'partial-coverage',
    label: 'Partial coverage',
    question: 'Covering three of five deficit units still leaves two unpaid. What else is needed before reopening?',
    path: 'recovery',
  },
  {
    id: 'under-margined-reopen',
    label: 'Under-margined reopen',
    question: 'Does opening the next session fail until both parties post fresh minimum margin?',
    path: 'open',
  },
  {
    id: 'early-open',
    label: 'Early open',
    question: 'An open arrives before the close acknowledgement. Is it stored without issuing a callback?',
    path: 'open',
  },
  {
    id: 'conflicting-close',
    label: 'Conflicting close',
    question: 'A contradictory close lands after acknowledgement. Does the dispute prevent the next open?',
    path: 'close',
  },
  {
    id: 'gap-reopen',
    label: 'Gap reopen',
    question: 'An unscheduled pre-cutoff close arrives after cutoff freeze. Does the next session use its new basis?',
    path: 'recovery',
  },
  {
    id: 'bounded-random',
    label: 'Bounded deterministic adversary',
    question: 'A seeded adversarial sequence replays. Which assertion and exact snapshot records the result?',
    path: 'open',
  },
];

export const FIRST_CLOSE_ID: ScenarioId = 'golden-settlement';
export const FIRST_REPLAY_ID: ScenarioId = 'replay';
export const HARNESS_SEED = '0xA17E';
export const API_PATH = '/api/scenarios';

export function isScenarioId(value: string): value is ScenarioId {
  return (SCENARIO_ALLOWLIST as readonly string[]).includes(value);
}

export function definitionFor(id: string): ScenarioDefinition | undefined {
  return SCENARIO_DEFINITIONS.find((definition) => definition.id === id);
}
