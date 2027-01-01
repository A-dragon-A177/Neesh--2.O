# Put Neesh on Google Play

## Do these first

1. **Finish the legal pages.** Contact, Privacy and Terms still hold placeholder text. Google opens the privacy link and will refuse the app.
2. **Put the website and server live** with this code, and run the database file `supabase/migrations/20270122000000_push_devices.sql`.
3. **Tell the app where the server is.** Make a file `idea-lab-main/.env.app` (it is never committed):

   ```
   VITE_BACKEND_URL=https://your-live-server
   ```

4. **Allow the app sign-in address.** In Supabase, open Authentication, URL Configuration, and add `com.neeshglobal.app://auth` to Redirect URLs. Google and GitHub sign-in in the app do not work without it.

## Notifications (you can add these later)

1. Make a Firebase project and add an Android app named `com.neeshglobal.app`.
2. Put its `google-services.json` in `android/app/`.
3. Add `VITE_PUSH_ENABLED=true` to `.env.app`.
4. Make a service account key in Firebase and put the whole JSON in the server setting `FIREBASE_SERVICE_ACCOUNT`.

Never turn on step 3 without step 2: the app would close when someone turns on notifications.

## Make the upload file

1. In Android Studio choose Build, Generate Signed App Bundle, and create a key. **Keep the key file and its password safe, in two places.**
2. Make `android/keystore.properties` (never committed):

   ```
   storeFile=neesh-upload.jks
   storePassword=...
   keyAlias=neesh
   keyPassword=...
   ```

3. In `idea-lab-main` run `npm run build:app`, then in `android` run `gradlew.bat bundleRelease`.
4. The file is `android/app/build/outputs/bundle/release/app-release.aab`.

For every later upload, raise `versionCode` in `android/app/build.gradle` by 1.

## In Play Console

1. Open an account. It costs 25 US dollars once.
2. Create the app, copy the text from `store-listing.md` and add the pictures.
3. Fill in the forms using the answers below.
4. **Closed test.** A personal account made after 13 November 2023 needs at least 12 testers who stay in the test for 14 days in a row. ([Google's rule](https://support.google.com/googleplay/android-developer/answer/14151465)) Invite about 20, in case some leave.
5. After 14 days, ask for production access.

### Make shared links open in the app

After the first upload, Play Console shows a SHA-256 fingerprint under App integrity. Put it in `public/.well-known/assetlinks.json` and publish the website:

```json
[{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"com.neeshglobal.app","sha256_cert_fingerprints":["YOUR FINGERPRINT"]}}]
```

## Data safety answers

Drafted from the code. Check them against your final privacy page before you send them.

| Question | Answer |
|---|---|
| Collects data? | Yes |
| Sent safely (encrypted)? | Yes, once the server address is https |
| Can people ask to delete it? | Yes, in the app and at /delete-account |
| Name, email address | Collected, needed for the account |
| Phone number, place, work | Collected, optional, for the profile |
| Photos and videos | Collected, optional, for pitches and pages |
| Messages in the app | Collected, for Huddles and private chats |
| Other posts and files | Collected, for Sparks, answers, comments and chatbot files |
| App activity | Collected: page views and who is interested |
| Device or other IDs | Collected: a notification address, only if notifications are on |
| Payments | The Android app takes no payments |
| Location, contacts, health, browsing history | Not collected |
| Shared with other companies? | Files and questions go to an AI company to answer chatbot questions, and email goes through an email company. Google does not call this "sharing" when they only work for you. Check your contracts with them. |

## Other forms

- **Ads:** no.
- **Age:** 18 and over is the safest choice, because people make agreements here.
- **Content made by users:** yes. People can report and block, and admins can hide posts.
- **Test login for the reviewer:** make one founder and one Explorer account just for this, and type them into Play Console only.
- **Account deletion link:** `https://neeshglobal.com/delete-account` ([Google's rule](https://support.google.com/googleplay/android-developer/answer/13327111))
- **Android version:** the app targets Android 16, which [Google asks for](https://support.google.com/googleplay/android-developer/answer/11926878).

## Message for testers

> Hi, I am testing the Neesh app before launch and need your help for 14 days. Open the link, tap "Become a tester", and install the app. Please keep it installed and open it a few times a week. Tell me anything that is confusing or broken. Thank you.
