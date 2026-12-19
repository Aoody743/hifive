// Use the kit's animated silhouette as a mask, not a new transition. This keeps
// its drag, rebound, split buttons and popup morphs intact even after release.
export function GlassMaterials() {
  return (
    <svg aria-hidden="true" width="0" height="0" className="pointer-events-none absolute">
      <defs>
        {(['stage', 'selection', 'surface'] as const).map(tone => (
          <filter key={tone} id={`hfi-${tone}`} colorInterpolationFilters="sRGB">
            <feComponentTransfer in="SourceAlpha" result="shape">
              <feFuncA type="linear" slope="1.5" intercept="-0.5" />
            </feComponentTransfer>
            <feFlood floodColor={`var(--${tone})`} />
            <feComposite in2="shape" operator="in" />
          </filter>
        ))}
      </defs>
    </svg>
  );
}
