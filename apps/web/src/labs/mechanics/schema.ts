/**
 * Façade locale du laboratoire. Le contrat Zod canonique est partagé avec le
 * serveur afin qu'un même MechanicalSceneIR soit validé des deux côtés.
 */
export {
  MechanicalBodySchema,
  MechanicalConstraintSchema,
  MechanicalEnvironmentSchema,
  MechanicalExternalForceSchema,
  MechanicalFrameSchema,
  MechanicalSceneIRSchema,
  MechanicalSceneSchema,
  MechanicalSimulationConfigSchema,
  MechanicalSurfaceSchema,
  MechanicalUncertaintySchema,
  MechanicsAskRequestSchema,
  MechanicsAskResponseSchema,
  MechanicsChatMessageSchema,
  MechanicsMetricValueSchema,
  MechanicsPatchSchema,
  MechanicalPresetTypeSchema,
} from '@nexus-cad/unified-kernel';
export type {
  MechanicalBody,
  MechanicalConstraint,
  MechanicalEnvironment,
  MechanicalExternalForce,
  MechanicalFrame,
  MechanicalScene,
  MechanicalSceneIR,
  MechanicalSimulationConfig,
  MechanicalSize,
  MechanicalSurface,
  MechanicalUncertainty,
  MechanicsAskRequest,
  MechanicsAskResponse,
  MechanicsChatMessage,
  MechanicsMetricValue,
  MechanicsPatch,
  MechanicalPresetType,
} from '@nexus-cad/unified-kernel';
export { applyMechanicsPatch } from '@nexus-cad/unified-kernel';
