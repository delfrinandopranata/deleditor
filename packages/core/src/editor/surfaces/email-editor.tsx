'use client';

import type { Editor as TiptapEditor, JSONContent } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  type FC,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { FormattingToolbar, type ToolbarControl } from '@/editor/components/toolbar';
import { Editor } from '@/editor/index';
import { ImageUploadExtension } from '@/editor/extensions/image-upload/image-upload';
import { createTableExtensions } from '@/editor/extensions/table';
import { TableBorder } from '@/editor/extensions/table-border';
import { SlashCommandExtension } from '@/editor/extensions/slash-command/slash-command';
import { getSlashCommandSuggestions } from '@/editor/extensions/slash-command/slash-command-view';
import { VariableExtension, type Variables } from '@/editor/nodes/variable/variable';
import { getVariableSuggestions } from '@/editor/nodes/variable/variable-suggestions';
import { cn } from '@/editor/utils/classname';

import { createEmailBlocks } from './default-blocks';
import { GroupedVariableSuggestionsPopover } from './grouped-variable-suggestions-popover';
import { ImageUploadModal, type RenderImageUploadModal } from './image-upload-modal';
import { ReadOnlyVariableView } from './read-only-variable-view';
import {
  CONDITIONAL_BLOCK_ERROR,
  Deleditor,
  cloneDoc,
  conditionalKeyError,
  findInvalidConditionalKey,
  hasUnsupportedConditionalNode,
  htmlToDoc,
  liftConditionalMarkers,
  normaliseDocLinks,
  stripRemoteWebFont,
  withConditionalSentinels,
  withResponsiveImages,
} from './render-bridge';
import { TableOverlay } from './table-overlay/table-overlay';
import { TextBubble } from './text-bubble';
import { useHasMounted } from './use-has-mounted';
import { useImageUpload } from './use-image-upload';
import { useNumberInputGuard } from './use-number-input-guard';
import { useRevealFloatingMenus } from './use-reveal-floating-menus';
import { useTextBubbleHost } from './use-text-bubble-host';

/** An inserted variable is fixed: same chip as the stock one, without the popover that edits its id and fallback. */
const ReadOnlyVariableExtension = VariableExtension.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ReadOnlyVariableView, {
      className: 'mly:relative mly:inline-block',
      as: 'div',
    });
  },
});

const DEFAULT_IMAGE_FILE_NAME_PREFIX = 'email-image';

const BODY_RENDER_PENDING_MESSAGE = 'Updating the email body.';

/**
 * The default theme names a web font fetched from a third-party origin. A host whose page CSP or send
 * sanitiser rejects that origin needs the export to keep Inter as a family name and drop the `src`: `setTheme`
 * deep-merges, so omitting the key leaves the default and `webFont` has to be overwritten with `undefined`.
 * `stripRemoteWebFont` also removes any leftover `src`.
 */
const EXPORT_THEME = {
  font: {
    fontFamily: 'Inter',
    fallbackFontFamily: 'sans-serif' as const,
    webFont: undefined,
  },
};

const renderFailureMessage = (error: unknown): string =>
  error instanceof Error && error.message
    ? `The email body could not be generated: ${error.message}`
    : 'The email body could not be generated.';

/**
 * The renderer has no hook for emitting a conditional, so every "Show if" rule rides out as a sentinel and is
 * turned back into a `{{#if}}` bracketing the rendered block.
 */
const renderEmailHtml = async (doc: JSONContent): Promise<string> => {
  const renderer = new Deleditor(withConditionalSentinels(doc));

  renderer.setTheme(EXPORT_THEME);
  renderer.setVariableFormatter(({ variable }) => `{{${variable}}}`);
  renderer.setShouldReplaceVariableValues(false);

  return withResponsiveImages(stripRemoteWebFont(liftConditionalMarkers(await renderer.render())));
};

