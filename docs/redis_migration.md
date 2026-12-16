# Moving standalone Redis to replicated Valkey

The target has one primary, a replica and automatic failover with cluster mode disabled. Use the [primary endpoint](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Endpoints.html) for every client, including reads. The application uses the existing Redis protocol, lock names, queue prefixes, scheduler IDs and Pub/Sub channels.

## Deploy the application first

Keep the existing endpoint and namespace. Check the URL in the secret store without printing it. Use `redis://` for plaintext and `rediss://` for verified TLS. Backend services now honor the scheme and percent-decode credentials. Use the default database (omit the path or use `/0`). Services keep using database zero, while the backoffice honors its URL path. Verify connectivity with the deployed credentials before rolling out.

With the same endpoint and compatible credentials, the application can roll forward or back normally. No key migration, queue pause or coordinated restart is needed for this release. The previous backend ignores TLS, so keep the new release when switching to a TLS-only endpoint.

## Switch endpoints in a maintenance window

1. **Rehearse** the transfer and rollback with synthetic jobs on the intended engine versions. Verify capacity, `noeviction`, TLS, permissions, backup recovery and failover. Local Valkey 8.1 rejected Redis 7.4 binary `DUMP` data during `RESTORE`. Validate the exact transfer method on the target.
2. **Stop new work.** Block ingress, external producers and automatic restarts. Record paused queues. Globally pause recurring queues with BullMQ `queue.pause()`. Let active tasks and downstream handlers finish. Allow ordinary workers to process pending jobs, then pause their queues too. Preserve remaining waiting and delayed jobs. BullMQ `drain()` deletes them.
3. **Stop all clients gracefully**, including workers and backoffice. Confirm zero active jobs and no lock holders. Keep the source isolated from writes. Take a protected backup. Record aggregate waiting, paused, prioritized and delayed counts and scheduler IDs. Never log Redis keys, values or credentials.
4. **Transfer the stopped dataset** to a clean target, preserving absolute expiration times, BullMQ metadata, pause flags and one-use claims. Wait for residual lock leases to expire before copying. Verify counts, expired entries and remaining lifetimes. Keep the same `REDIS_NAMESPACE_PREFIX` and `METRICS_QUEUE_NAME`. Update every `REDIS_URL` together.
5. **Restart with ingress blocked.** Check one scheduler per expected recurring queue (currently 15). Resume only queues paused for the migration. Verify lock contention, delayed notifications, metrics, Pub/Sub, socket re-registration and rate limiting. Reconcile missed retention runs. Reopen traffic and monitor queue age, memory, replication lag and connection failures.

**Rollback before target writes** by restoring the original endpoint everywhere, resuming the queues paused for migration and restarting against the source. Treat application startup as a write because it upserts schedulers. **After target writes**, stop all clients again and transfer current state back or reconcile changes before reopening. A stale snapshot can replay jobs or resurrect consumed verification state. Never run writers against both endpoints.

## If Redis loses state

- PostgreSQL keeps accounts, sessions and stored messages. In-flight phone and challenge verifications may need to restart. Losing [login proof claims](../apps/contact-service/src/routes/user/utils/ensureLoginSessionProof.ts) can allow reuse of an otherwise valid signed proof within its ±24 hour window. [Erase verification](../apps/user-service/src/routes/eraseUser/handlers/verifyAndEraseUser.ts) also loses its one-use marker. Rate limits and import quotas reset.
- Waiting and delayed notifications, offline buffers, socket fallbacks and unprocessed metrics can disappear. Reconnect sockets. Restart scheduler owners after a live wipe to [recreate recurring jobs](../packages/server-utils/src/repeatingTask.ts) and check missed runs. Restarting cannot recover lost one-off jobs.
- A lost lock can allow overlapping work. Check for duplicate effects after failover. Asynchronous replication can lose recent writes or deletes even without a complete wipe.
- Caches refill on demand. A failed short-link invalidation can leave a stale redirect for up to 24 hours. The backoffice bounds each cache call to one second and disables replay on reconnect. A command already sent can still take effect.
