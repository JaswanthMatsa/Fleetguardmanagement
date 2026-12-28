# Going back to a working version

**Website:** Cloudflare, Workers & Pages, the project, Deployments, choose the last good one, **Rollback**.

**Backend:** Render, the service, Events, choose the last good deploy, **Rollback**.

**Code:** `git revert <commit>` and push. Do not force-push. The checks run again and the reverted version is deployed.

If the API changed, roll back both the website and the backend.

## Database

Migrations only add things, and older code ignores what it does not know, so a code rollback needs no database change.

Back up before a risky change (the free plan keeps only 6 hours of history):

```bash
pg_dump "$DATABASE_URL" --format=custom --file=fleetguard.dump
```

Restore into a **new, empty** Neon project or branch, check it, and then point `DATABASE_URL` at it. Never restore over a database that is still in use.

```bash
pg_restore --no-owner --dbname="$NEW_DATABASE_URL" fleetguard.dump
```

For a mistake in the last 6 hours, Neon can also restore a branch to an earlier moment under **Backup & Restore**.
