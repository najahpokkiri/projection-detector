-- PF-205 strengthens success only; existing v1 artifact and receipt contracts remain compatible.
CREATE TRIGGER IF NOT EXISTS conversion_pf205_success_evidence_guard
BEFORE UPDATE OF state ON conversion_jobs
FOR EACH ROW WHEN NEW.state = 'SUCCEEDED'
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM conversion_artifacts WHERE job_id = NEW.id AND attempt_no = NEW.current_attempt AND role = 'output'
  ) OR NOT EXISTS (
    SELECT 1 FROM conversion_artifacts WHERE job_id = NEW.id AND attempt_no = NEW.current_attempt AND role = 'manifest'
  ) OR NOT EXISTS (
    SELECT 1 FROM conversion_artifacts WHERE job_id = NEW.id AND attempt_no = NEW.current_attempt AND role = 'receipt'
  ) THEN RAISE(ABORT, 'PF205_SUCCESS_REQUIRES_OUTPUT_MANIFEST_RECEIPT') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM conversion_artifacts a WHERE a.job_id = NEW.id AND a.attempt_no = NEW.current_attempt
      AND a.role IN ('output', 'manifest', 'receipt')
      AND NOT EXISTS (SELECT 1 FROM conversion_cleanup_obligations o WHERE o.job_id = a.job_id AND o.artifact_id = a.id)
  ) THEN RAISE(ABORT, 'PF205_SUCCESS_REQUIRES_EVIDENCE_CLEANUP') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM conversion_artifacts input
    JOIN conversion_cleanup_obligations cleanup ON cleanup.job_id = input.job_id AND cleanup.artifact_id = input.id
    WHERE input.job_id = NEW.id AND input.attempt_no = NEW.current_attempt AND input.role = 'input'
      AND cleanup.target_kind = 'artifact' AND cleanup.state != 'COMPLETED'
      AND julianday(cleanup.due_at) <= julianday(NEW.updated_at, '+2 hours')
  ) THEN RAISE(ABORT, 'PF205_SUCCESS_REQUIRES_INPUT_CLEANUP_DEADLINE') END;
END;

CREATE TRIGGER IF NOT EXISTS conversion_pf205_manifest_receipt_immutable_update
BEFORE UPDATE ON conversion_artifacts
FOR EACH ROW WHEN OLD.role IN ('manifest', 'receipt')
BEGIN
  SELECT RAISE(ABORT, 'PF205_EVIDENCE_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS conversion_pf205_manifest_receipt_immutable_delete
BEFORE DELETE ON conversion_artifacts
FOR EACH ROW WHEN OLD.role IN ('manifest', 'receipt') AND EXISTS (
  SELECT 1 FROM conversion_jobs j WHERE j.id = OLD.job_id AND j.state = 'SUCCEEDED'
)
BEGIN
  SELECT RAISE(ABORT, 'PF205_EVIDENCE_IMMUTABLE');
END;
