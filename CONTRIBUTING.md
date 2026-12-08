# Contributing to SmartDoc mobile

SmartDoc is test-driven. Every change starts with a test that fails, and nothing merges until every check passes.
`main` is protected: pull requests only, with the required check green and up to date with `main`.

## The loop

1. **Write the test first.** Describe what a person does and what they should see on the phone, and run it. It
   must fail, for the reason you expect.
2. **Make it pass** with the smallest change that does.
3. **Tidy up** with the tests still green.
4. **Open a pull request.** CI type-checks, runs the tests with the coverage gate, and bundles for Android and web.

Fixing a bug? Write the test that reproduces it first.

## Screen tests (`__tests__/screens/`)

They render the real app, every screen under `app/` with real expo-router navigation, against a fake API:

```ts
useGeneratedApi();                                                  // realistic, spec-shaped data for the rest
const taken = respond('post', '/api/v1/me/medicines/reminders/:id/taken', { ok: true });
await openAs(me('PATIENT'), '/medicines');                          // opens the app signed in, then the screen
await fireEvent.press(await screen.findByRole('button', { name: /I took it/ }));
await waitFor(() => expect(taken[0]?.params.id).toBe('d-2'));
```

- `openAs(user, path)` starts the app as a phone does (session restored from secure storage, Home first), then
  goes to `path`. `renderApp(path)` opens it signed out.
- `respond(method, path, body, status)` answers a request and returns the calls made; `formFields(body)` reads
  an upload's fields. `useGeneratedApi()` answers everything else from the API's OpenAPI spec
  (`__tests__/fixtures/openapi.json`; `npm run api:types` refreshes it). Unanswered requests fail the test.
- Events are async in this version of the testing library: `await fireEvent.press(…)`, `await render(…)`.
- The router runs on fake timers. Use `settle()` to let effects and short timers run, rather than real sleeps.
- Find things by role and spoken name (`getByRole('button', { name })`, `getByLabelText`). A control that can't
  be found that way isn't usable with a screen reader: give it `accessibilityRole` and a label, then test it.
- Made-up passwords come from `testPassword()`, never a literal.

## What is real and what is a stand-in

Only the parts that need a physical phone are replaced, in `__tests__/support/`:

- secure storage and the encrypted SQLite database (in memory, so the offline cache and outbox logic is real);
- microphone, audio playback, photo picker and text-to-speech (`media` lets a test pick a photo, refuse the
  microphone, and so on);
- notifications and the device check; the realtime socket (`fakeSocket.emitFromServer(…)`);
- Sentry and WebRTC calls. Calls are covered through `CallsUnavailable` and `RecordingControls`;
  `LiveKitCallLayer` needs a device build and is checked by hand.

## Commands

| Command | What it does |
|---|---|
| `npm test` | All tests |
| `npm run test:coverage` | With the coverage report (`coverage/index.html`) |
| `npm run typecheck` | TypeScript |

## What CI requires before merging

**Type-check, tests and bundle**: types pass; every test passes; coverage stays at or above the thresholds in
`package.json` (80% of lines); and the app bundles for Android and the web preview. Raise the thresholds as
coverage grows; never lower them to make a change pass.
