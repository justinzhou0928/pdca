import { can, type Capability, type ProjectRole } from "@pdca/shared";
import { forbidden } from "../../infra/errors.js";

/** Server-side capability gate. Routes call this before entering a write use case. */
export function requireCapability(role: ProjectRole, capability: Capability): void {
  if (!can(role, capability)) throw forbidden();
}
