# Backup and recovery

Confirm a recovery point and recovery time objective with the hosting owner. Keep encrypted PostgreSQL backups outside the application host and restrict who can restore them. Store runtime secrets in the approved secret manager. Preserve the Etsy token encryption key separately so an authorized restore can decrypt existing grants.

Use a PostgreSQL SSL connection profile and an access-controlled password file or secret-injected authentication. Export using the custom format and write the archive to the approved backup destination.

```sh
PGSERVICE=kazlytics-backup pg_dump --format=custom --file=kazlytics.dump
pg_restore --list kazlytics.dump
PGSERVICE=kazlytics-restore pg_restore --no-owner --dbname=kazlytics_validation kazlytics.dump
```

Restore into an empty, isolated validation database before scheduling cutover. Check migration history, schema, sample row counts, tenant ownership, sign-in, shop data and worker processing. Review jobs and notifications before re-enabling workers. Redis holds queues and temporary state and needs a separate recovery decision based on the chosen service. The production restore and cutoff timing require a rehearsal on the approved hosting environment.

## Phase 9 local rehearsal

Restored a PostgreSQL custom-format archive into a separate validation database in the local Compose stack on 2026-12-07. Source and restore each had one account, one shop, and 11 applied migrations. The restored database also accepted the query-plan checks in the performance report. Repeat the application and worker smoke tests after restoring on the approved host.

Phase 9 adds no migrations. When rolling back to an earlier compatible image, preserve the database and Prisma migration history. If schema compatibility cannot be maintained, stop writes and workers, restore the pre-deploy backup into a validation database, and confirm recovery before cutover. Confirm the accepted data-loss window before restoring.

## Single-container data

The named volume in [compose.yaml](../../compose.yaml) contains PostgreSQL data, Redis append-only files and generated instance secrets. Keep the volume when updating or replacing the container. Back up the secrets securely with the application configuration. The workspace uses a PostgreSQL 16 data directory and Redis 7.2 files.

For a consistent volume snapshot, stop the container cleanly before taking the snapshot. For an online PostgreSQL backup, run a custom-format dump through the container and transfer it to approved storage. Restore logical dumps in a separate validation environment before cutover. Existing multi-service data needs a logical PostgreSQL restore by the operator into a fresh standalone volume. Preserve provider encryption keys and reconcile queued work before replacing the old deployment.
