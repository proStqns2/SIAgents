import { z } from 'zod';

export const LAYER_NAME_PATTERN = /^[A-Z0-9_\- ]{1,48}$/;

export const LayerSchema = z.object({
  id: z.string().min(1),
  code: z.string().regex(/^\d{2}([A-Z]{1,4})?$/, 'Code calque attendu : 2 chiffres, suffixe optionnel'),
  name: z.string().regex(LAYER_NAME_PATTERN, 'Nom de calque : majuscules, chiffres, tirets, espaces'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Couleur hex #RRGGBB'),
  visible: z.boolean(),
  locked: z.boolean(),
  lineWeight: z.number().min(0.05).max(2.0),
  /** Nombre d'entités présentes sur le calque (dénormalisé, calculé). */
  entityCount: z.number().int().nonnegative(),
});

export type Layer = z.infer<typeof LayerSchema>;

export const LayerPatchSchema = LayerSchema.partial().omit({ id: true, entityCount: true });
export type LayerPatch = z.infer<typeof LayerPatchSchema>;
