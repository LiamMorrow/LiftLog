# Releasing the app

Releases run from GitHub Actions. A release reaches users only after someone runs **Submit to stores**.

| Step | Workflow | Result |
| --- | --- | --- |
| 1 | **Release iOS** and **Release Android** | Uploads the builds and the release notes. iOS builds appear in TestFlight, and Android builds on the internal track. |
| 2 | **Upload store screenshots** (optional) | Replaces the screenshots in the store listings. |
| 3 | **Submit to stores** | Sends the iOS version to App Review, and promotes the Android version from the internal track to production. |

## Submit to stores

- Enter the same version as in step 1. The workflow fails if App Store Connect or the internal track has a different version.
- On iOS, the workflow submits the latest build of the version, and waits if Apple is still processing the build.
- **Release after approval** releases the iOS version as soon as Apple approves the version. Turn the option off to release by hand in App
  Store Connect.
- **Rollout** is the share of Android users who get the update. Increase the share later in the Play Console.

## Upload store screenshots

- [`scripts/README.md`](../scripts/README.md) explains how to capture and render the images. Commit the images first, because the workflow
  uploads the images in `assets/store-screenshots`.
- iOS needs a version that is not released yet. **Release iOS** creates the version.
- **Android changes don't wait for a release.** They go live once Google approves them. The workflow only checks the upload unless
  **validate only** is turned off.
- The upload replaces every screenshot in the main language of the listing.

## How the workflows talk to the stores

- The lanes are in [`fastlane/Fastfile`](../fastlane/Fastfile), and use the App Store Connect key and the Google Play service account from
  the repository secrets.
- The App Store Connect key needs the App Manager role. The service account needs permission to release to production and to manage the store
  presence.
- The iOS release notes are used for every language in the listing.

## The iOS signing certificate

**Release iOS** signs with one Apple Distribution certificate from the repository secrets, and fetches the provisioning profile with the App
Store Connect key. A run never creates a certificate.

The certificate expires after a year. The steps to replace the certificate are at the top of
[`ios-publish.yml`](../.github/workflows/ios-publish.yml).
