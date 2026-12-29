# Put Neesh on the App Store

An iPhone app cannot be built on Windows. The project is ready in `ios/`, and `codemagic.yaml` builds it on a rented Mac. **It has not been built or tried on an iPhone yet.** Do Google Play first.

## Do these first

1. Join the Apple Developer Program. It costs 99 US dollars a year.
2. In Apple's developer site, register the app ID `com.neeshglobal.app` and turn on Sign in with Apple.
3. In Supabase, turn on the Apple provider, and check that `com.neeshglobal.app://auth` is in Redirect URLs. The Apple button shows only on iPhone. Apple asks for a private sign-in choice next to Google ([rule 4.8](https://developer.apple.com/app-store/review/guidelines/)).
4. In App Store Connect, create the app and an API key.

## Build it

1. Open an account at codemagic.io and connect the code.
2. Add the API key under the name `Neesh App Store key`.
3. Make a settings group called `neesh_app` with `VITE_BACKEND_URL`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
4. Start the workflow "Neesh iPhone app". It sends the app to TestFlight, Apple's test app.

Apple accepts only apps built with Xcode 26 or newer ([Apple's notice](https://developer.apple.com/news/upcoming-requirements/)). The build file asks for it.

## Test it in TestFlight before you send it

- Sign in with Apple, Google, GitHub and email
- Record a pitch and add a photo
- Share a Spark
- The page is not hidden behind the notch or the bottom bar
- Report a post, block a person, delete a test account

## Decide this before you send it to Apple

1. **Payments.** The iPhone app sells nothing today. But a pass or chatbot credits bought on the website still work inside it. Apple allows that only if the app sells the same things through Apple's own payments ([rule 3.1.3b](https://developer.apple.com/app-store/review/guidelines/)). So choose one:
   - build Apple payments (not built yet, and it needs your Apple account first), or
   - turn off bought passes and credits in the iPhone app.
2. **Harmful posts.** Apple asks for a filter for harmful posts, a way to report them, a way to block people, and contact details (rule 1.2). Reporting and blocking are built. **We found no automatic filter that checks new Sparks, comments or pitches for harmful words or pictures.** Add one before you send the app.

## Not in the first version

- Notifications on iPhone. They need an Apple key and more server work.
- iPad. The app is for iPhone only, so you do not need iPad pictures.
- Shared links opening the app. They open the website for now.

## Notes for Apple's reviewer

> Neesh is a feedback community for startup founders. Founders post ideas and Explorers answer. People can report any post and block anyone, and our admins review reports. Accounts can be deleted in Profile, Account and data. The app does not sell anything. Test accounts are filled in above.
