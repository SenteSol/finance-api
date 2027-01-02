# finance-api

A simple application that lets one track the loans given out to their clients

## Pre-requisites
- node version 24 (`nvm use`)
- MongoDB 6+

## Setup
- setup a `dev.env` and `test.env` in the config folder. follow the `.env.example` format
- use a local database in both. The tests delete everything in theirs, so they only start if it is on `localhost` with `test` in its name
- setup the application with `yarn`
- Run the app with the command `yarn dev`
- App can be linted with `yarn lint`
- Tests are run on `yarn test`, and at least 98% of the lines must be covered
- `yarn test:e2e` starts the real server on a database of its own and follows a lender through it
- `yarn format` formats the code

## How interest works
- Open loans are charged interest every 30 days, at the loan's own rate, on the pending principal
- The job runs daily at 23:59 and once on startup, so runs missed while the server was down are caught up
- A payment does not move the interest date. Interest that fell due by the day of the payment is charged first
- Payments cover unpaid interest first, then the principal
- Deleting a payment puts the money back on the loan. Interest already charged since that payment is not recalculated

## How amounts are stored
Amounts are stored as text, such as `$1,000.00`, and as whole cents next to it, such as `amountCents: 100000`. The cents are worked out from the text on every save, so only ever change the text. Loans saved before this only have the text until they are saved again

## How repayment plans work
- A plan is optional: a number of repayments, every 7 days (`weekly`) or every 30 days (`monthly`, to match the interest)
- It covers the whole loan when it starts the day the loan was given. A plan added later covers what is left, with unpaid interest due first
- The due date, schedule and what is late are worked out whenever a loan is fetched. Setting a plan never changes the balance

## Lists
Clients, loans and a loan's payments can be fetched one page at a time, newest first:

`GET /finance/manager/email?page=1&limit=10&search=acme`

- The answer is `{ items, total }`. `limit` is 10 by default and 100 at most
- `search` works for clients and loans, and finds records that contain every word
- Loans can be filtered by `status` (`open`, `late` or `cleared`) and `currency`, and clients by `loans` (`open` or `none`)
- Without a `page`, the whole list is sent

## Releasing
Pull requests collect in `develop` without changing the live app. To publish them all at once, open **Actions > Release** on GitHub, choose **Run workflow** and keep the branch set to `develop`. Pick patch for fixes, minor for new features, or major for big or breaking changes; the first release is `v1.0.0`. Once the checks pass, it merges `develop` into `main` and lists what went out. Railway then deploys `main`. If a change also needs the app, release this first.

## Author

Paul Kayongo
