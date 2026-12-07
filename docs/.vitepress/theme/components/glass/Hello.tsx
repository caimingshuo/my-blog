import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'

// A first island, to see that the stack works: one button and one card.
export function Hello() {
  return (
    <div className="flex flex-wrap items-center gap-3 p-6">
      <GlassButton size="lg">Get started</GlassButton>
      <GlassCard className="w-64 p-5">
        <p className="font-semibold">A card</p>
        <p className="text-sm opacity-60">Over the page's glow</p>
      </GlassCard>
    </div>
  )
}
