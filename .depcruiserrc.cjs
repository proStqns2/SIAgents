const features = ['cad-3d', 'mechanical', 'electronics', 'aerospace', 'agents'];
const featureRules = features.flatMap((fromFeature) =>
  features
    .filter((toFeature) => toFeature !== fromFeature)
    .map((toFeature) => ({
      name: `no-${fromFeature}-to-${toFeature}`,
      severity: 'error',
      from: { path: `^apps/web/src/features/${fromFeature}/` },
      to: { path: `^apps/web/src/features/${toFeature}/` },
    })),
);

module.exports = {
  forbidden: [
    {
      name: 'no-circular-dependencies',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'kernel-does-not-import-ui',
      severity: 'error',
      from: { path: '^packages/unified-kernel/' },
      to: { path: '^packages/(ui|tokens|motion|icons)/' },
    },
    ...featureRules,
  ],
};
