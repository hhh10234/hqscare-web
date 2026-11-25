/**
 * Lifecycle state of the local runtime map configuration loader.
 */
export type MapConfigState = 'idle' | 'loading' | 'loaded' | 'absent' | 'invalid' | 'error';

/**
 * Immutable snapshot of the resolved runtime map configuration.
 */
export interface MapConfigSnapshot {
  readonly state: MapConfigState;
  readonly apiKey: string;
  readonly epoch: number;
}
