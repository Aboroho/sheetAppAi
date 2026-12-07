/**
 * 05_AuditLogger.gs
 * Writes immutable before/after audit trails to Audit_Logs.
 * Never logs API keys, secret keys, or webhook secrets.
 */

function logAudit(actorEmail, entityType, entityId, action, beforeObj, afterObj, reason) {
  const auditId = generateId(BMS_CONFIG.ID_PREFIXES.AUDIT);
  appendRowObject_('Audit_Logs', {
    Audit_ID: auditId,
    Timestamp: nowIsoString(),
    Actor_Email: actorEmail || 'system',
    Entity_Type: entityType,
    Entity_ID: entityId || '',
    Action: action,
    Before_JSON: beforeObj ? JSON.stringify(beforeObj) : '',
    After_JSON: afterObj ? JSON.stringify(afterObj) : '',
    Reason: reason || '',
  });
  return auditId;
}
