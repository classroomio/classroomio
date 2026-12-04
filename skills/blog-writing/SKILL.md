---
name: blog-writing
description: Write or edit a ClassroomIO blog post in apps/website/src/blog, including the frontmatter fields, how to set the author and avatar from the team image CDN, and how to preview the post. Use when the user asks to write, draft, edit or publish a blog post, add a new author, or fix a post's avatar or images.
---

# Blog writing

Posts are Markdown files in `apps/website/src/blog/<slug>.md`. The file name is the URL slug (`/blog/<slug>`). The blog list and the post page read the frontmatter, and posts are sorted by `date`, newest first. Only posts with `published: true` appear.

For the prose itself, use the existing skills instead of restating them here:
- [`skills/humanizer/SKILL.md`](../humanizer/SKILL.md) to remove AI-sounding patterns before a post goes out.
- [`skills/internal-linking/SKILL.md`](../internal-linking/SKILL.md) for links from posts to `/pricing`, `/use-cases/*`, `/vs/*` and `/tools/*`.
- [`skills/intro/SKILL.md`](../intro/SKILL.md) for the opening paragraphs, matched to search intent.
- [`skills/seo-blog-images/SKILL.md`](../seo-blog-images/SKILL.md) for cover images, screenshots and charts, with the image SEO checks.
- [`skills/blog-refresher/SKILL.md`](../blog-refresher/SKILL.md) when the job is refreshing an old post, not writing a new one.

## Frontmatter

Every post starts with these fields:

```yaml
---
title: 'Introducing Custom Domains'
description: 'One or two sentences that summarise the post for search results.'
imageUrl: 'https://assets.cdn.clsrio.com/blog/custom-domain.png'
date: '2024-10-11'
author: Rotimi Best
avatar: https://assets.cdn.clsrio.com/www/team/best/best-192x192.png
role: Founder
tags: ['Launch Week', 'Custom Domains', 'Company Update']
published: true
---
```

- `date` is `YYYY-MM-DD`.
- `author` and `role` are the person's full name and job title, written the same way in every post they author.
- `description` is a required field; every existing post has one.
- `slug` comes from the file name, so never put it in the frontmatter. The `BlogPost` type also has a `categories` field that no post uses; leave it out.
- Most posts open with the cover image and an italic caption, then the body. Two recent posts skip the in-body cover, but `imageUrl` is still required:

  ```md
  ![custom-domain](https://assets.cdn.clsrio.com/blog/custom-domain.png)
  _ClassroomIO Custom Domains Banner_
  ```

## Author avatars

Avatars come from the team image CDN. Never copy a photo into `apps/website/static/` and never use a local path such as `/blog/best.jpg`.

Every team member below has the same three files on the CDN (checked on 2 December 2026), named after their lowercase first name:

```
https://assets.cdn.clsrio.com/www/team/<name>/<name>-32x32.png
https://assets.cdn.clsrio.com/www/team/<name>/<name>-192x192.png
https://assets.cdn.clsrio.com/www/team/<name>/<name>-512x512.png
```

Use the **192×192** file for `avatar:`. The blog list and the post page render it at 40 px, so 192 stays sharp on high-density screens, while the 512 file is much heavier and not needed. Use 32 only for very small marks and 512 only for a large profile image.

| Person | `<name>` | `author` | `role` |
|---|---|---|---|
| Rotimi Best | `best` | Rotimi Best | Founder |
| Hamzat Abdul-muizz | `hamzat` | Hamzat Abdul-muizz | QA/Developer Relations Engineer |
| Elena | `elena` | ask the user | ask the user |
| Faith | `faith` | Rotimi-Ibitoye Faith | Growth Marketer |
| Emmanuel | `emmanuel` | ask the user | ask the user |
| Richard | `richard` | ask the user | ask the user |
| Victor | `victor` | ask the user | ask the user |
| Winner | `winner` | ask the user | ask the user |

For someone who is not in the table, ask the user for their full name and role, and ask them to upload the three files under `www/team/<name>/`. Then check each URL before using it:

```bash
name=elena   # the person's lowercase first name
for size in 32x32 192x192 512x512; do
  curl -s -o /dev/null -w "$size %{http_code}\n" "https://assets.cdn.clsrio.com/www/team/$name/$name-$size.png"
done
```

Every line must say `200`. Add the person to the table above in the same change.

## Other images

- Cover images, screenshots and charts follow [`skills/seo-blog-images/SKILL.md`](../seo-blog-images/SKILL.md). Most covers are hosted on the CDN, for example `https://assets.cdn.clsrio.com/blog/<file>.png`. Ask the user where to upload a new one, and do not commit large images to the repository.
- Give every image alt text that says what it shows.

## Check before you hand over

1. The frontmatter has every field above, with the avatar on the CDN at `-192x192.png`.
2. All image URLs return `200`.
3. Run the website and open the post: `pnpm --filter @cio/website dev` serves it at `http://localhost:5174/blog/<slug>`. Check the list page at `/blog` too, and look at the avatar next to the author name on both.
4. Run `node scripts/format-changed.mjs --check` from the repository root. It checks every changed file, staged or not. `pnpm format:check` only looks at staged files.
