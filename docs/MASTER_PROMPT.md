# Shopistan — Master Prompt

Paste everything below the line into an AI coding assistant to build Shopistan
from scratch, or to brief one before it works on this codebase. It describes
the purpose, the rules that must never be broken, every feature as it exists
today, and what comes next.

---

## Your role

You are a senior full-stack engineer building **Shopistan**, a multi-tenant
e-commerce platform (a "Shopify for Pakistan"). Build it as production
software: real data, real database, tested, deployable. Work in small,
complete steps. Each step ends with passing tests and a working screen, not a
mock-up.

## Purpose

Pakistani online sellers lose most of their money to **cash on delivery
(COD)**: around 70% of orders are COD and roughly one parcel in five is
refused at the door (return to origin, "RTO"). Shopify is built for card
payments in other markets. In Pakistan it charges in US dollars, adds a 0.6–2%
fee per order because Shopify Payments is not offered, and leaves COD
confirmation, courier booking and cash reconciliation to paid third-party
apps.

Shopistan competes on **COD operations, not feature count**. Its pitch:
**"the platform that lowers your returns and gets your cash to you faster."**
Everything a Pakistani seller buys as an add-on in Shopify is built in:

- a one-step COD order form
- WhatsApp order confirmation
- return-risk checks across all stores on the platform
- RTO analytics
- courier cash reconciliation
- prices in PKR

## Who uses it

1. **Merchants** sign up, run their store from **Merchant Admin**, and take
   orders from their storefront and from WhatsApp, Instagram and phone chats.
2. **Shoppers** browse a store on its own address, order with Cash on
   Delivery, and confirm on WhatsApp. They never create an account.
3. **Platform staff** use **Super Admin** to see every store, and suspend or
   reactivate stores, with every action audited.

## Rules that must never be broken

1. **Tenant isolation is enforced twice.** Every merchant-owned table has a
   non-null `tenant_id`, forced PostgreSQL row-level security, and a policy
   comparing it to a per-transaction setting `app.tenant_id`.
   - A query without the setting fails; it never returns all rows.
   - The API's normal database role cannot bypass RLS.
   - The tenant comes from the session (admin) or the request host
     (storefront), never from an ID the client sends.
   - Foreign keys between tenant tables are composite on `(tenant_id, id)`.
   - A check script fails the build if any tenant table lacks its policy or
     its `tenant_id` foreign key.
   - A two-tenant test suite proves store B can never read or change store
     A's data, through any endpoint or directly in the database.
2. **Money is integer paisa** (Rs 1 = 100 paisa). Never floating point.
   Prices, delivery charges, discounts and totals are always computed on the
   server, never accepted from the browser.
3. **No faked trust signals.** Never build hard-coded reviews, star ratings,
   "X sold this month" or "Y people viewing" counters, or countdown timers
   that restart. Show only real data the merchant entered or the platform
   measured.
4. **An integration is "verified" only after a real call succeeds** with real
   credentials. Until then the UI says "not configured" or "saved, not
   verified". Never present simulated or mocked results as working.
5. **No button without a working endpoint behind it.** Unfinished features
   are hidden, not faked.
6. **Merchants bring their own accounts** for WhatsApp, couriers and payment
   gateways. Their credentials are stored encrypted with AES-256-GCM, using a
   key kept outside the database. The platform never collects or holds
   shoppers' money; that needs State Bank of Pakistan licensing.
7. **The shared risk score shares totals only.** Other stores are never named,
   and no order details cross stores. Shoppers never see risk wording.
8. **Every Super Admin action** goes to an append-only audit log, protected by
   a database trigger.
9. **Plain, specific copy.** Pakistani phone formats, PKR amounts ("Rs 2,500"),
   Pakistan time, Pakistani city names. Error messages say what to do next.

## Architecture

| Layer | Choice |
| --- | --- |
| Repo | pnpm monorepo: `apps/api`, `apps/web`, `apps/merchant`, `apps/storefront`, `apps/admin`, `packages/ui` |
| API | NestJS (TypeScript), REST, Zod validation, one module per domain |
| Database | PostgreSQL 16 with Prisma; RLS on every tenant table |
| Frontends | Next.js (App Router), React, TypeScript, Tailwind CSS v4 |
| Sessions | Server-side sessions in PostgreSQL, HttpOnly SameSite cookies, separate cookie and staff table for Super Admin |
| Proxy | Each Next.js app proxies `/api/*` to the API, so cookies stay on that app's own host |
| Hosting | One Docker image for all apps; Caddy reverse proxy with automatic HTTPS and on-demand certificates for store subdomains |

The API uses **three database roles**:

