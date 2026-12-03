import { useEffect } from 'react';

/**
 * Synchronizes `document.title` reactively whenever `title` changes.
 */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    if (title && document.title !== title) {
      document.title = title;
    }
  }, [title]);
}
