import { useEffect, useState } from "react";

const hasFiles = (event) => Boolean(event.dataTransfer?.types.includes("Files"));

// A file dropped outside a drop zone would otherwise replace the app with that file.
function blockMissedDrop(event) {
  if (event.defaultPrevented || !hasFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "none";
}

export function useFileDrop({ disabled, onFiles }) {
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    // Each zone needs its own listener, or the first one to unmount would remove it for all.
    const guard = (event) => blockMissedDrop(event);
    window.addEventListener("dragover", guard);
    window.addEventListener("drop", guard);
    return () => {
      window.removeEventListener("dragover", guard);
      window.removeEventListener("drop", guard);
    };
  }, []);

  const dropProps = {
    onDragOver(event) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (!disabled) setDragging(true);
    },
    onDragLeave(event) {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
        setDragging(false);
      }
    },
    onDrop(event) {
      event.preventDefault();
      setDragging(false);
      const { files } = event.dataTransfer;
      if (!disabled && files.length) onFiles(files);
    },
  };

  return { dragging, dropProps };
}
