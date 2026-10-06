# deleditor

A rich-text editor for building emails, on [Tiptap](https://tiptap.dev).

Pairs with [`deleditor-render`](https://www.npmjs.com/package/deleditor-render),
which turns the documents it produces into HTML that survives Outlook and Gmail.

> Pre-release. The API is not stable yet.

## Install

```bash
npm install deleditor deleditor-render
```

`react` and `react-dom` 18 or 19 are peer dependencies.

## Use

```tsx
import { DeleditorProvider, Editor } from 'deleditor';
import 'deleditor/style.css';

export function Composer() {
  return (
    <DeleditorProvider
      uploadImage={async (file) => {
        const url = await myUploader(file);
        return url; // where the image is now reachable
      }}
      notify={({ message, level }) => myToast(message, level)}
    >
      <Editor
        contentJson={null}
        onUpdate={(editor) => save(editor.getJSON())}
      />
    </DeleditorProvider>
  );
}
```

**The stylesheet is a separate export and is not imported as a side effect.**
Import `deleditor/style.css` once, wherever you mount the editor.

## The host contract

Everything the editor needs from your app arrives through `DeleditorProvider`,
never through globals:

| Option | What it does |
|---|---|
| `uploadImage` | `(file: File) => Promise<string>`. Supplying it is what turns on every image affordance — without it the editor accepts no uploads, because it has nowhere to put them. Your errors stay yours; the editor rethrows them untouched. |
| `notify` | `({ message, level }) => void`. The editor renders no toast of its own, so your app keeps one notification style instead of two. |
| `imageUpload` | Limits the editor enforces *before* calling `uploadImage` — `maxFileSizeMb` (5), `maxFiles` (10), `acceptedMimeTypes`, `maxWidthPx` (600). |
| `placeholderUrl` | The example address shown in link fields. |
| `blocks` | Replaces the slash-command palette. |

## Toolbar

`FormattingToolbar` is a full formatting bar you can drop above the editor:

```tsx
import { FormattingToolbar } from 'deleditor';

<FormattingToolbar
  editor={editor}
  disabledControls={['table', 'imageSpacing']}
  textColorSwatches={[{ name: 'Brand', color: '#2563eb' }]}
/>;
```

Turn the editor's own menu bar off (`config={{ hasMenuBar: false }}`) when you
use it.

## Extensions

The kit is one extension with per-feature flags, so you turn things off rather
than reassembling it:

```ts
import { DeleditorKit } from 'deleditor/extensions';

DeleditorKit.configure({
  textAlign: { types: ['paragraph', 'heading'] }, // justify is on by default
  button: { defaultButtonColor: '#2563eb' },
  capitalise: false,
});
```

Tables are opt-in, since they pull in prosemirror-tables:

```ts
import { createTableExtensions } from 'deleditor/extensions';
```

## Editor chrome

The stylesheet carries what an author needs in order to see what they are
editing — a badge naming a conditional rule, outlines around columns, a
placeholder inside an empty button. None of it reaches the rendered email.
Three custom properties govern its colours:

```css
#mly-editor {
  --mly-editor-accent: #2563eb;
  --mly-editor-accent-surface: #eff6ff;
  --mly-editor-chrome: #6b7280;
}
```

## Licence

MIT. Began as a fork of [maily.to](https://github.com/arikchakma/maily.to) by
Arik Chakma, whose copyright is retained in `LICENSE` alongside this project's.
