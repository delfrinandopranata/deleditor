import { useEffect } from 'react';

const UPLOAD_CONSOLE_MESSAGES = new Set(['Image upload failed', 'Error uploading image:']);

let consoleFilterMounts = 0;
let originalConsoleError: typeof console.error | null = null;

/**
 * The upload plugin and the image and logo drop zones `console.error` every rejected `onImageUpload`, and a
 * framework dev overlay turns each into a page-level red banner on top of the notice the editor already
 * raised. Swallow exactly those two messages while an editor is mounted; everything else passes through.
 *
 * The counter is module state on purpose, and there must be exactly one copy of this module: two
 * would patch `console.error` independently, and the first unmount would restore the wrong function
 * and leave the session permanently wrapped. Several editors on one screen are ordinary, so mount and
 * unmount are counted rather than assumed to pair up.
 */
export const useUploadConsoleFilter = () => {
  useEffect(() => {
    consoleFilterMounts += 1;

    if (consoleFilterMounts === 1) {
      originalConsoleError = console.error;
      console.error = (...args: unknown[]) => {
        if (typeof args[0] === 'string' && UPLOAD_CONSOLE_MESSAGES.has(args[0])) {
          return;
        }

        originalConsoleError?.(...args);
      };
    }

    return () => {
      consoleFilterMounts -= 1;

      if (consoleFilterMounts === 0 && originalConsoleError) {
        console.error = originalConsoleError;
        originalConsoleError = null;
      }
    };
  }, []);
};
