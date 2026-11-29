# Chatterbox Social for Android

A standalone native Kotlin and Jetpack Compose social app. It uses the existing Chatterbox API and MongoDB accounts. The launch screen opens the social feed after sign-in. The envelope opens the Chatterbox inbox. A profile’s Message button opens a chat with that person.

## Open and build

1. Extract this ZIP and open the `social-android` folder in Android Studio.
2. Use JDK 17 for Gradle and install Android SDK Platform 35. Let Android Studio sync and download dependencies.
3. Select the `app` run configuration and run it on an emulator or Android 8.0+ phone. For a debug APK, run `gradlew.bat assembleDebug` on Windows or `./gradlew assembleDebug` on macOS/Linux. The APK is written to `app/build/outputs/apk/debug/app-debug.apk`.

The sign-in screen defaults to the Chatterbox Render API previously used on the phone. Open **Backend address** to change it to your HTTPS API origin. The live service must run the Social-enabled Chatterbox backend. Users sign in with their existing Chatterbox account, or create a Chatterbox account in the app.

## Backend update

Start with the latest Social-enabled Chatterbox backend. Copy the three files under `companion/backend/src` into the matching `src` paths in your existing server, then redeploy it. This adds page invitations and allows friend requests from search results. People You May Know still comes from shared group chats. It reuses your existing database and environment variables.

## Connect Messages

- Apply `companion/chatterbox-client.patch` from the root of the Chatterbox frontend with `git apply /path/to/chatterbox-client.patch`. The patch targets the existing Chatterbox `src/App.jsx`.
- In the Chatterbox frontend install `@capacitor/app` with a major version matching its existing `@capacitor/core`.
- For native handoff, add the intent filter in `companion/android-intent-filter.xml` inside the existing Chatterbox launcher activity. Rebuild the web assets, run `npx cap sync android`, and install the rebuilt Chatterbox APK on the same phone. Social will open it through `chatterbox://open`.
- For browser handoff, deploy the patched frontend and enter its HTTPS address under **Account → Chatterbox link settings** in Social. This address is your web frontend URL (for example, your Vercel deployment). The receiver signs in to Chatterbox separately if its session has expired.

A handoff opens a composer and never sends a message automatically. Existing Chatterbox permissions and message-request rules apply. Both apps should be signed in to the same Chatterbox account when testing.

## Try it with two accounts

1. Search for the other account, open its profile, and send a friend request. In the other account, open **Activity** and confirm.
2. Open **Account** and enable Digital creator. Follow that account from another account and tap **Refresh activity** to see the follower.
3. Create a page in **Account** and invite the confirmed friend. On the second account, open **Activity** and join from the invitation.
4. Open the friend’s profile and tap **Message**, then send a first message in Chatterbox. If approval is required, verify the recipient sees it in **Message requests**.

The feed supports text posts. Friend, follow, and page activity appears inside the app when Activity is opened or refreshed.

## If downloading Gradle 8.9 times out on Windows

The wrapper allows two minutes per network read. Retry Android Studio's Gradle sync after opening the updated project. If it still times out, download the binary ZIP in your browser from https://services.gradle.org/distributions/gradle-8.9-bin.zip and save it as `C:/Gradle/gradle-8.9-bin.zip`. Leave it zipped. In `gradle/wrapper/gradle-wrapper.properties`, replace just the distribution URL with:

```properties
distributionUrl=file:///C:/Gradle/gradle-8.9-bin.zip
```

Keep the SHA-256 line and sync again. The local ZIP replaces the distribution download. The initial Android plugin and dependency downloads still need internet access.
