const AUTO_UPDATE_KEY = 'brickcomp_auto_update';

export function getAutoUpdateEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(AUTO_UPDATE_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setAutoUpdateEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTO_UPDATE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors in sandboxed/headless environments
  }
}
