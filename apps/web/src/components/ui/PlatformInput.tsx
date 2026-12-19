import { GlassInput, type GlassInputProps } from '@/components/liquid-glass/glass-input';

export { GlassInputError } from '@/components/liquid-glass/glass-input';

const fieldOptics = {
  inner: 0.85,
  reflection: 0.85,
  caustic: 0.7,
  rim: 1,
  shadow: 0.3,
  shadowOffset: 0.45,
  shadowSoftness: 0.85,
};

export function PlatformInput({ optics, ...props }: GlassInputProps) {
  return <GlassInput {...props} optics={optics ? { ...fieldOptics, ...optics } : fieldOptics} />;
}