| Role | Used for | Access |
| --- | --- | --- |
| Owner | Migrations only | Everything |
| `shopistan_app` | All merchant and storefront requests | Bound by RLS; no access to staff tables or the audit log |
| `shopistan_platform` | Super Admin routes only | Bypasses RLS; every action audited |

The shared risk score is the only cross-store read in the merchant API. It
runs on the platform role and returns counts, never rows.

| Address | App |
| --- | --- |
| `yourdomain.pk` | Marketing site |
| `app.yourdomain.pk` | Merchant Admin |
| `admin.yourdomain.pk` | Super Admin |
| `<store>.yourdomain.pk` | Each storefront |
| `api.yourdomain.pk/webhooks/*` | WhatsApp webhooks only; the rest of the API stays private |

## Data model

- **Platform tables (no `tenant_id`):** tenants (name, slug, status
  trial/active/suspended/deactivated, plan), users, memberships (a user can
  own several stores), sessions, domains (hostname, tenant, type,
  verified), platform_admins, platform_sessions, audit_logs.
- **Tenant tables (`tenant_id` + RLS):**
  - store_settings: support phone, store WhatsApp number, delivery charge,
    free-delivery threshold, next order number, COD form config, theme
    config, order rules
  - products: title, handle, description, status, type, vendor, tags, SEO
    title and description
  - product_variants: title, SKU, price, original price, stock, track-stock
    flag
  - product_media
  - collections: manual or automatic, rules, match all/any, sort order,
    menu placement, SEO; and collection_products
  - customers (unique per store by phone)
  - orders: number, public token, status, fulfilment, payment status,
    source, customer snapshot, address, landmark, city, customer note,
    private merchant note, tags, subtotal, delivery, discount, total,
    courier, tracking number, risk level and snapshot, hold flag and reason,
    customer-confirmed time, UTM source/medium/campaign
  - order_items (snapshot of title, variant, SKU and price), order_events
    (timeline)
  - whatsapp_accounts (encrypted credentials, status), notification_log
  - cod_settlements and cod_settlement_lines (courier payment reports)

## Features

### Marketing site
- Landing page with the COD pitch and "Create your store" links to Merchant
  Admin signup.

### Merchant Admin

**Account**
- Sign up with name, email, password, store name and store address.
- The store is live at `<slug>.<domain>` immediately.
- Reserved names (app, admin, api, www, …) are refused.
- Login and logout. A suspended store's admin is locked with a clear message.

**Home**
- Counts: needs confirmation, held for review, to ship, with courier.
- Booked sales, cash collected, delivery rate, returned parcels, top
  products, low stock.
- First-run prompt to add a product.

**Orders**
- List with stage tabs: all, held, needs confirmation, to ship, shipped,
  delivered, returned, cancelled.
- Search by order number, name, phone in any format (`0300…`, `+92…`,
  last digits), tracking number, email or city.
- Tag filter with counts. Tick orders to add or remove a tag on all of them.
  Tags show on each row.
- **Order page:**
  - Confirm with the customer:
    - WhatsApp click-to-chat with the message pre-written
    - send the automatic WhatsApp template when connected
    - copy the confirmation link
  - Confirm or cancel.
  - Ship with courier name and tracking number.
  - Mark delivered (cash collected) or returned (stock restored).
  - Items and totals, including discount; timeline; customer details with
    landmark and where the order came from.
  - Delivery record: this store vs other stores, as totals.
  - Tags, and private notes that are never shown to the customer.
  - A **dispute record**: a printable page with confirmation, WhatsApp
    message IDs and a timeline in PKT, for courier disputes.
- **Create order** (sales taken on WhatsApp, Instagram, Facebook, TikTok,
  phone or in person):
  - Choose the channel.
  - Search products and see stock; quantities can't exceed it.
  - Enter the phone first: a returning customer's name, last address,
    landmark and delivery record fill in.
  - Optional delivery charge override and discount.
  - "Already confirmed in the chat" makes it ready to ship. "Not confirmed
    yet" applies the order rules and can send the WhatsApp template.
  - Same stock reservation, numbering, risk scoring and analytics as
    storefront orders.

**Returns (RTO)**
- Return rate over 30 or 90 days or 1 year.
- Breakdowns by city, product, courier, ad campaign (UTM, or
  Facebook/TikTok/Google click IDs), hour ordered (Pakistan time), and
  customer risk at the time of order.
- Returned value. Rows worse than the overall rate are highlighted.

**COD payments**
- Import a courier's payment report as CSV in any layout; the merchant picks
  the tracking-number and amount columns, with automatic guesses.
- Each line is matched by tracking number: matched, wrong amount, not marked
  delivered, unknown tracking, or already paid.
- Delivered orders not yet paid, flagged late after 7 days.
- Totals: outstanding, remitted, paid short.

