# Contributing

Thanks for helping. Issues and pull requests are welcome.

## Reporting a wrong result

Open an issue with:

- the file type, and the file itself if you can share it (or the `.prj` contents, or a few sample coordinates);
- what Projection Finder said (`FOUND`, `GUESSED` or `UNKNOWN`, and the EPSG code);
- the CRS you believe is correct, and how you know.

Do not attach files containing personal or confidential data.

## Pull requests

1. Fork, then branch from `main`.
2. Add or update a test for the behaviour you change (`*.test.ts` next to the code, or a case in `fixtures/`).
3. Run `npm run validate` and make sure it passes.
4. Use commit messages of the form `type: description` (`feat`, `fix`, `test`, `docs`, `refactor`).

One rule for detection code: never present a guess as certain. A CRS read from metadata is `FOUND`; anything inferred from coordinates is `GUESSED`.
