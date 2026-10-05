'use client';

import type { Editor as TiptapEditor, JSONContent } from '@tiptap/core';
import {
  type FC,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { FormattingToolbar, type ToolbarControl } from '@/editor/components/toolbar';
import { DeleditorKit } from '@/editor/extensions/deleditor-kit';
import { ImageUploadExtension } from '@/editor/extensions/image-upload/image-upload';
import { PlaceholderExtension } from '@/editor/extensions/placeholder';
import { createTableExtensions } from '@/editor/extensions/table';
import { Editor } from '@/editor/index';
import { cn } from '@/editor/utils/classname';

import { createProseBlocks } from './default-blocks';
import { ImageUploadModal, type RenderImageUploadModal } from './image-upload-modal';
import {
  cloneDoc,
  htmlToDoc,
  isBlankRichTextHtml,
  normaliseHtmlLinks,
  stripEditorClasses,
} from './render-bridge';
import { TableOverlay } from './table-overlay/table-overlay';
import { TextBubble } from './text-bubble';
import { useHasMounted } from './use-has-mounted';
import { useImageUpload } from './use-image-upload';
import { useNumberInputGuard } from './use-number-input-guard';
import { useTextBubbleHost } from './use-text-bubble-host';

const DEFAULT_PLACEHOLDER = 'Write something, or press / for blocks.';

const DEFAULT_TEST_ID = 'deleditor-editor-field';

export interface EditorFieldProps {
  /** Seeded once, on mount. Remount with a `key` to reseed from a different record. */
  value: string;
  /** Semantic HTML with the editor's own styling classes removed, or an empty string for an empty document. */
  onChange: (html: string) => void;
  /**
   * What this field would save for `value` untouched, reported once when the editor is first built
   * and never through `onChange`. A description written elsewhere comes back re-serialised, so a caller
   * that sends only changed fields compares against this as well as `value`.
   */
  onSeeded?: (html: string) => void;
  /** Base name for a blob a drag or a paste hands over unnamed. */
  fileNamePrefix: string;
  label?: string;
  subLabel?: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  errorMessage?: string;
  placeholder?: string;
  /**
   * Forwarded to the editor frame. A modal caller passes a height cap (`mly:max-h-[...]`) so long rich text
   * scrolls inside the editor instead of stretching the dialog; a full-page form omits it.
   */
  editorContainerClassName?: string;
  dataTestId?: string;
  /** Replaces the built-in Add Image dialog. */
  renderImageUploadModal?: RenderImageUploadModal;
  /** Hidden from the fixed toolbar and the text bubble. */
  toolbarDisabledControls?: ToolbarControl[];
}

/** What the field hands its caller: the editor's HTML with the editor-only classes undone. */
const serialiseForSave = (editor: TiptapEditor): string => {
  const cleaned = stripEditorClasses(editor.getHTML());

  return isBlankRichTextHtml(cleaned) ? '' : normaliseHtmlLinks(cleaned);
};

/**
 * A rich-text field for prose - headings, bold, bullets, numbered lists, links, tables and embedded images.
 *
 * It mounts `Editor` directly rather than reusing `EmailEditor`, because that surface emits the renderer's
 * output - table-based inbox markup - and a prose column cannot hold it: a page renderer styles none of those
 * tables, and `htmlToDoc` cannot parse them back, so re-opening a record showed its text as raw markup. So the
 * document is taken as semantic HTML off the Tiptap instance underneath, which round-trips.
 *
 * The palette is narrowed to blocks that mean something on a web page. Email layout - buttons, logos, spacers,
 * link cards, sections - is switched off in `DeleditorKit` as well as hidden from the slash menu, so a block
 * that is not offered mostly cannot arrive by paste either. Columns are the exception, for the schema reason
 * noted on `extensions` below.
 *
 * Images are added from the body itself - the `/image` block, the drop zone, or dragging or pasting a file in -
 * all through `useImageUpload`, so they meet one picker, one format list and one size ceiling however they
 * arrive. `DeleditorProvider` supplies `uploadImage`, `imageUpload` and `notify`, so render this inside one.
 */
export const EditorField: FC<EditorFieldProps> = ({
  value,
  onChange,
  onSeeded,
  fileNamePrefix,
  label,
  subLabel,
  isRequired = false,
  isDisabled = false,
  errorMessage,
  placeholder = DEFAULT_PLACEHOLDER,
  editorContainerClassName,
  dataTestId = DEFAULT_TEST_ID,
  renderImageUploadModal,
  toolbarDisabledControls,
}) => {
  const hasMounted = useHasMounted();
  const fieldId = useId();
  const editorId = `deleditor-field-${fieldId}`;
  const labelId = `${editorId}-label`;
  const descriptionId = `${editorId}-hint`;
  const frameRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<TiptapEditor | null>(null);
  /** Mirrors `editorRef` in state so the toolbar and the table overlay re-render once the instance exists. */
  const [tiptapEditor, setTiptapEditor] = useState<TiptapEditor | null>(null);
  /** The latest `isDisabled`, for the create handler built once on mount. */
  const isDisabledRef = useRef(isDisabled);

  isDisabledRef.current = isDisabled;

  /** The latest `onSeeded`, for the same create handler. */
  const onSeededRef = useRef(onSeeded);
  /**
   * Reported on the first build only. A later instance may carry the author's edits, and reporting
   * those as the seed would make a real edit read as unchanged.
   */
  const hasReportedSeedRef = useRef(false);

  onSeededRef.current = onSeeded;

  /**
   * Seeded once, through `htmlToDoc` rather than the editor's own HTML parser: `contentHtml` hands the string
   * to Tiptap, which has no rule for a plain `<img>` standing alone in a wrapper and silently drops it.
   * `htmlToDoc` handles images explicitly, but it keeps anything it cannot map faithfully - an `<h4>`, a
   * table, an inline style - verbatim in an `htmlCodeBlock`, which prose has no way to edit; a host whose
   * stored HTML carries such markup should normalise it before it reaches `value`.
   *
   * Seeded once because re-deriving on every render would rebuild the tree under the cursor and drop the
   * caret to the top of the field on each keystroke. The caller remounts this component when a different
   * record is loaded into it.
   */
  const [initialContent] = useState<JSONContent>(() => cloneDoc(htmlToDoc(value)));

  const imageUpload = useImageUpload({
    editorRef,
    fileNamePrefix,
    isDisabled: isDisabled,
    isSizedOnInsert: false,
  });
  const { onImageUpload, requestImageUpload, isEnabled: isUploadEnabled } = imageUpload;
  const acceptedMimeTypes = imageUpload.limits.acceptedMimeTypes;

  /**
   * Holds the Tiptap instance, and deliberately nothing else. The drop-zone interception has to read the node
   * under the cursor, and `onUpdate` does not fire until the first edit, so a click on a freshly seeded
   * document would find an empty ref. Emitting here instead would report a change nobody made: a form would
   * arm its discard guard on mount and a review diff would carry an edit that never happened.
   */
  const handleCreate = useCallback((editor: TiptapEditor) => {
    editorRef.current = editor;
    setTiptapEditor(editor);
    /**
     * Reconcile on arrival, not only on change. Tiptap builds the instance a tick after the render that
     * decided its editable state, so `isDisabled` can flip in the gap - and the effect below runs against a
     * ref that is still null, applies nothing, and never runs again because nothing changes afterwards.
     * Read through a ref because this callback is built once.
     */
    editor.setEditable(!isDisabledRef.current, false);

    if (!hasReportedSeedRef.current) {
      hasReportedSeedRef.current = true;
      onSeededRef.current?.(serialiseForSave(editor));
    }
  }, []);

  /**
   * Keeps the live editor in step with `isDisabled`. `editable` is a construction option, not a reactive
   * prop: a field that was created read-only stays read-only for the life of the mount, however the prop
   * changes afterwards. `handleCreate` covers a flip that happened while the instance was still being built.
   *
   * `emitUpdate` is false deliberately. The default fires `onUpdate`, which reports a change nobody made.
   */
  useEffect(() => {
    editorRef.current?.setEditable(!isDisabled, false);
  }, [isDisabled]);

  const handleUpdate = useCallback(
    (editor: TiptapEditor) => {
      editorRef.current = editor;
      onChange(serialiseForSave(editor));
    },
    [onChange]
  );

  const blocks = useMemo(
    () => createProseBlocks({ onRequestImageUpload: isUploadEnabled ? requestImageUpload : undefined }),
    [isUploadEnabled, requestImageUpload]
  );

  /**
   * `Editor` drops a default whose `name` matches one passed here, and `deleditor-kit` is the name of the
   * bundle that would otherwise register the email-layout nodes.
   *
   * `columns` and `column` stay registered even though the palette never offers them: the kit's own
   * document declares `content: '(block|columns)+'`, so switching them off leaves the schema pointing at a
   * group that no longer exists and Tiptap refuses to build the editor at all. They are kept out of the slash
   * menu instead - see `createProseBlocks`.
   */
  const extensions = useMemo(
    () => [
      DeleditorKit.configure({
        button: false,
        linkCard: false,
        logo: false,
        repeat: false,
        section: false,
        spacer: false,
        // A description is read as a web page, not in a 600 px inbox: sizes still settle to whole pixels, but a
        // wide picture keeps the width it was given instead of being cut down to the email body.
        imageSizing: { maxWidth: Infinity },
      }),
      ImageUploadExtension.configure({
        allowedMimeTypes: acceptedMimeTypes,
        onImageUpload,
      }),
      // The default empty state names slash commands, which says nothing about what belongs in the field.
      // Replaced rather than added: `Editor` drops the default of the same name.
      PlaceholderExtension.configure({
        placeholder: ({ node }) =>
          node.type.name === 'heading' ? `Heading ${node.attrs.level}` : placeholder,
        includeChildren: true,
      }),
      ...createTableExtensions(),
    ],
    [acceptedMimeTypes, onImageUpload, placeholder]
  );

  const config = useMemo(
    () => ({
      // The fixed `FormattingToolbar` is rendered here and owns its composition, so the editor's own
      // `EditorMenuBar` is switched off entirely rather than extended in place.
      hasMenuBar: false,
      hideContextMenu: true,
      immediatelyRender: false,
      spellCheck: true,
      wrapClassName: 'mly:flex mly:min-h-0 mly:w-full mly:flex-1 mly:flex-col mly:max-h-[inherit]',
      // The frame never scrolls (`overflow-visible`): bubbles are appended to `#mly-editor`, so a scrolling
      // frame clipped the text bubble. A caller's height cap bounds the frame and the editable body scrolls
      // instead, leaving the bubbles outside it.
      bodyClassName:
        'mly:mt-0 mly:min-h-[240px] mly:flex-1 mly:overflow-y-auto mly:border-0 mly:p-4',
      contentClassName: 'mly:max-w-none! mly:[&_img]:max-w-full mly:[&_img]:h-auto',
    }),
    []
  );

  /**
   * Clicking the label focuses the field. The editor owns the editable node, so it is reached by its
   * `contenteditable` attribute.
   */
  const focusEditor = useCallback(() => {
    frameRef.current?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
  }, []);

  useNumberInputGuard(frameRef, hasMounted && !isDisabled);
  const textBubbleHost = useTextBubbleHost(frameRef, hasMounted && !isDisabled);

  const isError = !!errorMessage;

  const frameClassName = cn(
    // `relative` anchors the table overlay's `absolute inset-0`.
    'mly:relative mly:flex mly:flex-col mly:overflow-visible mly:rounded-[10px] mly:border mly:bg-white mly:text-gray-900',
    // Opts this field into the prose type scale in the package stylesheet. The
    // email editor keeps its own, wider scale.
    'mly-prose-field',
    // The empty image node's file input would open the OS picker under the dialog this field opens.
    'mly:[&_.mly-image-drop-zone_input[type=file]]:pointer-events-none',
    isError
      ? 'mly:border-red-600'
      : 'mly:border-gray-200 mly:hover:border-gray-400 mly:focus-within:border-blue-600',
    isDisabled && 'mly:border-gray-100 mly:bg-gray-50 mly:text-gray-500',
    editorContainerClassName
  );

  const renderModal = renderImageUploadModal ?? ((props) => <ImageUploadModal {...props} />);

  return (
    /*
      A `<label>` would be wrong here twice over: it binds only to a labelable element and the
      editor is a `contenteditable` div, so the name never reaches the field - and wrapping the
      editor puts every toolbar press through the label's click handler. The name is carried by
      `aria-labelledby` on a group instead, and only the label text focuses the field.
    */
    <div className="mly:flex mly:flex-col mly:gap-2" data-testid={dataTestId}>
      {(label || subLabel) && (
        <div
          className="mly:flex mly:w-full mly:cursor-text mly:flex-col mly:gap-1"
          onClick={focusEditor}
          role="presentation"
        >
          {label && (
            <div
              id={labelId}
              className="mly:whitespace-pre-line mly:text-sm mly:font-medium mly:text-gray-900"
            >
              {label}
              {isRequired ? <span className="mly:text-red-600"> *</span> : null}
            </div>
          )}
          {subLabel && (
            <div id={descriptionId} className="mly:text-sm mly:text-gray-500">
              {subLabel}
            </div>
          )}
        </div>
      )}

      <div
        className={frameClassName}
        id={editorId}
        ref={frameRef}
        role="group"
        aria-labelledby={label ? labelId : undefined}
        aria-describedby={subLabel ? descriptionId : undefined}
        onClickCapture={imageUpload.handleEditorContainerClick}
      >
        {/*
          The editor reads the DOM as it builds, so it is held back until the client has mounted; the
          placeholder keeps the field the same height across that swap instead of collapsing the
          form under it.
        */}
        {hasMounted ? (
          <>
            {/* A locked field shows no toolbar: its controls would all be inert. */}
            {tiptapEditor && !isDisabled && (
              <FormattingToolbar editor={tiptapEditor} disabledControls={toolbarDisabledControls} />
            )}
            <Editor
              contentJson={initialContent}
              onCreate={handleCreate}
              onUpdate={handleUpdate}
              extensions={extensions}
              config={config}
              blocks={blocks}
              editable={!isDisabled}
            />
            {tiptapEditor && textBubbleHost && (
              <TextBubble
                editor={tiptapEditor}
                host={textBubbleHost}
                disabledControls={toolbarDisabledControls}
              />
            )}
            {tiptapEditor && (
              <TableOverlay editor={tiptapEditor} containerRef={frameRef} disabled={isDisabled} />
            )}
          </>
        ) : (
          <div className="mly:min-h-[240px] mly:w-full" aria-hidden />
        )}
      </div>

      {imageUpload.isModalOpen &&
        renderModal({
          onClose: imageUpload.closeModal,
          onUpload: imageUpload.handleModalUpload,
          filesLimit: imageUpload.modalFilesLimit,
          acceptedMimeTypes,
          maxFileSizeMb: imageUpload.limits.maxFileSizeMb,
        })}

      {isError && (
        <p role="alert" className="mly:m-0 mly:text-xs mly:text-red-600">
          {errorMessage}
        </p>
      )}
    </div>
  );
};
