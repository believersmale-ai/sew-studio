# Independent production database backups

The workflow is intentionally inactive until merged and configured. It exports PostgreSQL 18 using pg_dump, checks the archive catalog, encrypts with age, and uploads ciphertext plus SHA-256 checksum to private AWS S3. It does not restore or mutate production data.

## Setup
1. Create a private S3 bucket with public access blocked, versioning enabled, and encryption at rest. Create a dedicated IAM principal limited to PutObject on the sewsiness/ prefix; do not grant DeleteObject. Configure lifecycle expiration for daily (7 days), weekly (28 days), monthly (365 days), including noncurrent versions as appropriate. Review storage costs.
2. Generate an age key pair on a trusted offline machine (age-keygen -o recovery.key). Store the private key securely in two independent locations. Only the public recipient belongs in GitHub.
3. Create a dedicated PostgreSQL backup login with CONNECT, schema USAGE and read access to all required tables and sequences, including future objects. Verify coverage of all schemas, row-level security, large objects and extensions. Never use an application superuser by default.
4. Provide a reachable TLS-verified database endpoint. Railway private DNS is not reachable from GitHub-hosted runners. Do not expose PostgreSQL publicly without explicit approval and a security review. If a public endpoint is approved, verify its certificate and hostname with the PostgreSQL client; otherwise use a trusted runner on a private network and adapt the workflow. Do not weaken TLS verification. Use a connection URI without TLS override parameters; configure a trusted CA in the client if necessary.
5. In the upstream GitHub repository create environment database-backup. Set secrets BACKUP_DATABASE_URL, BACKUP_AWS_ACCESS_KEY_ID, BACKUP_AWS_SECRET_ACCESS_KEY. Set variables BACKUP_AGE_RECIPIENT, BACKUP_BUCKET, BACKUP_AWS_REGION. Never paste secrets into issues or chat. Restrict environment deployment to main and review access.
6. Run the workflow manually and verify successful upload before relying on the daily schedule (02:30 UTC). Weekly copies are made on Sunday, monthly copies on day 1; missed runs are not automatically backfilled.

## Recovery drill
Download ciphertext and checksum to an isolated trusted machine. Verify with sha256sum -c, decrypt with age -d -i recovery.key, inspect with pg_restore --list, and restore into a newly created isolated PostgreSQL 18 database using pg_restore --exit-on-error --no-owner --no-privileges. Never point the drill at production. Recreate required roles and privileges separately, verify migrations, tenant isolation, record counts and representative business operations. Record elapsed time and recovery point. Securely dispose of temporary plaintext.

Catalog inspection is not a full restore test. Logical dumps do not include cluster-wide roles, external object storage, application secrets or point-in-time recovery. Inventory these separately. Review workflow failures and missing backup dates daily. No backup is guaranteed until a successful export and isolated restore have been verified.
