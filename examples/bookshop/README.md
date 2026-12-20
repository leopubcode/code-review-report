# Bookshop example

A small bookshop (tRPC server, React front end, repositories and services, SQL migrations) to try the report on. It isn't meant to be installed or run: the report only reads its sources.

`main` has the shop as it was. The [`example-bookshop`](../../../../tree/example-bookshop) branch adds book reviews and discount codes, with changes for every built-in plugin to find:

| Plugin | What the branch changes |
| --- | --- |
| `sqlSchemaChanges` | A migration that creates `reviews`, alters `orders` and drops `legacy_carts` (destructive) |
| `packageChanges` | Adds and upgrades dependencies, removes `moment`, adds a `migrate` script |
| `cleanArchitecture` | Adds `ReviewModel`, `ReviewRepository` and `DiscountService`; modifies `OrderModel`, `OrderRepository` and `OrderService` |
| `trpcServer` | Adds a `reviews` router and `orders.cancel`, renames `books.byId` to `books.get` and removes `orders.history` (breaking), changes the input of `orders.create` |
| `trpcClient` | Front-end files that start or stop calling operations, including one the server doesn't define (`orders.validateDiscount`) |
| `envVariables` | `DISCOUNT_SECRET` and `VITE_REVIEWS_ENABLED` are added, `LEGACY_CART_URL` is removed |
| `analyticsEvents` | A new `Review Submitted` event, a modified `Checkout Submitted` and a new `identify` call |
| `reactComponents`, `reactForms` | `ReviewForm` (a form through `ui/Form.tsx`) and `ReviewList` are added, `App`, `BookDetails` and `CheckoutForm` are modified, `OrderHistory` is removed |
| `logCalls` | A leftover `console.log` and new `logger` calls |
| `todos` | A `TODO` and a `FIXME` |
| `lineMatcher` | An `as any` and a `@ts-expect-error` |

## Running it

From the root of this repository, with [Graphviz](https://graphviz.org/download/) installed:

```sh
npm install
npm run build
git switch example-bookshop
cd examples/bookshop
npm run review     # node ../../dist/cli.js --plugin ./review-plugins.mjs -o review.html
open review.html   # or xdg-open on Linux
```

The report compares the branch with where it left `main`, and only looks at this directory, since that's where it runs. [`review-plugins.mjs`](review-plugins.mjs) loads every built-in plugin; in your own project, import them from `code-review-report/plugins`.

## Changing the example

Make changes to the starting point on `main`, then rebase `example-bookshop` onto it, so the branch keeps only the feature's changes.