export interface EmailEditorProps {
  label?: string;
  subLabel?: string | null;
  /** The row's stored design, or null for a legacy row — `html` is then converted to seed the editor. */
  contentJson: JSONContent | null;
  html: string;
  /**
   * The variables offered by the `@` picker. The editor binds this once, when it is created, so an array has to
   * be complete by the time the editor mounts — a host that loads its list asynchronously should not mount the
   * editor until it has resolved, or every variable stays uninsertable for the whole visit. A
   * `VariablesFunction` is called on every keystroke of the picker instead, so it can read live data without
   * that constraint.
   */
  variables?: Variables;
  onChange: (payload: { json: JSONContent; html: string }) => void;
  /**
   * Bumped by Preview so this instance renders the live document, not the last body `onChange` delivered.
   */
  previewRequestId?: number;
  onPreviewReady?: (html: string) => void;
  /**
   * Told every time the editor's own guards accept or reject the current document, and told `true` again when
   * the editor unmounts. A rejected document is never emitted through `onChange`, so the parent is still
   * holding the last body the editor accepted — a save that does not honour this writes that stale body and
   * reports the change the author is looking at as saved. Required so a new call site cannot omit the gate.
   */
  onValidityChange: (isValid: boolean, message?: string) => void;
  /** Mounts the editor read-only and hides the toolbar. */
  disabled?: boolean;
  isRequired?: boolean;
  isError?: boolean;
  errorMessage?: string;
  /** A `mly:`-prefixed class, like every other class the editor compiles. @default 'mly:min-h-[600px]' */
  minHeightClassName?: string;
  className?: string;
  dataTestId?: string;
  /** Base name for a pasted or dropped image that arrives unnamed. @default 'email-image' */
  imageFileNamePrefix?: string;
  /** Replaces the built-in Add Image dialog. */
  renderImageUploadModal?: RenderImageUploadModal;
  /** Hidden from the fixed toolbar. */
  toolbarDisabledControls?: ToolbarControl[];
}

/**
 * The email authoring surface: the editor with its formatting toolbar, table chrome and image upload, and a
 * document that is only emitted once the editor's own guards accept it.
 *
 * Image upload, its limits and the notices it raises come from `DeleditorProvider` (`uploadImage`,
 * `imageUpload`, `notify`), so render this inside one.
 */
