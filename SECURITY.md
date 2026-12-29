# Security

## Report a weakness

Use GitHub's private form: <https://github.com/msafla/Athena/security/advisories/new>. Please do not open a public issue. Only the latest version is corrected.

## What Athena does

- Works offline, without an account, analytics or advertising. Your progress stays on your device.
- Two addresses can be reached: `api.mistral.ai`, once you connect the tutor, and GitHub, to look for a new version. A content security policy enforces it on a PC. On Android the page has no network at all: the app makes the calls.
- On Android, the Mistral key is encrypted by the phone's secure hardware and never reaches the page.
- Text from the AI is shown as text. Its interactive illustrations run in a closed frame, without network, storage or key.
- An update is installed only if it is the published file (SHA-256), and Android refuses any file signed with another key.
- Releases are built in public by GitHub Actions, with a provenance that anyone can verify. The signing key stays on the owner's computer: GitHub builds the same app and publishes the signed one only if their contents are identical.

## What it does not do

- On a PC, a key you choose to remember is stored unencrypted in the browser.
- The progress file is not encrypted. It holds your answers and notes, never your key.
- The tutor can be wrong.

The certificate of the Android app has this SHA-256: `733b08b4edc3ecd83406b0d18c5c2194e0c2b2dbf1c85e27ec3d3b52df3465f4`. It carries the app's first name, Elencho.
