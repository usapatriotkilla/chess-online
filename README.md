# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## Chess cosmetics

The shop and collection use Supabase tables and RPCs created by the ordered SQL
migrations in `supabase/migrations`. Apply all migrations in filename order,
including `202612220006_chess_cosmetics_catalog_cleanup.sql` and
`202612220007_chest_rewards_and_admin_unlock.sql`, before opening chests or
equipping cosmetics. Chest prices, rarity odds, inventory updates, duplicate
compensation, admin grants, and loadout changes are validated in database
functions; never award chest contents in the browser.

The standard loadout includes six piece types, a board theme, a capture effect,
a global piece style, and a global piece color. New profiles receive the
classic defaults; other global styles and colors can be obtained from chests.
In online games each player's selected visual styles are sent to the room so
both clients render them.

## Public deployment

The app and its Socket.IO game server are deployed together as one Node service
using `render.yaml`; a static-only deployment cannot host online rooms. When
creating the Render Blueprint, set `VITE_SUPABASE_URL`,
`VITE_SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Use the
values from the local environment files, and keep the service-role key only in
the host's secret environment settings. Add the generated site URL to the
Supabase Auth redirect URL allowlist.

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.