export const EmailEditor: FC<EmailEditorProps> = ({
  label,
  subLabel,
  contentJson,
  html,
  variables,
  onChange,
  previewRequestId = 0,
  onPreviewReady,
  onValidityChange,
  disabled = false,
  isRequired = true,
  isError = false,
  errorMessage,
  minHeightClassName = 'mly:min-h-[600px]',
  className,
  dataTestId = 'deleditor-email-editor',
  imageFileNamePrefix = DEFAULT_IMAGE_FILE_NAME_PREFIX,
  renderImageUploadModal,
  toolbarDisabledControls,
}) => {
  const hasMounted = useHasMounted();
  const [initialContent] = useState<JSONContent>(() => cloneDoc(contentJson ?? htmlToDoc(html)));
  const [conditionalError, setConditionalError] = useState<string | null>(null);
  const onChangeRef = useRef(onChange);
  const onValidityChangeRef = useRef(onValidityChange);
  const onPreviewReadyRef = useRef(onPreviewReady);
  const htmlRef = useRef(html);
  const disabledRef = useRef(disabled);
  const renderSeqRef = useRef(0);
  const editorRef = useRef<TiptapEditor | null>(null);
  const editorSurfaceRef = useRef<HTMLDivElement | null>(null);
  /** Mirrors `editorRef` in state so the toolbar and the table overlay re-render once the instance exists. */
  const [tiptapEditor, setTiptapEditor] = useState<TiptapEditor | null>(null);

  onChangeRef.current = onChange;
  onValidityChangeRef.current = onValidityChange;
  onPreviewReadyRef.current = onPreviewReady;
  htmlRef.current = html;
  disabledRef.current = disabled;

  const imageUpload = useImageUpload({
    editorRef,
    fileNamePrefix: imageFileNamePrefix,
    isDisabled: disabled,
  });
  const { onImageUpload, requestImageUpload, isEnabled: isUploadEnabled } = imageUpload;
  const acceptedMimeTypes = imageUpload.limits.acceptedMimeTypes;

  const blocks = useMemo(
    () => createEmailBlocks({ onRequestImageUpload: isUploadEnabled ? requestImageUpload : undefined }),
    [isUploadEnabled, requestImageUpload]
  );

  const extensions = useMemo(
    () => [
      ReadOnlyVariableExtension.configure({
        suggestion: getVariableSuggestions('@'),
        variables,
        variableSuggestionsPopover: GroupedVariableSuggestionsPopover,
      }),
      ImageUploadExtension.configure({
        allowedMimeTypes: acceptedMimeTypes,
        onImageUpload,
      }),
      // Tables are opt-in rather than part of the kit, so the prose editor can leave them out of its own
      // schema; see `createEmailBlocks` for the matching `Table` slash entry.
      ...createTableExtensions(),
      TableBorder,
      // The default trigger needs a space (or line start) before "/"; `allowedPrefixes: null` opens the
      // palette straight after typed text. A "/" glued to a ":" or "/" (a URL) is still ignored, and after a
      // letter or digit ("N/A", "and/or") the palette closes as soon as anything is typed after the "/".
      SlashCommandExtension.configure({
        suggestion: {
          ...getSlashCommandSuggestions(blocks),
          allowedPrefixes: null,
        },
      }),
    ],
    [acceptedMimeTypes, blocks, onImageUpload, variables]
  );

  const editorConfig = useMemo(
    () => ({
      immediatelyRender: false,
      wrapClassName: cn('mly:w-full', minHeightClassName),
      // The fixed `FormattingToolbar` is rendered here and owns its composition, so the editor's own
      // `EditorMenuBar` is switched off entirely rather than extended in place.
      hasMenuBar: false,
      hideContextMenu: true,
      // `prose` caps the editing surface at 65ch regardless of any width set around it, and an image
      // node carries its own size, so both are released here.
      contentClassName: 'mly:max-w-none! mly:[&_img]:max-w-full mly:[&_img]:h-auto',
      // `bodyClassName` is the editor's own public field for the editable body, so it is targeted directly
      // rather than inferred from position: the body stops being an only child the moment a bubble menu shows.
      bodyClassName:
        'mly:mt-0 mly:max-h-[600px] mly:overflow-x-hidden mly:overflow-y-auto mly:border-0 mly:p-4',
    }),
    [minHeightClassName]
  );

  /**
   * The single owner of the rejected state, so the message the author reads and the gate the parent saves
   * behind can never disagree — every path that refuses to emit reports the refusal through here.
   */
  const reportValidity = useCallback((message: string | null) => {
    setConditionalError(message);
    onValidityChangeRef.current(message === null, message ?? undefined);
  }, []);

  /** The gate lives on the parent and outlives this editor, so an unmounted one must not leave it shut. */
  useEffect(
    () => () => {
      onValidityChangeRef.current(true);
    },
    []
  );

  /**
   * Never rejects: the callers cannot await it, and a render failure that escaped would leave the parent
   * holding the previous body while the autosave reported the change as saved.
   *
   * The sequence number is taken before the guards, not after: a guard that rejects returns early, and a render
   * still in flight from the previous edit would otherwise land afterwards, emit its stale body and reopen the
   * gate over the rejection the author is looking at.
   */
  const emitChange = useCallback(
    async (editor: TiptapEditor) => {
      const seq = renderSeqRef.current + 1;
      renderSeqRef.current = seq;

      const json = editor.getJSON();

      if (hasUnsupportedConditionalNode(json)) {
        reportValidity(CONDITIONAL_BLOCK_ERROR);

        return;
      }

      const invalidKey = findInvalidConditionalKey(json);

      if (invalidKey !== null) {
        reportValidity(conditionalKeyError(invalidKey));

        return;
      }

      reportValidity(BODY_RENDER_PENDING_MESSAGE);

      try {
        const persistedJson = normaliseDocLinks(json);
        const nextHtml = await renderEmailHtml(persistedJson);

        if (seq !== renderSeqRef.current) return;

        onChangeRef.current({ json: persistedJson, html: nextHtml });
        reportValidity(null);
      } catch (error) {
        if (seq !== renderSeqRef.current) return;

        reportValidity(renderFailureMessage(error));
      }
    },
    [reportValidity]
  );

  const renderEditorHtml = useCallback(
    async (editor: TiptapEditor): Promise<string> => renderEmailHtml(normaliseDocLinks(editor.getJSON())),
    []
  );

  useEffect(() => {
    if (previewRequestId === 0) return undefined;

    const editor = editorRef.current;
    const onReady = onPreviewReadyRef.current;

    if (!onReady) return undefined;

    if (!editor) {
      onReady(htmlRef.current);

      return undefined;
    }

    let isCancelled = false;

    renderEditorHtml(editor)
      .then((nextHtml) => {
        if (!isCancelled) onReady(nextHtml);
      })
      .catch(() => {
        if (!isCancelled) onReady(htmlRef.current);
      });

    return () => {
      isCancelled = true;
    };
  }, [previewRequestId, renderEditorHtml]);

  /**
   * Keeps the live editor in step with `disabled`. `editable` is a construction option, so a field created
   * read-only would otherwise stay read-only for the life of the mount. `emitUpdate` is false: the default
   * reports a change nobody made.
   */
  useEffect(() => {
    editorRef.current?.setEditable(!disabled, false);
  }, [disabled]);

  const handleCreate = useCallback(
    (editor: TiptapEditor) => {
      editorRef.current = editor;
      setTiptapEditor(editor);
      // The instance is built a tick after the render that decided `disabled`, so it can flip in the gap.
      editor.setEditable(!disabledRef.current, false);

      if (disabledRef.current || htmlRef.current.trim()) return;

      emitChange(editor);
    },
    [emitChange]
  );

  const handleUpdate = useCallback(
    (editor: TiptapEditor) => {
      editorRef.current = editor;

      emitChange(editor);
    },
    [emitChange]
  );

  const hasError = isError || conditionalError !== null;
  const activeErrorMessage = conditionalError ?? errorMessage;
  const isEditorLive = hasMounted && !disabled;

  useRevealFloatingMenus(editorSurfaceRef, isEditorLive);
  useNumberInputGuard(editorSurfaceRef, isEditorLive);
  const textBubbleHost = useTextBubbleHost(editorSurfaceRef, isEditorLive);

  const labelBlock =
    label || subLabel ? (
      <div className="mly:flex mly:w-full mly:flex-col mly:gap-1">
        {label && (
          <div
            className="mly:whitespace-pre-line mly:text-sm mly:font-medium mly:text-gray-900"
            data-testid={`${dataTestId}-label`}
          >
            {label}
            {isRequired ? <span className="mly:text-red-600"> *</span> : null}
          </div>
        )}
        {subLabel && <div className="mly:text-sm mly:text-gray-500">{subLabel}</div>}
      </div>
    ) : null;

  const fieldError =
    hasError && activeErrorMessage ? (
      <p role="alert" className="mly:m-0 mly:text-xs mly:text-red-600">
        {activeErrorMessage}
      </p>
    ) : null;

  const rootClassName = cn('mly:flex mly:flex-col mly:gap-2', className);

  if (!hasMounted) {
    return (
      <div className={rootClassName} data-testid={dataTestId}>
        {labelBlock}
        <div
          className={cn(minHeightClassName, 'mly:rounded-[10px] mly:border mly:border-gray-200 mly:bg-gray-50')}
          aria-hidden
        />
      </div>
    );
  }

  const renderModal = renderImageUploadModal ?? ((props) => <ImageUploadModal {...props} />);

  return (
    <div className={rootClassName} data-testid={dataTestId}>
      {labelBlock}
      <div
        ref={editorSurfaceRef}
        className={cn(
          'mly:relative mly:overflow-visible mly:rounded-[10px] mly:border mly:bg-white',
          // The empty image node's file input would open the OS picker under the dialog this surface opens.
          'mly:[&_.mly-image-drop-zone_input[type=file]]:pointer-events-none',
          hasError
            ? 'mly:border-red-600'
            : 'mly:border-gray-200 mly:hover:border-gray-400 mly:focus-within:border-blue-600'
        )}
        onClickCapture={imageUpload.handleEditorContainerClick}
      >
        {tiptapEditor && !disabled && (
          <FormattingToolbar editor={tiptapEditor} disabledControls={toolbarDisabledControls} />
        )}
        <Editor
          contentJson={initialContent}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
          extensions={extensions}
          config={editorConfig}
          blocks={blocks}
          editable={!disabled}
        />
        {tiptapEditor && textBubbleHost && (
          <TextBubble
            editor={tiptapEditor}
            host={textBubbleHost}
            disabledControls={toolbarDisabledControls}
          />
        )}
        {tiptapEditor && (
          <TableOverlay editor={tiptapEditor} containerRef={editorSurfaceRef} disabled={disabled} />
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
      {fieldError}
    </div>
  );
};
