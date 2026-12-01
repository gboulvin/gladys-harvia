// -----------------------------------------------------------------------------
// Integration configuration, filled in by the user from the manifest
// `config_schema` (the SDK fetches it and notifies the changes).
//
// This module provides the defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined`.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values of the manifest.
export const DEFAULT_CONFIG = {
  username: '',
  password: '',
  // Seconds between two reads of a sauna. Gladys polls at most once a minute:
  // slower intervals are applied by skipping polls (see createHub).
  poll_frequency: 120,
};

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const frequency = Number(raw.poll_frequency ?? DEFAULT_CONFIG.poll_frequency);
  return {
    username: String(raw.username ?? '').trim(),
    password: String(raw.password ?? ''),
    // Config may arrive as strings from a form.
    poll_frequency: Number.isFinite(frequency) ? frequency : DEFAULT_CONFIG.poll_frequency,
  };
}
