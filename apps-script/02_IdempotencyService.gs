/**
 * 02_IdempotencyService.gs
 * Prevents duplicate execution of critical operations by tracking Idempotency_Key
 * in Operation_Logs inside the script lock.
 */

function executeIdempotent(idempotencyKey, actionName, actorEmail, fn) {
  if (!idempotencyKey || !String(idempotencyKey).trim()) {
    throw new Error('idempotencyKey is required for "' + actionName + '".');
  }
  const key = String(idempotencyKey).trim();

  return withScriptLock(actionName, function () {
    const existing = findRowByKey_('Operation_Logs', 'Idempotency_Key', key);
    if (existing) {
      if (existing.record.Status === 'Succeeded') {
        const cached = existing.record.Result_JSON
          ? JSON.parse(existing.record.Result_JSON)
          : {};
        return {
          replayed: true,
          data: cached,
        };
      }
      if (existing.record.Status === 'Started') {
        throw new Error(
          'Operation with idempotencyKey "' + key + '" is currently in progress.'
        );
      }
    }

    const opId = generateId(BMS_CONFIG.ID_PREFIXES.OPERATION);
    const createdAt = nowIsoString();

    if (existing) {
      updateRowByIndex_('Operation_Logs', existing.rowIndex, {
        Status: 'Started',
        Error_Message: '',
        Completed_At: '',
      });
    } else {
      appendRowObject_('Operation_Logs', {
        Op_ID: opId,
        Idempotency_Key: key,
        Action_Name: actionName,
        Actor_Email: actorEmail || 'system',
        Status: 'Started',
        Result_JSON: '',
        Error_Message: '',
        Created_At: createdAt,
        Completed_At: '',
      });
    }

    try {
      const result = fn();
      const targetRow = existing
        ? existing.rowIndex
        : findRowByKey_('Operation_Logs', 'Op_ID', opId).rowIndex;

      updateRowByIndex_('Operation_Logs', targetRow, {
        Status: 'Succeeded',
        Result_JSON: JSON.stringify(result === undefined ? {} : result),
        Error_Message: '',
        Completed_At: nowIsoString(),
      });

      return {
        replayed: false,
        data: result,
      };
    } catch (err) {
      const targetRow = existing
        ? existing.rowIndex
        : findRowByKey_('Operation_Logs', 'Op_ID', opId).rowIndex;

      updateRowByIndex_('Operation_Logs', targetRow, {
        Status: 'Failed',
        Error_Message: err && err.message ? err.message : String(err),
        Completed_At: nowIsoString(),
      });
      throw err;
    }
  });
}
