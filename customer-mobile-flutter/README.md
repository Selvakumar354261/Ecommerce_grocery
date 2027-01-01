# CHINNU customer app

Separate Flutter Android/iOS customer application using the existing CHINNU backend: a green shop with a moving festival scene, search, offers, categories, product details, basket, sign-in by mobile code, checkout with saved places and shop choice, orders with tracking, cancelling and ordering again, and an account page with saved places and shop addresses.

The festival shown is the one chosen on the **Festive animations** page of the workspace. Its drawings are made from the website's own drawings: run `frontend/scripts/festive-mobile.mjs` after changing those (the command is at the top of that file).

## Android phone testing

Start Docker from the repository root and connect an authorized USB-debugging Android phone:

```powershell
docker compose up -d --build
docker compose restart proxy
.\start-customer.ps1
```

The helper uses port 8080 through USB forwarding, builds on source changes and reuses the installed app otherwise. It installs alongside the delivery app with application ID `in.chinnu.chinnu_customer`. It does not erase the delivery app. Flutter is expected at `C:\Develop\flutter`.

For an emulator: `flutter run --dart-define=API_URL=http://10.0.2.2:8080/api/v1`.
For Wi-Fi, use your reachable backend IP and expose the proxy only on a trusted network. Release builds require an HTTPS backend; Android HTTP access is enabled only in the debug manifest.

## Boundaries

Stock, quantity validation, branch eligibility, delivery fees, account verification and order creation are backend-owned. Checkout totals are returned by `/checkout/branches`; old backends should be rebuilt before testing. Signed-in baskets use `/cart` and `/cart/merge` and require migration `0024`. Guest baskets survive app restarts in secure storage, merge on sign-in, and remain separate from account baskets on sign-out. Database version checks prevent overwriting another device's changes. On a product the quantity is chosen first and saved with its button; changes in the Basket step save immediately. Account baskets refresh when the app resumes or the shop is refreshed. Checkout forms remain in memory through OTP login. Session cookies and CSRF tokens use secure storage. OTP delivery depends on the backend's configured SMS mode; a development OTP appears only when explicitly returned by the development backend.

This is the first functional version, not a production release: physical-device end-to-end checkout and design review are still required. Product art is illustrative (not product photography). While the app is open it looks for order changes every 30 seconds and says so at the bottom of the shop. Push notifications, which also arrive while the app is closed, are not included: they need a Firebase project and a place on the backend to keep each phone's token. No live customer tracking, external payment gateway or road-routing API is introduced.

iOS source is included, but building/signing requires macOS with Xcode and Apple provisioning. Configure HTTPS, permissions, app icons, signing, backups, provider credentials and real SMS before release. iOS has not been built on this Windows machine.

Tests: `flutter test`; analysis: `flutter analyze`.
