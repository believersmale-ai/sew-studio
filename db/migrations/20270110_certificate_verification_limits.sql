BEGIN;
CREATE TABLE private.academy_verification_limits (
 bucket timestamptz PRIMARY KEY,
 requests integer NOT NULL CHECK(requests>0)
);
REVOKE ALL ON private.academy_verification_limits FROM PUBLIC;
COMMIT;
