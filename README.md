# Astro Starter Kit: Minimal

```sh
npm create astro@latest -- --template minimal
```

> 🧑‍🚀 **Seasoned astronaut?** Delete this file. Have fun!

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
/
├── public/
├── src/
│   └── pages/
│       └── index.astro
└── package.json
```

Astro looks for `.astro` or `.md` files in the `src/pages/` directory. Each page is exposed as a route based on its file name.

There's nothing special about `src/components/`, but that's where we like to put any Astro/React/Vue/Svelte/Preact components.

Any static assets, like images, can be placed in the `public/` directory.

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `pnpm install`             | Installs dependencies                            |
| `pnpm run dev`             | Starts local dev server at `localhost:4321`      |
| `pnpm run build`           | Build your production site to `./dist/`          |
| `pnpm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |

## Contact form

The shared form on `/` and `/contacto` submits to Web3Forms using JavaScript without leaving the page. It announces loading and errors inline. On success, a full confirmation panel replaces the fields and submit button, with a check icon, prominent heading, and reply-by-email message using the site's typography and colors. Keyboard focus moves to this panel. Repeated submissions are blocked during submission and after success; reloading restores the form for a new submission. Failed submissions keep the entered data and allow retrying. This is a per-page duplicate-click guard, not server-side rate limiting. Without JavaScript, the native POST remains available.

Run `pnpm run test:contact` to build both pages and verify markup and submission behavior. Submission tests simulate provider responses and do not send real emails.

## 👀 Want to learn more?

Feel free to check [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).
