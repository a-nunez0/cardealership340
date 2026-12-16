# CSE Motors

CSE Motors is a used-car dealership demo for CSE 340. Visitors can browse featured
vehicles, filter by category, and open listings to see photos, specifications, price,
and availability. Staff can maintain listing details from a protected inventory page.

Live demo: https://cardealership340-k8wn.onrender.com

Final presentation: https://youtu.be/1rZK_KoYXeI?si=tUSY3TpprVmjSzEj

## Local setup

1. Install Node.js 22 or later and create a PostgreSQL database.
2. Run `npm ci` and copy `.env.example` to `.env`.
3. Set `DATABASE_URL` to your database connection string. Generate a session secret
   with `openssl rand -hex 32` and put it in `SESSION_SECRET`.
4. Run `npm run db:setup` to create the tables.
5. Set `DEMO_PASSWORD` in `.env` to the password provided with the assignment if you
   want the three demo accounts. Run `npm run db:seed` to add sample inventory.
   With `DEMO_PASSWORD` set, this also creates demo accounts whose emails are unused.
6. Run `npm run dev` and open [localhost:3000](http://localhost:3000).

## Deploy on Render

1. In the Render dashboard, create a Postgres database in the same region and
   workspace as your existing web service. Copy its **Internal Database URL**.
2. In the web service's **Environment** tab, add `DATABASE_URL` with that URL,
   `NODE_ENV` with the value `production`, and `SESSION_SECRET` with a generated
   secret (at least 32 bytes). Set `DEMO_PASSWORD` to the test password specified
   in the assignment to enable demo accounts.
3. In the web service's **Settings**, set **Build Command** to `npm ci` and
   **Start Command** to `npm run start:render`. Deploy the latest commit.
4. Open the service's public URL and check the featured listings and demo logins.

The Render start command creates the tables and adds the sample inventory once.
It also creates missing demo accounts whenever a demo password is configured.

## Roles and demo accounts

| Role | Demo email | Permissions |
| --- | --- | --- |
| Customer | customer@csemotors.example | Browse inventory, manage own reviews, submit service requests and view history and service notes. |
| Employee | employee@csemotors.example | Edit inventory, moderate reviews, manage inquiries and service requests, and add service notes. |
| Owner | owner@csemotors.example | All employee permissions, plus manage vehicles, categories, user roles and operational totals. |

## Database schema

Entity relationship diagram generated from the live PostgreSQL database using pgAdmin 4 (captured from the ERD canvas because the image export omitted relationship lines).

![Database ERD](erd.png)

[`db/schema.sql`](db/schema.sql) defines the schema. Each vehicle belongs to a category
and may have multiple photos. Deleting a vehicle cascades to its photos. When an owner deletes a category, its vehicles are reassigned to the protected Others category before deletion. Accounts store bcrypt
password hashes and a role. PostgreSQL also stores the Express sessions.

## Implemented workflows

- Public contact and guest service forms save inquiries and redirect after submission.
- Signed-in service requests use `service_requests` for account-linked history and the
  submitted → in_progress → completed workflow. Guest service inquiries remain in
  `inquiries` because they do not have an authenticated account. Their inbox statuses
  (new, in_progress, closed) track communication rather than repair progress.
- Signed-in users are directed to their service history when opening the Service page.
- Owners and employees can review inquiries and update their status at `/staff/inquiries`.
- Owners can add vehicles and categories; staff can edit inventory and owners can delete vehicles.
- Public inventory shows available vehicles only; staff can manage all statuses.
- Run `npm test` for automated regression tests.

## Known limitations

- The free Render service may experience cold starts and its database is subject to free-plan expiration.
- Sample inventory uses illustrative vehicle photos. Photo credits and source links
  appear on the listing pages.

## Project progress checklist

Implementation and final manual testing:
- [x] MVC, PostgreSQL, EJS and Express
- [x] Login, registration, password hashing and sessions
- [x] Role-based access and CSRF form tokens
- [x] Vehicle create/read/update/delete and server validation
- [x] Category creation and browsing
- [x] Custom 404 and 500 responses
- [x] Peer review: inquiry inbox and status management
- [x] Peer review: redirect after inquiry submission
- [x] Peer review: available-only public inventory
- [x] Peer review: automated tests, CI and README refresh
- [x] Public inventory pagination (eight vehicles per page)
- [x] One-time flash messages for successful staff actions
- [x] Verify CI and deployed workflows on Render
- [x] Compare remaining features with original assignment rubric
- [x] Category edit/delete
- [x] Customer reviews and staff moderation
- [x] Authenticated service history and status progression
- [x] Staff service notes and operational totals
- [x] Owner user role management
- [x] Generate pgAdmin ERD and add it to the repository
- [x] Record presentation and submit deliverables

Final demo: sign in as a customer, open a vehicle review page, submit a review and service request; sign in as employee to advance the request and moderate reviews; sign in as owner to manage categories and user roles. The assignment demo password is configured through DEMO_PASSWORD.
