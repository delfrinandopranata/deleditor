# deleditor

A rich-text editor for building emails, on [Tiptap](https://tiptap.dev) — plus a
renderer that turns its documents into HTML that survives Outlook and Gmail.

```
deleditor          the editor. React + Tiptap, client-side.
deleditor-render   the renderer. Document JSON in, email HTML out.
```

The split is deliberate: a backend that only renders emails should not install a
Tiptap editor to do it. `deleditor-render` does use React internally — it builds
its HTML with `@react-email/components` — but it pulls in no editor and no Tiptap
at runtime.

## Usage

The editor's stylesheet is a separate export and is **not** imported as a side
effect. Import it once, wherever you mount the editor:

```ts
import 'deleditor/style.css';
```

## Status

Pre-release. Nothing is published yet and the API is not stable.

## Origins

A fork of [maily.to](https://github.com/arikchakma/maily.to) (MIT). See `NOTICE`.

The fork exists because a set of improvements were not expressible from the
outside — the upstream kit hardcodes behaviour it exposes no option for, so
every fix had to be a patch applied over it. Here they are configuration.

### What diverges

- **Text alignment** — `justify` as a first-class alignment, and alignable
  footers, rather than swapping the kit's own `TextAlign` instance out to get them.
- **Buttons** — configurable default colour, and a colour picker that is part of
  the toolbar instead of bolted beside it.
- **Links** — an `href` validator at the extension level, so an invalid link is
  rejected as it is typed rather than at render.
- **Toolbar** — a real formatting toolbar: font size, colour panel, format
  painter, and a bubble menu that tears down cleanly.
- **Tables** — table support with a trailing paragraph, so a table at the end of
  a document is still escapable with the keyboard.
- **Images** — explicit sizing, responsive output, and a pluggable upload
  handler rather than a fixed one.
- **Variables** — a suggestions popover driven by a caller-supplied catalogue,
  with conditional blocks validated before render.
- **Render** — HTML round-trip (`htmlToDoc` as well as `docToHtml`), so an email
  authored elsewhere can be imported.

## Known gaps

Deliberately deferred, not oversights:

- **`data-maily-component`** still appears in rendered HTML and in stored
  document JSON. Renaming it is a data migration, not a rename — existing saved
  documents carry the old attribute, so the parser has to accept both first.
- **The `mly:` CSS prefix** is unchanged. It is internal and invisible, and
  renaming it means touching every utility class string in the tree.
- **`render.test.ts`** still uses `maily.to` as fixture URLs. Harmless test data;
  changing it means rewriting inline snapshots.
- **`noUncheckedIndexedAccess`** is off. Turning it on surfaces ~200 pre-existing
  unchecked array accesses in inherited code. Worth doing incrementally.
- **Tiptap's `BubbleMenu` leaks its debounce timer** past `editor.destroy()`.
  Upstream consumers patch `@tiptap/extension-bubble-menu` locally; this package
  carries no patch, so the leak is still present. It needs a patch or a pin.
- **The toolbar has no image-insert control.** Upload is reachable through the
  `/image` command, the drop zone, drag and paste, but not from the toolbar.
- **The Button block's label field** uses `placeholderUrl` as its placeholder, so
  it hints a URL where a label belongs.

## Editor chrome

The stylesheet carries the chrome an author needs in order to see what they are
editing — a badge naming a conditional rule, outlines around columns, a
placeholder inside an empty button. None of it reaches the rendered email.

Three custom properties on `#mly-editor` govern its colours, so a host can match
its own palette without overriding selectors:

```css
#mly-editor {
  --mly-editor-accent: #2563eb;
  --mly-editor-accent-surface: #eff6ff;
  --mly-editor-chrome: #6b7280;
}
```

`EditorField` opts into a narrower prose type scale through `.mly-prose-field`;
the email editor keeps its own wider one.

## Licence

MIT. See `LICENSE` — it carries both this project's copyright and upstream's.
