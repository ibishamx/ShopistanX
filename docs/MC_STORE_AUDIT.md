# MC Store (mcfashionstore.com): how the Shopify store is used, and what Shopistan needs

Read on 18 Dec 2026 through the Shopify connector (Admin API, read-only).
Chrome could not be used because no computer is connected to the cloud
session, so this covers the store's data and settings, not screenshots of
each admin screen. No customer names, phone numbers or addresses were read.

## The store at a glance

| | |
| --- | --- |
| Plan, currency, time zone | Shopify plan, PKR, Asia/Karachi |
| Products | 203, almost all single-variant unstitched suits (Dhanak, embroidered, 3-piece), stock tracked, 2–6 photos, sale prices, SEO title and description, Shopify category fields (colour/pattern, fabric, sleeve length) |
| Collections | 8: New Arrivals, Unstitched 3-Piece, Embroidered, Lawn, Dhanak Winter, 2-Piece, Ready to Wear, Trending Now. Most sorted by **best selling** |
| Orders | 4,185, nearly all Cash on Delivery |
| Draft orders | 1,227, created by the COD form app for **forms customers started but did not submit** |
| Abandoned checkouts | 233 |
| Customers | 4,571, almost all phone-only (no email, no account) |
| Customer segments | 5 standard Shopify segments (never purchased, purchased more than once, abandoned in last 30 days, email subscribers, purchased at least once) |
| Discounts, redirects, webhooks | none |
| Pages, blog | Contact page; one blog |
| Policies | Contact, privacy, refund, shipping, terms |
| Menus | Main menu with a **Shop** dropdown listing collections; footer menu; customer account menu |
| Delivery | Domestic: one flat rate, Rs 250, named "Check Before Payment (Allow to Open Parcel)". International: Rs 5,300 |
| Location | One: Faisalabad |
| Sales channels | Online Store, Point of Sale, TikTok, Facebook & Instagram, Google & YouTube |

## Apps in use and what they do for the store

| App | Job it does |
| --- | --- |
| **RabbitROI** | The COD order form (about two in three orders). Saves UTM source, campaign, medium, id, landing page and buyer IP on each order. Saves unfinished forms as draft orders tagged `rabbitroi_cod_form-abandoned` |
| **WhatFlow Official API** | WhatsApp confirmation and status messages. Tags such as `⏳ ⚠ Confirmation Pending`, `✅ Order Confirmed`, `❌ Order Canceled`, `✓ Fulfillment Notified`, `wa-confirmed`, `wa-cancelled`, `WhatsApp: Not a User` |
| Robocall (tags `Robocall-Confirm`, `-Pending`, `-Cancel`, `-Call-Back`, `No Action`, `Not Initiated`) | Automated confirmation calls, most likely part of the WhatsApp/confirmation tooling |
| **PostEx**, **Sonic (Trax)**, **Leopards Courier**, **Universal Courier Pakistan** | Courier booking and tracking. Trax and PostEx carry most parcels |
| **DigiDokaan** (DigiKhata) | Bookkeeping and stock sync |
| Shopify Messaging | Email marketing |
| ChatGPT, Claude connector | AI assistants |

## How the team works (from 80+ order tags)

- **Confirmation calls by named staff.** Tags pair an outcome with an agent:
  `ok ali`, `no ans ali`, `pending ali`, `numbr bnd ali` (number off),
  `ok Hassan`, `no ans hassan`, `WhatsApp ali`.
- **Address checks:** `Complete Address`, `Partial Address`,
  `Incomplete Address`, `address ok`.
- **Duplicate orders:** `possible-duplicate`, `Duplicate Order`,
  `DUPLICATE DONT BOOK`, `CANCEL DUPLICATE`.
- **Several orders in one parcel:** `#MC4174 same h aik sath bhjna h`, and
  many like it.
- **Cancellation reasons typed by hand:** `cause of no budget`,
  `colour passand nhi aya`, `cause they're out if city`, `with no reason`,
  `baad me order kry gy`, `inka pichla order cancel h`, `invalid numbr`.
- **Courier choice per order:** `trax`, `PostEx`, `leopard krwana h`,
  `TCS krwana h inka parcel`, `post office bhjwana h`, `postex booked`.
- **Customer requests:** `WhatsApp per pic chaiye` (wants a picture first),
  `250 DC` (delivery charge), product-change notes.
- Payment status stays "pending" after delivery: cash received from
  couriers is not recorded in Shopify.

## What Shopistan already covers

COD order form with UTM and landing page; WhatsApp confirmation (click-to-chat
and Cloud API with Confirm/Cancel buttons); order tags, private notes, search
and bulk tagging; manual orders for WhatsApp/Instagram sales; shared return
risk score and hold rules; RTO analytics by city, product, courier, campaign
and hour; courier payment reconciliation from CSV; products with type, vendor,
tags, SEO, sale price, stock tracking; manual and automatic collections; Shopify
product import; storefront design based on the MC Store theme; customers list;
dispute record; one-command hosting.

## Gaps, in build order

| # | Gap | Replaces |
| --- | --- | --- |
| 1 | **Confirmation desk**: staff accounts for agents, assign orders, log each call (confirmed, no answer, number off, call back, wants picture on WhatsApp), attempt count, structured cancel reasons | `ok ali` / `no ans hassan` tags and typed reasons |
| 2 | **Duplicate detection, address check, ship-together** | `possible-duplicate`, `Partial Address`, `#MC… same h` tags |
| 3 | **Abandoned COD forms** saved before submit, with WhatsApp recovery | RabbitROI's abandoned drafts |
| 4 | **Pages and policies, Shop dropdown menu, best-selling sort** | Online Store pages, policies, menus |
| 5 | **Product feeds** for Facebook & Instagram, TikTok and Google | Shopify sales channels |
| 6 | Courier booking and tracking (PostEx, Trax, Leopards, TCS) | Courier apps. Needs merchant API keys to verify |
| 7 | Robocall and SMS confirmation | Robocall tool. Needs a voice/SMS provider account |
| 8 | Shipped/delivered WhatsApp messages | WhatFlow "Fulfillment Notified". Needs WhatsApp Business account |
| 9 | Abandoned checkouts from the cart, customer detail pages and segments | Shopify abandoned checkouts, customers, segments |
| 10 | Bookkeeping (cash in, expenses, profit) | DigiDokaan |
| — | Point of Sale, international shipping, email marketing | Not planned until asked: MC Store's orders are domestic COD |
