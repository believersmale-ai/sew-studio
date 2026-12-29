# Railway website and application separation

Deploy the same tested revision to two services in the existing Railway project. Keep the current public service and database unchanged during staging.

## Application service

Connect the GitHub repository and use the same build and start commands as the existing Next.js service. Reference the existing PostgreSQL connection and required authentication secrets through Railway variables; never commit credentials. Set `SEW_APP_HOST=app.sewsiness.com` and attach the custom domain in Railway. Add the DNS record exactly as Railway instructs. The configured host redirects `/` to `/studio`.

## Public service

Keep `sewsiness.com` on the existing service. Do not set `SEW_APP_HOST` there. Preserve public shop, training registration and verification routes.

## Release gates

- Confirm `/studio` resolves and unauthenticated users reach the correct login.
- Verify host detection behind Railway's reverse proxy.
- Test host-specific sessions, OAuth callbacks, CSRF, payment callbacks and logout.
- Verify public pages and app routes remain functional; root routing alone is not full isolation.
- Run database migrations once per release, not concurrently from both services.
- Run build, regression and dependency security checks before promoting.
- Test iOS and Android on real devices; native packaging and signing are separate tasks.

Rollback by removing the new service's custom domain or reverting its deployment; do not delete the shared database.
