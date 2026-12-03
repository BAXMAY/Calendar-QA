# UTAC QA Calendar documentation · เอกสารประกอบระบบ

Three guides, one per audience, each in Thai and English.

| Guide | ไทย | English | For |
|---|---|---|---|
| User Guide · คู่มือผู้ใช้ | [th/user-guide.md](th/user-guide.md) | [en/user-guide.md](en/user-guide.md) | แผนก QMS (QMS Department) |
| Developer Guide · คู่มือนักพัฒนา | [th/developer-guide.md](th/developer-guide.md) | [en/developer-guide.md](en/developer-guide.md) | Developers maintaining the app |
| IT Handover · คู่มือส่งมอบ IT | [th/it-handover.md](th/it-handover.md) | [en/it-handover.md](en/it-handover.md) | UTAC IT: ownership, releases, security findings |

**HTML version:** open [`index.html`](index.html) in a browser. Each guide is also generated as a printable page next to its Markdown file. Use the search box at the top of any page (or press <kbd>/</kbd>) to search every guide in that language; the home page searches both languages. Search works offline, straight from the files.

## Editing these docs

1. Edit the Markdown in `th/` and `en/`. Change both languages together so they say the same thing.
2. Write every procedure as numbered steps, with the step's picture indented under it: `   ![What the picture shows](../images/steps/<lang>/<name>.webp)`. A step picture has no caption. Other pictures go in `images/` with descriptive names, referenced as `../images/<name>.png "Caption"`; only captioned pictures get a figure number.
3. Rebuild the HTML: `npm run docs`. Do not edit the generated `.html` files by hand; the build overwrites them.
4. Commit the Markdown and the regenerated HTML together.

### Refreshing screenshots

After a UI change, regenerate the app screenshots instead of editing images by hand:

```bash
npm run dev                 # leave running
npm run docs:screenshots    # in a second terminal
npm run docs
```

The script opens the dev app in headless Chrome at 1440×900 (and 390×844 for the phone steps), loads fictional demonstration data dated around the current date, and walks through every task in the User Guide. For each step it draws numbered red boxes and labels, then writes one WebP picture per language to `images/steps/en/` and `images/steps/th/`. It never contacts a real Worker or database. Set `CHROME_PATH` if Chrome is not installed in a standard location.

- The steps, their marks and their English and Thai labels live in `scripts/docs-steps.mjs`; the boxes and labels are drawn by `scripts/docs-annotate.js`. If a UI label the script looks for changes, the run stops and names the step to update.
- `DOCS_ONLY=<regex>` rewrites only the matching pictures (the script still walks every step). `DOCS_PEEK=<dir>` also saves plain JPG views of the screens, which helps when placing a new mark.

```
docs/
├── README.md            this index
├── index.html           HTML home (generated)
├── th/  en/             guides: <name>.md is the source, <name>.html is generated
├── images/              the architecture diagram and overview screenshots
│   └── steps/en, th/    the annotated step pictures, one set per language
└── assets/              shared CSS, script, and self-hosted fonts for the HTML
```

The generator is `scripts/build-docs.mjs`. It supports GitHub alerts (`> [!NOTE]`, `> [!WARNING]` …), tables, code blocks, and images with a title as their caption.
