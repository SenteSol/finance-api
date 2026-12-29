# finance-api

A simple application that lets one track the loans given out to their clients

## Pre-requisites
- node version 24 (`nvm use`)
- MongoDB 6+

## Setup
- setup a `dev.env` and `test.env` in the config folder. follow the `.env.example` format
- setup the application with `yarn`
- Run the app with the command `yarn dev`
- App can be linted with `yarn lint`
- Tests are run on `yarn test`

## How interest works
- Open loans are charged interest every 30 days, at the loan's own rate, on the pending principal
- The job runs daily at 23:59 and once on startup, so runs missed while the server was down are caught up
- A payment restarts the 30 days

## Author

Paul Kayongo
