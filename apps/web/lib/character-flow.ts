import type { CharacterSummary } from "@villages/shared";
import {
  CharacterFlowService,
  type PersistAndEnterDeps,
  type PersistAndEnterParams,
} from "./character-flow-service";

export { CharacterFlowService, type PersistAndEnterDeps, type PersistAndEnterParams };

/**
 * Persists character customizations before linking the hero to a realm and joining.
 * Any failure during customization persistence aborts linking and realm entry.
 */
export function persistAndEnterRealm(
  params: PersistAndEnterParams,
  deps: PersistAndEnterDeps
): Promise<CharacterSummary> {
  return new CharacterFlowService(deps).persistAndEnter(params);
}
