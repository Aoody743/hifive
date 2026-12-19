import { useCallback, useRef } from 'react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  GlassPopover, GlassPopoverContent, GlassPopoverTitle, GlassPopoverTrigger,
} from '@/components/liquid-glass/glass-popover';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { t } from '@/lib/locale';

export interface CatalogModel {
  publicModelId: string;
  displayName: string;
  chatDefault?: boolean;
  advanced?: boolean;
  tiers?: ReplyTier[];
  capabilities: string[];
  enabled: boolean;
}

export type ReplyTier = 'fast' | 'balanced' | 'deep';

interface Tier {
  id: ReplyTier;
  model: CatalogModel;
  effort: 'off' | 'low' | 'medium' | 'high';
}

// The gateway publishes named routes. Don't guess a provider's speed or
// reasoning support from its display name, price or position in the catalog.
export function defaultChat(models: CatalogModel[]): Tier | undefined {
  const model = models.find(m => m.chatDefault);
  if (model) return { id: 'balanced', model, effort: model.capabilities.includes('reasoning') ? 'medium' : 'off' };
  if (models.some(m => m.chatDefault !== undefined)) return undefined;
  const tiers = availableTiers(models);
  return tiers.find(t => t.id === 'balanced') ?? tiers[0];
}

export function availableTiers(models: CatalogModel[]): Tier[] {
  const chat = models.filter(m => m.enabled && m.capabilities.includes('chat'));
  if (chat.some(m => m.tiers)) {
    const choices: Tier[] = [];
    for (const id of ['fast', 'balanced', 'deep'] as const) {
      const model = chat.find(m => m.advanced && m.tiers?.includes(id));
      if (model) choices.push({ id, model, effort: !model.capabilities.includes('reasoning') ? 'off'
        : id === 'fast' ? 'low' : id === 'deep' ? 'high' : 'medium' });
    }
    return choices;
  }
  const route = (id: string) => chat.find(m => m.publicModelId === id);
  const fast = route('hfi-fast');
  const balanced = route('hfi-balanced');
  const smart = route('hfi-smart');
  const advanced = route('hfi-advanced');
  const standard = balanced ?? smart;
  const deep = [advanced, smart].find(m => m !== standard && m?.capabilities.includes('reasoning'));
  const tiers: Tier[] = [];
  if (fast) tiers.push({ id: 'fast', model: fast, effort: fast.capabilities.includes('reasoning') ? 'low' : 'off' });
  if (standard) tiers.push({ id: 'balanced', model: standard, effort: standard.capabilities.includes('reasoning') ? 'medium' : 'off' });
  if (deep) tiers.push({ id: 'deep', model: deep, effort: 'high' });
  // A custom-only catalog still supports chat, but not invented speed levels.
  if (!tiers.length && chat.length) tiers.push({ id: 'balanced', model: chat[0], effort: 'off' });
  return tiers;
}

interface Props {
  choices: Tier[];
  selected: Tier;
  onChange: (tier: ReplyTier) => void;
  disabled: boolean;
}

// Popover content lives in the top layer. Make room only while it is mounted,
// keeping the end of an active transcript in view and a roomy greeting still.
function useTierPlacement() {
  const trigger = useRef<HTMLButtonElement>(null);
  const reserve = useCallback((content: HTMLDivElement | null) => {
    const row = trigger.current?.closest<HTMLElement>('.composer-row');
    const stage = row?.closest<HTMLElement>('.chat-stage');
    const panel = content?.closest<HTMLElement>('.tier-popover');
    const section = row?.parentElement;
    if (!row || !section || !stage || !panel) return;

    const viewport = window.visualViewport;
    const log = stage.querySelector<HTMLElement>('[role=log]');
    const fit = () => {
      const pinned = log && log.scrollHeight - log.scrollTop - log.clientHeight < 2;
      row.style.removeProperty('margin-bottom');
      section.style.removeProperty('translate');
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      // Eight pixels below the shell, plus a twelve-pixel viewport inset.
      const limit = bottom - panel.offsetHeight - 20;
      const lift = Math.ceil(row.getBoundingClientRect().bottom - limit);
      // In the centered greeting only half of a margin moves the row up.
      if (lift > 0) row.style.marginBottom = (log ? lift : lift * 2) + 'px';
      // In landscape the transcript can be fully collapsed. Pan just the
      // remaining overflow into view without resizing the draft or the slider.
      const overflow = Math.ceil(row.getBoundingClientRect().bottom - limit);
      if (overflow > 0) section.style.translate = '0 -' + overflow + 'px';
      if (log) log.style.visibility = overflow > 0 ? 'hidden' : '';
      if (pinned) log.scrollTop = log.scrollHeight;
    };
    stage.style.overflow = 'clip';
    fit();
    const resize = new ResizeObserver(fit);
    for (const el of [stage, row, panel]) resize.observe(el);
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      resize.disconnect();
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      row.style.removeProperty('margin-bottom');
      section.style.removeProperty('translate');
      stage.style.removeProperty('overflow');
      log?.style.removeProperty('visibility');
    };
  }, []);
  return { trigger, reserve };
}

export function ReplyTierSlider({ choices, selected, onChange, disabled }: Props) {
  const { trigger, reserve } = useTierPlacement();
  const labels = { fast: t('快速'), balanced: t('均衡'), deep: t('深入') };
  if (choices.length === 1) {
    return <span className="px-2 text-sm text-muted-foreground">{labels[selected.id]}</span>;
  }
  return (
    <GlassPopover tempo="quick">
      <GlassPopoverTrigger ref={trigger} className="composer-quiet !h-10 !gap-1 !px-2" disabled={disabled}
        aria-label={t('回答档位：{0}', labels[selected.id])}>
        {labels[selected.id]}<HugeiconsIcon icon={ArrowDown01Icon} className="!size-3.5" />
      </GlassPopoverTrigger>
      <GlassPopoverContent className="tier-popover [position-try-fallbacks:none]! [@media(max-height:360px)]:py-1!"
        over="edge" side="bottom" align="end" sideOffset={16}>
        <GlassPopoverTitle className="sr-only">{t('回答档位')}</GlassPopoverTitle>
        <div ref={reserve} className="reply-tiers">
          <RangeSlider
            label={t('回答档位')}
            stops={choices.map(choice => labels[choice.id])}
            value={choices.indexOf(selected)}
            min={0} max={choices.length - 1} step={1}
            size="sm" color="#3291ff" disabled={disabled} showValue={false}
            onChange={index => onChange(choices[index].id)}
          />
        </div>
      </GlassPopoverContent>
    </GlassPopover>
  );
}