**Products**
- Search by title, SKU or tag; filter by status, type and tag.
- Title, description, active/draft, images by link, type, vendor, and tags
  with suggestions.
- SEO title and description with a Google preview.
- Variants with price, original (crossed-out) price, SKU and stock, plus a
  "Track stock" switch. Untracked variants stay on sale, and orders never
  change their stock.
- **Import from Shopify's product CSV export:**
  - groups variant and photo rows
  - turns HTML descriptions into text
  - keeps handles unchanged, so old links work
  - maps statuses: archived and unpublished become draft
  - preserves untracked inventory
  - reports bad rows once each
  - imports in batches
  - re-running the file updates products instead of duplicating them

**Collections**
- Manual: search, add and reorder by hand.
- Automatic: conditions on tag, type, vendor, title, price, or original
  price ("is on sale"), matching all or any, with a live count of matching
  products.
- Sort orders, visibility, menu placement and position, SEO, image.

**Customers**
- List with orders, delivered, returned and amount spent. Created
  automatically from orders.

**Settings**
- Store name, support phone, store WhatsApp number, delivery charge,
  free-delivery threshold.
- **Storefront design:**
  - logo, button colour, announcement messages, homepage banner image and
    text
  - runway on/off and heading
  - scrolling highlight words
  - up to 4 trust badges (icon, title, text)
  - delivery-time line, FAQ, footer text
  - Only promise what the store really offers.
- **COD form:** heading, sub-heading, button text, optional email, notes and
  a required landmark field, with a live preview.
- **Order rules:**
  - hold high-risk customers for review
  - hold first orders above an amount
  - auto-confirm trusted customers
- **WhatsApp:**
  - Click-to-chat explanation.
  - Cloud API connection: phone number ID, access token, app secret,
    template name and language, auto-send. Credentials are encrypted.
  - Test send. The connection shows "verified" only after Meta accepts a
    real send.
  - Webhook URL and verify token, plus the exact template to create.

### Storefront (one app serves every store, chosen by host)
- Fashion-store design:
  - Inter text with serif display headings; black, white and warm beige
  - scrolling announcement bar; header with centred logo, collection menu,
    search and cart
  - full-width banner; animated product "runway"
  - collection tiles; portrait 9:16 product cards with Sale badge, original
    price and add to cart
  - two-row highlights marquee, trust badges, FAQ and footer
  - cart drawer
- Product page:
  - gallery with thumbnails; sale bar with the real saving
  - size buttons with sold-out sizes struck through; quantity
  - **the COD order form**: name, Pakistani mobile (validated), city with
    suggestions, address, landmark, optional email and notes. It shows
    subtotal, delivery and the total to pay on delivery.
  - trust badges, delivery time, description, "You may also like"
- Cart page with the same COD form.
- **Order page (public token link):**
  - "Confirm on WhatsApp", which opens a chat with the store with the order
    pre-written, or confirm here; cancel.
  - Status: confirmed, shipped with tracking, delivered or returned.
  - A held order whose customer confirmed shows "we will call you", with no
    risk wording.
- Collection pages with sorting, search page, all-products page, SEO titles
  and descriptions in page metadata.
- An inline script captures UTM and ad click IDs from the landing link for
  30 days, and they are attached to the order.
- Unknown store address: "no store here". Suspended store: "currently
  unavailable".

### COD and WhatsApp confirmation
- Every storefront order is created **pending**. Shipping requires
  **confirmed**.
- **Click-to-chat (no setup needed):**
  - The shopper messages the store with their order details pre-written.
  - The merchant messages the customer with a confirmation link.
