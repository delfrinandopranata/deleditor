'use client';

import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ImageUploadModalProps {
  onClose: () => void;
  onUpload: (files: File[]) => Promise<void>;
  /** How many pictures one submit may carry; above one the picker and the drop area accept several. */
  filesLimit: number;
  acceptedMimeTypes: string[];
  maxFileSizeMb: number;
}

/** The host replaces the default modal by returning its own from this. */
export type RenderImageUploadModal = (props: ImageUploadModalProps) => React.ReactNode;

const BUTTON_CLASS =
  'mly:rounded-md mly:border mly:border-gray-300 mly:bg-white mly:px-3 mly:py-1.5 mly:text-sm mly:text-gray-900 mly:hover:bg-gray-100 mly:disabled:opacity-50';

/**
 * A minimal Add Image dialog: a file picker and a drop area, nothing the host has to style. It lists what it
 * accepts but does not police it - `useImageUpload` is the gate on every path, this one included, so a
 * refused file is reported once and the dialog stays open for another try.
 */
export const ImageUploadModal = ({
  onClose,
  onUpload,
  filesLimit,
  acceptedMimeTypes,
  maxFileSizeMb,
}: ImageUploadModalProps) => {
  const [files, setFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const isMultiple = filesLimit > 1;

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  const chooseFiles = (chosen: File[]) => setFiles(chosen.slice(0, filesLimit));

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    chooseFiles(Array.from(event.target.files ?? []));
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDraggingOver(false);
    chooseFiles(Array.from(event.dataTransfer.files));
  };

  const handleSubmit = async () => {
    setIsUploading(true);

    try {
      await onUpload(files);
    } finally {
      setIsUploading(false);
    }
  };

  return createPortal(
    <div
      className="mly:fixed mly:inset-0 mly:z-[100] mly:flex mly:items-center mly:justify-center mly:bg-black/40"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Add image"
        tabIndex={-1}
        data-testid="image-upload-modal"
        className="mly:flex mly:w-full mly:max-w-md mly:flex-col mly:gap-4 mly:rounded-xl mly:bg-white mly:p-5 mly:text-gray-900 mly:shadow-xl mly:outline-hidden"
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;

          event.stopPropagation();
          onClose();
        }}
      >
        <h2 className="mly:text-base mly:font-semibold">{isMultiple ? 'Add images' : 'Add image'}</h2>

        <label
          className={`mly:flex mly:cursor-pointer mly:flex-col mly:items-center mly:gap-1 mly:rounded-lg mly:border mly:border-dashed mly:p-6 mly:text-center mly:text-sm ${
            isDraggingOver ? 'mly:border-blue-600 mly:bg-blue-50' : 'mly:border-gray-300'
          }`}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDrop}
        >
          <span>{isMultiple ? 'Drop images here or choose them from your device' : 'Drop an image here or choose one from your device'}</span>
          <span className="mly:text-xs mly:text-gray-500">
            Up to {maxFileSizeMb} MB each{isMultiple ? `, ${filesLimit} at most` : ''}
          </span>
          <input
            type="file"
            className="mly:sr-only"
            accept={acceptedMimeTypes.join(',')}
            multiple={isMultiple}
            data-testid="image-upload-input"
            onChange={handleChange}
          />
        </label>

        {files.length > 0 && (
          <ul className="mly:m-0 mly:flex mly:list-none mly:flex-col mly:gap-1 mly:p-0 mly:text-sm">
            {files.map((file) => (
              <li key={`${file.name}-${file.size}`} className="mly:truncate">
                {file.name}
              </li>
            ))}
          </ul>
        )}

        <div className="mly:flex mly:justify-end mly:gap-2">
          <button type="button" className={BUTTON_CLASS} onClick={onClose} data-testid="image-upload-cancel">
            Cancel
          </button>
          <button
            type="button"
            className={`${BUTTON_CLASS} mly:bg-gray-900 mly:text-white mly:hover:bg-gray-800`}
            disabled={files.length === 0 || isUploading}
            onClick={handleSubmit}
            data-testid="image-upload-submit"
          >
            {isUploading ? 'Uploading…' : isMultiple ? 'Add images' : 'Add image'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
