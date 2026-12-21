import { isEditableDomElement } from "@villages/world";
import type { MapEditorStore } from "../store/map-editor-store";

/**
 * Handles global editor keyboard shortcuts (undo/redo, tool hotkeys, Alt/Shift modifiers).
 */
export class EditorHotkeyController {
  private readonly store: MapEditorStore;
  private disposed = false;

  constructor(store: MapEditorStore) {
    this.store = store;
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", this.handleKeyDown, true);
      window.addEventListener("keyup", this.handleKeyUp, true);
      window.addEventListener("blur", this.handleBlur);
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (typeof window !== "undefined") {
      window.removeEventListener("keydown", this.handleKeyDown, true);
      window.removeEventListener("keyup", this.handleKeyUp, true);
      window.removeEventListener("blur", this.handleBlur);
    }
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (isEditableDomElement(event.target)) {
      return;
    }

    if (this.handleHistoryShortcut(event)) {
      return;
    }

    this.syncModifierDown(event);

    if (event.repeat || event.metaKey || event.ctrlKey || event.code === "Space") {
      return;
    }

    const nextMode = this.store.toolRegistry.resolveHotkey(event.key);
    if (nextMode) {
      event.preventDefault();
      this.store.setMode(nextMode);
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    const altReleased = !event.altKey && (event.code === "AltLeft" || event.code === "AltRight");
    const shiftReleased =
      !event.shiftKey &&
      (event.key === "Shift" || event.code === "ShiftLeft" || event.code === "ShiftRight");

    if (altReleased || shiftReleased) {
      this.store.setModifiers({
        ...(altReleased ? { altPressed: false } : {}),
        ...(shiftReleased ? { shiftPressed: false } : {}),
      });
    }
  };

  private readonly handleBlur = (): void => {
    this.store.setModifiers({ altPressed: false, shiftPressed: false });
  };

  private handleHistoryShortcut(event: KeyboardEvent): boolean {
    if (!event.metaKey && !event.ctrlKey) {
      return false;
    }
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) {
        this.store.redo();
      } else {
        this.store.undo();
      }
      return true;
    }
    if (key === "y") {
      event.preventDefault();
      this.store.redo();
      return true;
    }
    return false;
  }

  private syncModifierDown(event: KeyboardEvent): void {
    const shiftPressed = event.shiftKey || event.key === "Shift";
    const altPressed = event.altKey || event.code === "AltLeft" || event.code === "AltRight";
    if (shiftPressed || altPressed) {
      this.store.setModifiers({
        ...(shiftPressed ? { shiftPressed: true } : {}),
        ...(altPressed ? { altPressed: true } : {}),
      });
    }
  }
}
