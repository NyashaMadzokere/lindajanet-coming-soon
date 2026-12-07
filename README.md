# Linda Janet — Coming Soon

A one-page waitlist for Linda Janet, a women's retail store. Visitors leave an email. You can read and download the list at `/admin`.

## Run it on your computer

```bash
npm install
```

PowerShell:

```powershell
$env:ADMIN_SECRET = "choose-a-long-secret"
npm start
```

Open http://localhost:3000. The list is at http://localhost:3000/admin.

Without `DATABASE_URL`, emails are saved in `data/subscribers.json` on this machine. That file is not committed.

## Put it on your GitHub

Use the **nyashamadzokere** account, not ecomplete.

1. Create an empty repository named `lindajanet-coming-soon` while signed in as nyashamadzokere.
2. From this folder:

```bash
git init
git add .
git commit -m "Add Linda Janet coming soon page"
git branch -M main
git remote add origin https://github.com/nyashamadzokere/lindajanet-coming-soon.git
git push -u origin main
```

## Deploy on Render

`render.yaml` creates one free web service. It does not create a database, because this Render workspace is already at the 25 service-and-database limit.

1. In the Render Dashboard, delete one service you no longer need. The Blueprint cannot be applied until a slot is free.
2. Choose **New → Blueprint**.
3. Connect the `NyashaMadzokere/lindajanet-coming-soon` repository.
4. Apply the Blueprint.

After the first deploy, open the web service → **Environment**. Copy `ADMIN_SECRET` and open `https://your-service.onrender.com/admin` with that secret.

Emails are written to the persistent disk at `/var/data`, so the list survives deploys and restarts. A `DATABASE_URL` still takes priority over that file if you add one later.

### Free plan limits

- The site sleeps after 15 minutes with no visitors. The first visit after that takes about a minute.
- A workspace can have at most 25 services and databases combined.
