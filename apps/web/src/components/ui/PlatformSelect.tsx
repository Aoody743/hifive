import {
  Select, SelectContent, SelectEmpty, SelectGroup, SelectGroupLabel, SelectInput,
  SelectItem, SelectItemIndicator, SelectList, SelectTrigger, type ListFilter,
} from '@ui-sdk/react/select';
import { ArrowDown01Icon, Search01Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { t } from '@/lib/locale';
import './platform-select.css';

type Option<T> = { value: T; label: string; count?: number };
type OptionGroup<T> = { group: string; options: Option<T>[] };

export function PlatformSelect<T extends string>({ label, value, options, change, search, placeholder, disabled }: {
  label: string;
  value: T;
  options: (Option<T> | OptionGroup<T>)[];
  change: (next: T) => void;
  search?: { label: string; filter: ListFilter<T> };
  placeholder?: string;
  disabled?: boolean;
}) {
  const current = options.flatMap(item => 'group' in item ? item.options : [item])
    .find(item => item.value === value);
  const item = ({ value, label, count }: Option<T>) => (
    <SelectItem key={value} className="platform-option" value={value} label={label}>
      <span>{label}</span>
      {!!count && <small>{count}</small>}
      <SelectItemIndicator><HugeiconsIcon icon={Tick02Icon} size={16} aria-hidden /></SelectItemIndicator>
    </SelectItem>
  );
  return <Select<T> value={current ? value : null} disabled={disabled} filter={search?.filter}
    onValueChange={next => { if (next !== null) change(next); }}>
    <SelectTrigger className="platform-select" type="button" aria-label={label}
      title={current?.label ?? placeholder} data-active={!!value}>
      <span className="truncate">{current?.label ?? placeholder}</span>
      <HugeiconsIcon icon={ArrowDown01Icon} size={15} aria-hidden />
    </SelectTrigger>
    <SelectContent className="platform-options" data-search={!!search} sideOffset={6} collisionPadding={10}>
      {search && <div className="platform-filter">
        <HugeiconsIcon icon={Search01Icon} size={17} aria-hidden />
        <SelectInput aria-label={search.label} placeholder={search.label} maxLength={80} />
      </div>}
      <SelectList className="platform-list">
        {options.map(option => 'group' in option ? <SelectGroup key={option.group}>
          <SelectGroupLabel className="platform-group">{option.group}</SelectGroupLabel>
          {option.options.map(item)}
        </SelectGroup> : item(option))}
      </SelectList>
      {search && <SelectEmpty className="platform-empty">{t('没有找到课程，试试中文或英文课名。')}</SelectEmpty>}
    </SelectContent>
  </Select>;
}
