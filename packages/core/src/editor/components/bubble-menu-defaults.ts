/**
 * Every bubble menu in this package is created with no update delay, and that
 * is load-bearing rather than a preference.
 *
 * `BubbleMenuView` defaults the delay to 250ms when none is given. Above zero
 * it routes selection and document changes through a `setTimeout`, and its
 * `destroy()` never clears the pending timer — so a timer scheduled by the last
 * edit outlives the editor and runs `shouldShow` against a destroyed
 * `EditorView` whose `docView` is null, throwing inside `domAtPos`. In an app
 * that mounts an editor in a modal or a drawer, that fires on close.
 *
 * At zero the debounce branch is never taken, so no timer exists to outlive
 * anything. The update runs synchronously on the transactions that already
 * changed the selection or the document, which is work ProseMirror has just
 * done anyway.
 *
 * The alternative is patching `@tiptap/extension-bubble-menu`, which cannot
 * work here: it is a transitive dependency, and a patch declared by this
 * package would not reach anyone installing it.
 */
export const BUBBLE_MENU_UPDATE_DELAY = 0;
