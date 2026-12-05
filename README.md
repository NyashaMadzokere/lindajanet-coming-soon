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

`render.yaml` creates a free web service and a free Postgres database in Frankfurt. The service reads `DATABASE_URL` from that database, so emails survive restarts and the free-tier spin-down.

1. In the [Render Dashboard](https://dashboard.render.com), choose **New → Blueprint**.
2. Connect the `nyashamadzokere/lindajanet-coming-soon` repository.
3. Apply the Blueprint.

After the first deploy, open the web service → **Environment** and copy `ADMIN_SECRET`. Visit `https://your-service.onrender.com/admin` and paste that secret to see or download the emails.

The public page is the service URL Render gives you.

### Free plan limits

- The site sleeps after 15 minutes with no visitors. The first visit after that takes about a minute.
- A free Postgres database expires **30 days** after it is created, then Render deletes it after a 14-day grace period. Download the CSV from `/admin` before that, or upgrade the database to a paid plan if the shop is still closed.
- Each Render workspace can have only one free Postgres database.
