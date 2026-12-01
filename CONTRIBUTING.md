# Contributing to LiftLog

Thank you for your interest in contributing to LiftLog! We welcome all contributions, whether you're fixing bugs, adding features, improving documentation, or suggesting ideas.

## Bugs and Features

Read this before writing any code.

- **Bugs** are reported as [issues](https://github.com/LiamMorrow/LiftLog/issues). A PR that fixes a reported bug is welcome.
- **Feature requests** are raised as [discussions](https://github.com/LiamMorrow/LiftLog/discussions). A feature PR **requires** that @LiamMorrow has approved the feature in its discussion before you start.

A discussion existing, or other people supporting it, is not approval. Feature PRs without approval from @LiamMorrow are unlikely to be picked up, because not every requested feature fits the direction of the app, and reviewing unplanned work takes time away from planned work.

## Code Style & Guidelines

- Use [oxfmt](https://oxc.rs/docs/guide/usage/formatter.html) and [oxlint](https://oxc.rs/docs/guide/usage/linter.html) for formatting and linting TypeScript.
- For C# code, use [CSharpier](https://csharpier.com/) for automatic code formatting. Run `dotnet csharpier .` in backend folders before committing.
- Write clear, descriptive commit messages.
- Follow the existing code structure and naming conventions.
- Add comments where necessary, especially for complex logic.

## Making Changes

1. **Create a new branch** for your work:
   ```sh
   git checkout -b feature/your-feature-name
   ```
2. **Make your changes** and ensure all tests pass.
3. **Run tests**:
   - Frontend:
     ```sh
     npm test
     ```
   - Backend:
     ```sh
     dotnet test
     ```
4. **Push your branch** and open a Pull Request (PR) against `main`.

## Pull Request Checklist

- [ ] The PR fixes a bug reported in an issue, or implements a feature @LiamMorrow has approved in its discussion (see [Bugs and Features](#bugs-and-features)).
- [ ] The code compiles and passes all tests.
- [ ] Linting and formatting checks pass.
- [ ] The PR description clearly explains the changes.
- [ ] Related documentation is updated.
- [ ] No sensitive information is included.

## Reporting Issues

If you find a bug, please [open an issue](https://github.com/LiamMorrow/LiftLog/issues) and provide as much detail as possible.
If you have a feature request, please search through [discussions](https://github.com/LiamMorrow/LiftLog/discussions) to see if it has been suggested, and if not submit a new discussion.
Feature requests go through a vetting/planning phase in discussions. Do not start a feature PR until @LiamMorrow has approved the feature there.

Write issues and discussions in your own words. See [AI Usage Policy](#ai-usage-policy) below for details.

## AI Usage Policy

Using AI/LLM tools to help write code is acceptable when used with restraint. Follow the same rules you'd follow for a human written PR:

- PRs over a certain threshold (~100 lines) will likely not be reviewed in any reasonable timeframe
- Bug fix PRs should follow a reported issue. Feature PRs must follow a discussion that @LiamMorrow has approved (see [Bugs and Features](#bugs-and-features))

If you raise a PR out of the blue, it is unlikely to get any traction.

When it comes to issues, bug reports, and feature requests, please keep the following in mind:

- Do not post AI-written feature requests or bug reports. AI summaries tend to be verbose, which wastes the reader's time. Write your own problem statement in your own words.
- Submit bug reports and feature requests in your original language. If you're not comfortable writing in English, write in your own language and I'll translate the report if needed.

## License

By contributing, you agree that your contributions will be licensed under the [AGPL v3 license](LICENSE).

---

Thank you for helping make LiftLog better!
