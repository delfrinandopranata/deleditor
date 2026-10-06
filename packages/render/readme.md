# deleditor-render

Turns [`deleditor`](https://www.npmjs.com/package/deleditor) documents into HTML
that survives Outlook and Gmail.

No editor and no Tiptap at runtime, so a server that only renders email does not
install a rich-text editor to do it.

> Pre-release. The API is not stable yet.

## Install

```bash
npm install deleditor-render
```

## Use

```ts
import { render } from 'deleditor-render';

const html = await render(doc, {
  preview: 'The line shown in the inbox list',
  theme: { link: { color: '#2563eb' } },
});
```

For anything beyond one call, use the class — it carries variable values,
link rewriting and the theme across a render:

```ts
import { Deleditor } from 'deleditor-render';

const email = new Deleditor(doc);
email.setVariableValues({ 'student.firstName': 'Ada' });
email.setLinkValue('{{unsubscribeUrl}}', 'https://example.com/unsubscribe');

const html = await email.render();
const text = await email.render({ plainText: true });
```

A theme set on one instance stays on that instance; it does not leak into the
next render in the process.

## Also exported

| | |
|---|---|
| `htmlToDoc` | Parses HTML back into a document, so email authored elsewhere can be imported. Built on `node-html-parser`, not the browser's `DOMParser`, so it runs on a server. |
| `withConditionalSentinels`, `liftConditionalMarkers`, `findInvalidConditionalKey` | The "show if" machinery, and validation for its keys. |
| `rewriteDocImageSrcs`, `rewriteHtmlImageSrcs` | Swap image addresses between the form your editor loads and the form you store. |
| `withResponsiveImages`, `resolveImageGap` | Image sizing and the gap below an image. |

## Licence

MIT. Began as a fork of [maily.to](https://github.com/arikchakma/maily.to) by
Arik Chakma, whose copyright is retained in `LICENSE` alongside this project's.
