import { GlassTabs, type GlassTabsProps } from '@/components/liquid-glass';

// GlassLens samples RGB without alpha. Give it the same opaque tint at rest and in motion.
export function PlatformTabs<T extends string>(props: GlassTabsProps<T>) {
  return (
    <div className="relative isolate inline-flex w-fit max-w-full rounded-full align-middle">
      <GlassTabs highlightClassName="bg-[var(--selection)] shadow-sm" {...props} />
    </div>
  );
}
