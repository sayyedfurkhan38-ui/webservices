DROP POLICY IF EXISTS "certificates_select" ON certificates;
DROP POLICY IF EXISTS "certificates_insert" ON certificates;
DROP POLICY IF EXISTS "certificates_update" ON certificates;
DROP POLICY IF EXISTS "certificates_delete" ON certificates;

REVOKE ALL ON TABLE certificates FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE certificates TO service_role;
