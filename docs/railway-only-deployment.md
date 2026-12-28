# Railway-only deployment

Sewsiness is hosted on Railway. Do not deploy this repository to Vercel.

- The legacy manual Vercel deployment workflow has been removed.
- The root `vercel.json` disables all Vercel Git-triggered deployments for this repository, including automatic previews.
- Existing external Vercel project/account resources, secrets, DNS and GitHub authorization are not altered by this change. Verify external integration state separately if an old Vercel deployment or check appears.
- Railway configuration, database migrations and release guards are unchanged. Deploy only reviewed and tested source on Railway with explicit approval.

Vercel Git configuration reference: https://vercel.com/docs/project-configuration/git-configuration
