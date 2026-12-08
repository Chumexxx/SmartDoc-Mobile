## What and why

<!-- What changes for the person using the app, and why. -->

## Tests

- [ ] A test was written first and failed before the change (for a bug: a test that reproduces it)
- [ ] Screen tests for screens that changed (`__tests__/screens/`), unit tests for helpers
- [ ] New tappable controls have an accessibility role and name, and tests find them that way
- [ ] `npm test` and `npm run typecheck` pass locally; coverage did not drop
- [ ] Anything that needs a real device (calls, push, camera) was also tried on a device build

## Safety

- [ ] No secrets, real passwords or patient data in code, tests, logs or screenshots
- [ ] Health data stays out of notifications, logs and error reports
- [ ] No language picker in the UI (only the AI conversation is multilingual)
