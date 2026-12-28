# Contributing to Prepdraw

Thanks for your interest. Prepdraw is a free web app for extemporaneous speaking practice. See [README.md](README.md) for what it does and how to use it.

## What you need

Node.js 22 or newer. There is nothing to install: the app and its tools use only browser and Node built-ins, so there is no `npm install` step.

## Build

```sh
node tools/build.js
```

This builds `dist/` from `site/` and `src/` in under a second. To serve it locally, run `node tools/serve.js` and open http://127.0.0.1:8790/.

## Test

```sh
node --test --test-concurrency=2 "test/**/*.test.js"
node tools/check-no-network.js
```

The first command runs every test (347 tests). The browser tests look for Chrome at its usual place; without Chrome they are skipped. On a clean GitHub Linux runner the full suite takes about 2 minutes; on Windows about 4 minutes. The second command reads the source for any network call and takes under a second.

## Picking an issue

Look for the [good first issue](https://github.com/draarivpatel-ui/prepdraw/labels/good%20first%20issue) or [help wanted](https://github.com/draarivpatel-ui/prepdraw/labels/help%20wanted) label. Ask in the issue that you take it, and it is then kept for you.

## Changes and tests

Every change needs a test that fails without it. Add the test in the same pull request as the change. Run the whole suite before opening a pull request.

## AI help

AI tools are fine when said openly in the pull request.

## License

By contributing you agree that your contribution is licensed under the MIT License in [LICENSE](LICENSE).