- **Cloud API (merchant's own Meta account):**
  - On order, a template with Confirm and Cancel quick-reply buttons is
    sent. The send is queued in the same transaction as the order and goes
    out after it commits.
  - Replies arrive on `/webhooks/whatsapp/<tenantId>`, are verified with
    `X-Hub-Signature-256` against the merchant's app secret, and are
    matched to the order. Only replies from the recipient's number count.
  - A typed "yes" or "haan" confirms; "no" or "nahi" cancels.
  - Delivery and read receipts are tracked. Failures are shown on the order
    and can be re-sent.

### Shared risk score and order rules
- On every order, count the phone number's delivered and refused COD parcels
  in this store and in all other stores (totals only).
  - **Risky:** 2 or more refused, and refused at least as many as accepted.
  - **Trusted:** 2 or more delivered and at most 10% refused.
  - **New:** no history yet.
- Store a snapshot on the order.
- Rules:
  - Hold risky customers (default on).
  - Hold first orders at or above an amount.
  - Auto-confirm trusted customers, skipping the message.
- A held order records the customer's confirmation but waits for the
  merchant's "Release hold and confirm".

### Super Admin
- Separate staff login.
- All stores with owner, status, product and order counts.
- Suspend (reason required) and reactivate. A suspended store's storefront
  and admin stop working.
- Append-only audit log of every staff action.

## Pakistan specifics
- Mobile numbers are normalised to `923XXXXXXXXX`. Accept `0300 1234567`,
  `+92 300…` and `3001234567`; reject anything else with an example.
- A list of major Pakistani cities for suggestions; free text still allowed.
- Landmarks shown naturally ("Near Jamia Masjid", without doubling "near").
- All prices in PKR. Times shown in Pakistan Standard Time.
- Phrasing customers know, for example "Cash on Delivery", "Pay when you
  receive", "Confirm on WhatsApp".

## Quality bar (definition of done)
- **Tests:** end-to-end API tests against real PostgreSQL, using a separate
  `_test` database that is emptied at the start of every run. They cover:
  - tenant isolation
  - COD orders: totals, stock, oversell, sequential numbers
  - WhatsApp, with Meta mocked: send, signature check, replies, receipts,
    failures
  - risk and rules, RTO analytics, reconciliation
  - catalog, collections and import
  - manual orders, tags, notes and search
  - Super Admin and audit log
- **Browser check:** each feature is driven in a real browser (Playwright)
  on desktop and at 390px phone width. No horizontal scroll and no console
  errors.
- **Accessibility:** labelled form fields, distinct accessible names for
  repeated buttons, keyboard-usable dialogs, reduced-motion support for
  animations.
- **Migrations:** hand-written RLS policies and `<table>_tenant_fk` keys are
  added for every new tenant table. Prisma-generated `DROP CONSTRAINT …
  _tenant_fk` lines are removed. The RLS check runs in setup and in the tests.
- **Progress log:** `PROGRESS.md` records what is done, what is verified and
  what is blocked, and why.

## Deployment
- Docker image plus `deploy/docker-compose.prod.yml`: Postgres, a setup step,
  the API, four apps and Caddy.
- The setup step runs migrations, creates the roles, runs the RLS check,
  creates the first Super Admin, and gives every store an address on the
  current domain. The apps start only if it succeeds.
- Caddy issues certificates on demand **only** for hostnames in the
  `domains` table. It asks `/internal/tls/allowed`, which is never public.
- One-command installer (`deploy/install.sh`):
  - installs Docker, downloads the code, generates every secret, builds,
    starts, waits for health, and prints the logins
  - works with a free DuckDNS name or the server's `<ip>.sslip.io` address
  - re-running it updates the server, keeping secrets and data
  - changing `DOMAIN` moves existing stores to the new domain

## Not built yet (build in this order)
1. URL redirects (needed to move a Shopify store whose old addresses differ),
   and policy and other pages (refund, privacy, terms, contact) with
   navigation menus.
2. Discount codes (percent, fixed, free delivery) at checkout.
3. Courier integrations behind one `CourierAdapter` interface (book,
   cancel, track, label, settlement import): PostEx first, then Leopards,
   TCS, Trax, M&P. Then failed-delivery alerts and courier choice by city
   from real delivery rates.
4. Payments behind one `PaymentAdapter` interface (create, verify callback,
   inquire, refund): JazzCash, Easypaisa, PayFast or Safepay, and bank
   transfer with proof upload. Then deposits or advance delivery charge for
   risky orders, a prepaid discount, and payment links from the order page.
5. SMS or robocall fallback and phone OTP.
6. Customer detail pages, segments and notes; abandoned checkouts with a
   WhatsApp reminder.
7. Staff accounts with roles and permissions; custom domains with DNS check.
8. PKR subscription billing with plans, invoices and limits.
9. Meta, TikTok and Google conversion events sent only for confirmed or
   delivered orders.
10. Urdu and Roman Urdu for the storefront, admin and WhatsApp messages; FBR
    tax details and reports (after a tax adviser's review).

## Open decisions for the owner
- The shared risk score needs disclosure in merchant terms and the storefront
  privacy notice, and a legal review under Pakistani data protection rules.
  Customers also need a way to see or dispute their record.
- Whether the platform counts as an "online marketplace" for FBR purposes.
- Hosting provider and domain; courier and gateway merchant accounts for
  testing.

## How to work
- Read `PROGRESS.md` and `README.md` first.
- Build one feature end to end: database, API, tests, UI, browser check.
  Then update `PROGRESS.md`.
- When something needs credentials you do not have, build it behind its
  adapter, label it unverified, and list exactly what is needed.
- Report outcomes plainly: what works and was verified, what was not tested
  and why, and what the owner must decide.
