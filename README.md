# Alurelab

Alurelab lets merchants run separate storefronts on a shared commerce platform. The [Next.js application](frontend/src/) serves buyers and merchants. The [Laravel backend](backend/app/) handles orders, stock, shipping, and payouts.

## What happens when a buyer abandons checkout?

A buyer reserves the last item but never pays. The store needs that item back in stock, even if the cleanup job runs more than once.

The [inventory service](backend/app/Services/InventoryService.php) checks the store and available quantity when reserving a variant. For expired holds, it locks the relevant rows inside a transaction, releases the stock, and updates pending orders and payments. The next cleanup pass skips reservations already marked as released.

| Event | Expected result | Code example |
| --- | --- | --- |
| A hold expires twice across two cleanup runs | Stock returns once | [Inventory reservation](backend/tests/Feature/InventoryReservationTest.php) |
| Payment arrives | Shipping, platform fees, and merchant proceeds are accounted for separately | [DOKU payment split](backend/tests/Feature/DokuPaymentSplitTest.php) |
| Delivery is confirmed | Escrow moves to the available balance once | [Escrow and payouts](backend/tests/Feature/EscrowReleaseAndPayoutTest.php) |

## Explore the implementation

- [Payment status synchronization](backend/app/Services/OrderPaymentSyncService.php)
- [Shipping integration](backend/app/Services/BiteshipService.php)
- [Buyer flow](backend/tests/Feature/BuyerFlowTest.php) and [merchant onboarding](backend/tests/Feature/SellerFlowSetupTest.php)

Use a local store with synthetic orders and sandbox credentials for development.
