# sifi-blog

[![Netlify Status](https://api.netlify.com/api/v1/badges/c4ceb74b-a777-4917-82fa-986b38a8b39d/deploy-status)](https://app.netlify.com/projects/sifi-blog/deploys)

Personal blog by [sifi-border](https://github.com/sifi-border).

todo: insert preview

## 🛠️ Tech Stack

- [Astro](https://astro.build)
- [Tailwind CSS](https://tailwindcss.com)
- [Svelte](https://svelte.dev)

## 💻 Development

### Setup

Requires Node.js 26.13+ (see `.nvmrc`) and pnpm 11.

```bash
pnpm install
```

### Start the dev server

```bash
pnpm dev
```

Server runs at `http://localhost:4321`.

### Create a new post

```bash
pnpm new-post <dirname>
```

This creates `src/content/posts/<dirname>/index.md` as a draft. Put images next to it.

### Post frontmatter

| Field | Description |
| --- | --- |
| `title` | Required |
| `published` | Required, `YYYY-MM-DD`. Posts with a future date stay hidden until that day (JST) |
| `updated` | Last updated date |
| `description`, `image`, `tags`, `category`, `lang` | Optional metadata |
| `bsky` | URL of the announcement post on Bluesky. Its likes and replies are shown below the article |
| `draft` | `true` excludes the post from production builds |
| `pinned` | `true` keeps the post at the top of the list |
| `hidden` | `true` keeps the post out of lists, search and feeds, but reachable by URL |

### Build

```bash
pnpm build
```

## ⚙️ Configuration

Settings live in `src/config/`:

| File | Purpose |
| --- | --- |
| `siteConfig.ts` | Title, URL, language, time zone, theme color, banner |
| `profileConfig.ts` | Avatar, bio, social links |
| `navBarConfig.ts` | Navigation menu |
| `sidebarConfig.ts` | Sidebar layout and widgets |
| `postListConfig.ts` | Posts per page, list/grid layout |
| `articleConfig.ts` | Related posts, sharing, update notice |
| `fontConfig.ts` | Fonts (the Japanese font stack is in `src/styles/font-faces.css`) |

Unused theme features (anime, music, albums, etc.) are turned off with `enable: false` in their own config files.

## 📄 Credits

This site is built using the [Shirone](https://github.com/LyraVoid/Shirone) theme (v2.0.5), which is based on [Fuwari](https://github.com/saicaca/fuwari).
