# Alurelab

Alurelab lets merchants run separate storefronts on a shared commerce platform. The [Next.js application](frontend/src/) serves buyers and merchants. The [Laravel backend](backend/app/) handles orders, stock, shipping, and payouts.

## Automated checks

The backend suite needs a disposable PostgreSQL database. Use the isolated service in CI or point the test environment at a dedicated local database. The suite resets the schema. The frontend job checks ESLint and the production build. See the [workflow](.github/workflows/quality.yml) for the commands.

## What happens when a buyer abandons checkout?

A buyer reserves the last item but never pays. The store needs that item back in stock, even if the cleanup job runs more than once.

The [inventory service](backend/app/Services/InventoryService.php) checks the store and available quantity when reserving a variant. For expired holds, it locks the relevant rows inside a transaction, releases the stock, and updates pending orders and payments. The next cleanup pass skips reservations already marked as released.

| Event | Expected result | Code example |
| --- | --- | --- |
| A hold expires twice across two cleanup runs | Stock returns once | [Inventory reservation](backend/tests/Feature/InventoryReservationTest.php) |
| Payment arrives | Shipping, platform fees, and merchant proceeds are accounted for separately | [DOKU payment split](backend/tests/Feature/DokuPaymentSplitTest.php) |
| Delivery is confirmed | Escrow moves to the available balance once | [Escrow and payouts](backend/tests/Feature/EscrowReleaseAndPayoutTest.php) |

If a paid webhook arrives after cancellation, the [notification handler](backend/app/Http/Controllers/Api/DokuWebhookController.php) returns HTTP 409 with `requires_reconciliation` and logs the order ID. The order stays cancelled and escrow stays unchanged. An operator must reconcile the charge with the provider. This path does not issue a refund.

## Explore the implementation

- [Payment status synchronization](backend/app/Services/OrderPaymentSyncService.php)
- [Shipping integration](backend/app/Services/BiteshipService.php)
- [Buyer flow](backend/tests/Feature/BuyerFlowTest.php) and [merchant onboarding](backend/tests/Feature/SellerFlowSetupTest.php)

Use a local store with synthetic orders and sandbox credentials for development.

## Local setup

Start from a fresh clone with PHP 8.5 and Composer. Use an isolated development database.

```sh
cd backend
cp .env.example .env
composer install
php artisan key:generate
```

Set the database values to an empty PostgreSQL database and configure a local Redis instance. Keep payment and shipping integrations in sandbox mode.

```sh
php artisan migrate
php artisan serve --host=127.0.0.1
```

For the storefront, open a second terminal in `frontend/`. Copy `.env.example` to `.env.local`, point the API settings at the local server, then run `npm ci && npm run dev`.
