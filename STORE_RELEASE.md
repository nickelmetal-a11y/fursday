# Store release: Android and Apple (owner started 2026-12-31)

Shared handoff for every Claude instance. **This repo is public: never write passwords, keys, reviewer logins or other people's contact details here.** Rules and the full app-store research are in `marketing/FURSDAY_MANUAL.md` section 45; project rules are in `CLAUDE.md`.

## Who does what

| Track | Who | Where |
|---|---|---|
| Web app, admin, database, Android build | Windows instance (this one) | the Synology folder, builds from a local copy |
| Apple: Xcode build, signing, TestFlight, App Store upload | **Mac instance** (a separate Claude session on the Mac) | the same Synology folder, `ios/` only |
| Google Play Console and Apple Developer sign-ups, listings, review forms | The owner | the store websites |

The Windows instance does not touch `ios/`. The Mac instance does not touch `src/`, `api/` or the database; if the web app needs a change, write it under "Requests to the Windows instance" below and the owner will relay it. Both instances record results in this file (dated entries at the bottom), commit, and push.

## Android (owner is setting up Play Console now)

Status 2026-12-31: new signed release bundle built (versionCode 2, photo permission removed, new launcher icons). Owner is creating the Play Console account and must pass the device check on a newer Android phone (the OnePlus 2 runs Android 6 and cannot).

- **Package** `com.fursday.app`, `versionCode 2`, `versionName 1.0`, minSdk 24, target 36. **Bump `versionCode` in `android/app/build.gradle` before every upload.**
- **Build** (never inside the Synology folder: its on-demand placeholder files break Gradle). Robocopy `android\` (without `build` and `.gradle`) and `node_modules\@capacitor` to `C:\fursday-android-build`, delete its `local.properties`, set `JAVA_HOME` to JDK 21 (`C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot`) and `ANDROID_HOME`, then `.\gradlew.bat bundleRelease assembleRelease` (about 5 minutes). Run `npm run build` and `npx cap sync android` first so the bundle holds the latest web build. Output: `release\app-release.aab` (upload this) and `.apk` (sideload test).
- **Signing:** `android/key.properties` and `android/keystore/` are git-ignored. **Back the keystore up somewhere safe outside this folder; losing it means the app can never be updated.**
- **Play rules** (details in manual section 45): personal developer account needs a closed test with 12 testers opted in for 14 days before production; Data safety form; public account-deletion page (done: `app.fursday.in/delete-account`); in-app report and block (done); reviewer login without the emailed code (password sign-in is built; the owner still has to create the two reviewer accounts, a parent and an approved host, in Supabase); content rating; privacy policy URL (done: `app.fursday.in/privacy`).
- **Done 2026-12-31:** `READ_MEDIA_IMAGES` removed from the manifest (the photo picker and the camera plugin do not need it; `READ_EXTERNAL_STORAGE` stays for Android 12 and older only); the new launcher icons are committed (the adaptive foreground is the full flattened artwork on a white background, so there is no double background).
- **Still to do before or after upload:** push needs `google-services.json` in `android/app/` and `FIREBASE_SERVICE_ACCOUNT` in Vercel (then raise `versionCode` again and rebuild); closed test with 12 testers on Android 7.0 or newer for 14 days; Data safety form; store listing.
- **After it is published:** add the Play Store link to the install card (`src/ui/InstallPrompt.js`), which today only offers the web app.

## Apple (Mac instance + owner)

Status 2026-12-31: not started. Bundle id `com.fursday.app`, iOS 15 minimum, version 1.0 build 1, `ENABLE_USER_SCRIPT_SANDBOXING = NO` is set. A `PrivacyInfo.xcprivacy` file exists in `ios/App/App/`. **iPad is still enabled (`TARGETED_DEVICE_FAMILY "1,2"`); change to iPhone only (`1`) unless iPad screenshots are wanted.** There is **no entitlements file yet**, so push notifications are not set up on iOS.

Owner steps first (Mac instance cannot do these):
1. Enrol in the Apple Developer Program ($99 a year, Individual is fine for a sole proprietor). **Decide whose legal name goes on both store accounts** (the Razorpay account is in the owner's mother's name; stores show the account holder's name publicly). Confirm the team already set in the Xcode project is the right one.
2. Create the reviewer accounts (parent and host) in Supabase and keep the logins for the App Store Connect "Review Notes" box. Do not write them in any file.
3. In App Store Connect create the app record (name Fursday, bundle id `com.fursday.app`).

Mac instance steps (open the same Synology folder; do not clone a fresh copy):
1. Read `CLAUDE.md` top to bottom, then this file. `git log -1 --oneline` should be the newest commit; if not, wait for Synology to sync.
2. `npm ci` if `node_modules` is missing, then `npm run build`, then `npx cap sync ios`.
3. `cd ios/App && LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install` (the locale variables are required).
4. Open `ios/App/App.xcworkspace` (not `.xcodeproj`). If the build fails with `Sandbox: bash deny(1) file-read-data` in "[CP] Embed Pods Frameworks", set **User Script Sandboxing** to **No** in Build Settings (it has reverted once; see CLAUDE.md "XCODE BUILD FIX").
5. Use the **Xcode 26 SDK**. Set the signing team, bump **Build** for every upload (Version 1.0 stays until a real release), set iPhone only.
6. Run on a real iPhone and test: sign in with the emailed code and with the reviewer password, browse, book flow, chat, report and block, camera and photo picker, share, delete account, pinch-zoom, bottom bar stays put while scrolling, language toggle clear of the notch.
7. Push (needs the owner's Apple key): add the Push Notifications capability (creates the entitlements file), upload the APNs key to Firebase, add `GoogleService-Info.plist`. Until then the app must not claim push works.
8. Product, Archive, then Distribute App to App Store Connect (or Transporter). Test through TestFlight first.
9. App Store Connect listing: screenshots (6.9-inch and 6.5-inch iPhone), description, privacy nutrition labels (match the Privacy Policy), age rating, support and privacy URLs, **Review Notes with the reviewer logins and a line explaining the host side**.
10. Apple review risks to answer in the notes (manual section 45): 2.1(a) demo login, 4.2 "not just a website" (the app has camera, share, push and native navigation), 1.2 user-generated content (report, block, word filter and safety reports exist), 5.1.1(v) in-app account deletion (exists in Account).
11. Commit the `ios/` changes with a message that says what changed, push, and add a dated entry below. **There are about 35 uncommitted files under `ios/` and `android/` in the working tree (project file, AppDelegate, Podfile, icons, bundled web build); the Mac instance owns the `ios/` ones and should commit them in step 11.**

## Requests to the Windows instance (Mac instance writes here)

(none yet)

## Release log (newest first)

- 2026-12-31 (Windows instance): Android release rebuilt from `C:\fursday-android-build`: `versionCode 2`, `READ_MEDIA_IMAGES` removed, new launcher icons committed. Not yet uploaded anywhere. Owner's test phone (OnePlus 2, Android 6) is below the app's minimum (Android 7.0), so another phone is needed for the Play Console device check and for testing.
- 2026-12-31: file created. Android: owner setting up Play Console. Apple: not started.
