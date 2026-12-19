# HiFive

A study assistant for HFI students. Students can pick courses, browse reference materials, start course-aware conversations, and share notes and practice. The project also includes model onboarding, an API gateway, and an admin console.

[Course library](https://github.com/Aoody743/hifive-courses) · [Adding a course](https://github.com/Aoody743/hifive-courses/blob/main/CONTRIBUTING.md) · [Product and technical docs](./docs) · [Deployment](./deploy/README.md) · [中文](./README.md)

## Changing courses

If you only want to change course content, open a Pull Request in [hifive-courses](https://github.com/Aoody743/hifive-courses). Each course lives in its own directory with course metadata, bilingual community prompts, and an example Q&A. Official materials are optional. For a new course, copy the [template](https://github.com/Aoody743/hifive-courses/tree/main/template) — no changes to this codebase are needed.

When no source has been verified, the homepage and course presets show "No official materials yet", and the AI does not receive a substitute handout. Teaching prompts and examples come from the community and do not represent official requirements. You can [submit an official source](https://github.com/Aoody743/hifive-courses/issues/new?template=official-material.yml), [contribute teaching prompts](https://github.com/Aoody743/hifive-courses/issues/new?template=teaching-prompt.yml), or [suggest a new course](https://github.com/Aoody743/hifive-courses/issues/new?template=new-course.yml) on GitHub. Issues are not imported automatically.

After signing in, click the course name in the chat box and choose "Course preset". When verified official materials exist, you can see the publisher, original source, and file contents. Course files are stored separately from notes published by other students. Your selected courses, conversations, and notes are not synced to GitHub.

## Running locally

Node.js 24, npm, and Git are recommended. The main app pins a course version with a Git submodule. A source ZIP of this repository does not include the submodule, so use the commands below.

```sh
git clone https://github.com/Aoody743/hifive.git
cd hifive
git submodule update --init -- course-library
npm ci
npm run dev:server
```

In a second terminal, run `npm run dev:web` from the project root and open [the local homepage](http://127.0.0.1:5173). For a quick try, start the server with `STORAGE_DRIVER=memory npm run dev:server`. By default, development state is stored in `apps/server/.hfi-data/` and the server listens only on localhost. A demo account is seeded in development; see the seed method in [store.ts](./apps/server/src/db/store.ts). Do not expose the development server to the public internet.

Environment variables are listed in [.env.example](./.env.example); inject them through your shell or process manager before starting. A real model service needs a provider and routes configured. Production also needs separate keys, a database, email, and the first administrator — see the [deployment guide](./deploy/README.md).

## How courses go live

1. A maintainer reviews the Pull Request in the course library, verifies every document against the publisher's original page (authenticity, scope, reuse permission), and checks the body text, teaching accuracy, and prompts. Only approved files may enter `course.json`'s `materials` and `files/`. Instructions that ask students for credentials, bypass platform rules, or trigger external actions are not allowed. Format validation only checks files, links, and metadata; authenticity and licensing require human confirmation.
2. In the repository root, run the commands below. The update command switches the course submodule to the latest commit on the remote `main`, so commit or save local course edits first. Review all changes since the last release.
   ```sh
   npm run courses:update
   git diff --submodule=log -- course-library
   git diff --submodule=diff -- course-library
   npm run typecheck
   npm run build
   npm test
   ```
3. Once approved, commit the `course-library` version change to the main repository and build and deploy the frontend and backend from that same commit. To roll back, restore the previous submodule commit and rebuild. After a course library merge, the GitHub documentation updates immediately, while the app keeps using the published version.

During development you can edit under `course-library/courses/`, run `npm run courses:check` to validate, or `npm run courses:build` to regenerate and compile the shared package. Restart the dev process after changes. Any directory that passes validation appears in search, course selection, conversations, and note filters. New courses use the subject icon by default. TOEFL practice is still limited to the two original English courses.

## Implementation and verification

| Location | Responsibility |
| --- | --- |
| [packages/shared](./packages/shared) | Types, protocols, course search, and [course validation and generation](./packages/shared/scripts/courses.mjs) |
| [apps/server](./apps/server) | Hono server, course context, model gateway, storage, and admin APIs |
| [apps/web](./apps/web) | React and Vite frontend, course selection, chat, activity, notes, and console |
| [course-library](https://github.com/Aoody743/hifive-courses) | Course sources pinned to a reviewed commit |
| [liquid-glass](https://github.com/bilalgursen/liquid-glass) | Read-only upstream design reference, initialize as needed. The components actually used and their [MIT license](./apps/web/src/components/liquid-glass/LICENSE) live in the frontend directory |

At build time only course JSON and UTF-8 text are read; code in the course library is never executed. The web bundle contains course metadata and examples, while the server loads the generated prompts and materials separately. Reading courses at runtime requires neither a GitHub token nor external network access.

`GET /api/v1/playground/courses/:courseId` requires sign-in and returns bilingual prompts and files. Course conversations send `courseLanguage` in the UI language (`zh` or `en`); when omitted, the server infers it from whether the question contains Chinese characters. The server picks the course's own teaching prompt by course ID. When materials exist, the paths, titles, publishers, sources, and full text for that language plus any shared files are attached to the model request as reference data. Links in prompts such as `[handout](files/guide.zh.md)` must correspond to a file in that request. Material bodies are not written into the student's chat history. Plain conversations and direct API gateway calls do not use course presets.

Run the full check in order: `npm run typecheck`, `npm run build`, `npm test`. Running `npm test` alone compiles the shared package and server first, using temporary storage and a mocked upstream. Design and planning docs retain early ideas; for runtime behavior and the course flow, this page is authoritative.

Tests clean up the temporary data they create. To remove build output, run `npm run clean`, which only removes `dist/` in the three workspaces and `src/generated/` in the shared package. They are regenerated on the next dev or build run.
