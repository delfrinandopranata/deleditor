# Porting contract

The NTU layer in `platform-frontend` is being brought into this package. Every
port obeys the rules below. They are frozen: if a port needs something not
listed here, raise it rather than inventing a second mechanism.

`platform-frontend` is a read-only mirror. Nothing in it is edited or moved —
code is **copied** out, and the NTU app keeps working untouched.

## Replace each NTU coupling with exactly this

| NTU import | Becomes |
|---|---|
| `@libs/shared/utils` → `cn` | `@/editor/utils/classname` → `cn` (already here) |
| `@libs/shared/utils` → `FileType`, `imageFormats`, `mimeToFileType`, `filesMimeMap` | plain MIME strings against `DEFAULT_IMAGE_UPLOAD_LIMITS.acceptedMimeTypes` |
| `@libs/shared/components` → `Toast` | `notify` from `useDeleditorContext()` |
| `@libs/shared/components` / `hooks` / `containers` (anything else) | inline the minimum needed, in the file that uses it |
| `@libs/shared/assets/New/Icons` | `lucide-react` (already a dependency) |
| `@/store/actions/communications` → `uploadCommunicationsEmailImage` | `uploadImage` from `useDeleditorContext()` |
| `@/store/selectors/auth`, `@/store` | drop — the editor has no business reading app state |
| `axios` / `isAxiosError` | drop — `uploadImage` is the host's, so its errors are the host's. Catch `unknown`. |
| `@/interfaces/communications` → `IMergeTag` | `Variable` from `@/editor/nodes/variable` |
| `@/utils/communicationsMergeTags`, `buildMergeTagPickerOptions`, `MergeTagsCatalogueStatus` | the existing `variables` / `VariablesFunction` option |
| `@/hooks/useHasMounted` | inline it, it is three lines |
| `@/utils/date`, `dayjs` | drop |
| `CommsFieldError`, `CommunicationsEmailHtmlPreview` | not ported — host UI |
| `@/utils/descriptionHtml` | not ported — NTU content shapes |
| `*.module.css` | plain CSS in `src/styles/`, classes prefixed `mly-` |

## Rules

1. **No `Ntu` prefix survives.** `NtuMailyKit` → `DeleditorKit` config, `NtuFormattingToolbar` → `FormattingToolbar`, `NtuButton` → the Button extension's own option.
2. **A patch becomes an option.** Where the NTU code swapped or re-wrapped an upstream extension because the kit exposed no option, add the option to the extension instead. That is the whole reason this is a fork.
3. **Nothing NTU-specific ships.** No merge-tag catalogue, no SkillsUnion colours as defaults, no NTU copy. Defaults are neutral; specifics arrive as props.
4. **British English in user-facing strings**, and in identifiers keep the upstream American spelling already in the tree (`color`) — do not rename existing APIs for spelling.
5. **Keep the JSDoc.** The NTU code explains non-obvious decisions; those comments are the most valuable thing being ported. Do not strip them, and do not add narration of what the code plainly says.
6. **Port the tests too.** Rewrite them against the package's own API, dropping NTU fixtures.
7. **`data-maily-component` stays** until the parser accepts both spellings. Do not rename it in passing.
8. **Tailwind classes keep the `mly:` prefix.** It is the compiled prefix; a class not literally in `dist/index.css` renders nothing.
