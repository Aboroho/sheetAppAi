/**
 * 01_LockManager.gs
 * Ensures critical inventory, order, courier, and accounting mutations
 * execute atomically using LockService.getScriptLock().
 */

function withScriptLock(operationName, fn, timeoutMs) {
  const waitMs = timeoutMs || BMS_CONFIG.LOCK_TIMEOUT_MS;
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(waitMs);
  if (!acquired) {
    throw new Error(
      'Concurrent operation lock timeout during "' +
        operationName +
        '". Please retry in a few seconds.'
    );
  }

  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    try {
      lock.releaseLock();
    } catch (e) {
      // Lock may already be released if execution expired
    }
  }
}
