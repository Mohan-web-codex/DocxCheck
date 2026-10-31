import { useState, useEffect } from 'react';

export interface SelectionState {
  text: string;
  x: number;
  y: number;
  isVisible: boolean;
}

export function useTextSelection(containerRef: React.RefObject<HTMLElement | null>) {
  const [selection, setSelection] = useState<SelectionState>({
    text: '',
    x: 0,
    y: 0,
    isVisible: false,
  });

  useEffect(() => {
    function handleMouseUp() {
      const activeSelection = window.getSelection();

      if (!activeSelection || activeSelection.isCollapsed) {
        setSelection((prev) => ({ ...prev, isVisible: false }));
        return;
      }

      const selectedText = activeSelection.toString().trim();
      if (!selectedText) {
        setSelection((prev) => ({ ...prev, isVisible: false }));
        return;
      }

      // Check if selection is within the target container
      if (
        containerRef.current &&
        !containerRef.current.contains(activeSelection.anchorNode)
      ) {
        setSelection((prev) => ({ ...prev, isVisible: false }));
        return;
      }

      const range = activeSelection.getRangeAt(0);
      const rect = range.getBoundingClientRect();

      setSelection({
        text: selectedText,
        x: rect.left + rect.width / 2,
        y: rect.top - 10, // Position slightly above the selected text
        isVisible: true,
      });
    }

    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [containerRef]);

  const clearSelection = () => {
    window.getSelection()?.removeAllRanges();
    setSelection((prev) => ({ ...prev, isVisible: false }));
  };

  return { selection, clearSelection };
}

