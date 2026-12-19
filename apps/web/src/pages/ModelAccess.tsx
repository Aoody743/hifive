import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '@/lib/locale';
import { apiRequest } from '@/lib/api';
import { toast } from '@/components/liquid-glass/glass-toast';
import './model-access.css';

type Entry = { id:string; chatName:string; advanced:boolean; api:boolean; apiId:string; apiLabel:string };
type Config = { defaultId:string; tiers:Record<'fast'|'balanced'|'deep',string>; entries:Entry[] };
type Props = {
  models: {id:string; enabled:boolean; publicModelId:string; capabilities:string[]}[];
  rules: {scope?:string; isFallback:boolean; priority:number; weight:number; enabled:boolean; publicModelId:string; providerName:string; upstreamModelId:string}[];
};

export function ModelAccess({models,rules}:Props) {
  const en = useLanguage() === 'en';
  const qc = useQueryClient();
  const query = useQuery({
    queryKey:['model-access'],
    queryFn:async () => (await apiRequest<Config>('/api/v1/admin/model-access')).data,
  });
  const [draft,setDraft] = useState<Config>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const data = draft ?? query.data;
  if (!models.length) return <p className="ops-state">{en ? 'Add a model under Pricing first.' : '请先在「模型定价」中新增模型。'}</p>;
  if (!data) return <div className="ops-state">{query.isError ? <button onClick={()=>void query.refetch()}>{en?'Retry':'重试'}</button> : en?'Loading…':'正在加载…'}</div>;
  const chat = models.filter(m=>m.enabled && m.capabilities.includes('chat') && rules.some(r=>r.enabled && r.scope!=='api' && r.publicModelId===m.publicModelId));
  const rows = models.map(m=>({m,entry:data.entries.find(e=>e.id===m.id)}));
  const options = chat.map(m=><option key={m.id} value={m.id}>{m.publicModelId}</option>);
  const levels = {fast:en?'Fast':'快速', balanced:en?'Balanced':'均衡', deep:en?'Deep':'深入'};
  const update = (patch:Partial<Config>) => { setError(''); setDraft({...data,...patch}); };
  const edit = (entry:Entry,patch:Partial<Entry>) => {
    const tiers = {...data.tiers};
    if (patch.advanced === false) for (const tier of Object.keys(tiers) as (keyof typeof tiers)[]) {
      if (tiers[tier]===entry.id) tiers[tier]='';
    }
    update({tiers,entries:data.entries.map(e=>e===entry?{...e,...patch}:e)});
  };
  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<Config>('/api/v1/admin/model-access',{method:'POST',body:JSON.stringify(draft)});
      qc.setQueryData(['model-access'],res.data);
      setDraft(undefined);
      void qc.invalidateQueries({queryKey:['models-catalog']});
      toast({title:en?'Model settings saved':'模型配置已保存'});
    } catch (err) { setError(err instanceof Error ? err.message : '保存失败'); }
    finally {setBusy(false);}
  }
  return <form className="model-access" onSubmit={e=>{e.preventDefault();void save()}}>
    <fieldset disabled={busy}>
      <div className="access-defaults">
        <label>{en?'Simple mode (default)':'简洁模式（默认）'}
          <select required value={data.defaultId} onChange={e=>update({defaultId:e.target.value})}>
            <option value="" disabled>{en?'Choose model':'选择模型'}</option>{options}
          </select>
        </label>
        {(Object.keys(levels) as (keyof typeof levels)[]).map(k=><label key={k}>{en?'Advanced · ':'高级模式 · '}{levels[k]}
          <select value={data.tiers[k]} onChange={e=>update({tiers:{...data.tiers,[k]:e.target.value}})}>
            <option value="">{en?'Off':'不显示'}</option>
            {options.filter(o=>data.entries.some(e=>e.id===o.key && e.advanced))}
          </select>
        </label>)}
      </div>
      <div className="access-list">
        <div className="access-head">
          <span>{en?'Route → Upstream':'内部路由 → 上游'}</span><span>{en?'Advanced · Chat name':'高级模式 · 显示名称'}</span>
          <span>{en?'API · Model ID':'API · 调用 ID'}</span><span>{en?'Client display name':'客户端显示名'}</span>
        </div>
        {rows.map(({m,entry})=>{
          if (!entry) return null;
          const routes=rules.filter(r=>r.enabled && r.publicModelId===m.publicModelId).sort((a,b)=>Number(a.isFallback)-Number(b.isFallback)||a.priority-b.priority);
          const field=(key:'chatName'|'apiId'|'apiLabel',label:string,disabled:boolean)=>
            <input type="text" aria-label={m.publicModelId+' '+label} value={entry[key]} disabled={disabled}
              required={key!=='apiLabel'} maxLength={128} autoComplete="off"
              placeholder={key==='apiLabel'?entry.apiId:undefined}
              onChange={e=>edit(entry,{[key]:e.target.value})}/>;
          const advanced=en?'Advanced':'高级模式';
          const apiName=en?'API ID':'API 调用 ID';
          const client=en?'Client name':'客户端显示名';
          return <div className="access-row" key={m.id}>
            <div><b>{m.publicModelId}</b>
              {!m.enabled ? <small>{en?'Disabled':'已停用'}</small> : routes.length ? routes.map((r,i)=>
                <small key={i}>{r.scope==='api'?'API · ':r.scope==='chat'?(en?'Chat · ':'聊天 · '):''}{r.isFallback?(en?'Backup · ':'备用 · '):''}{r.providerName} → {r.upstreamModelId}</small>) : <small>{en?'No route':'未配置路由'}</small>}
            </div>
            <div><span>{advanced}</span><input type="checkbox" checked={entry.advanced} disabled={!chat.includes(m)}
              aria-label={advanced+' '+m.publicModelId} onChange={e=>edit(entry,{advanced:e.target.checked})}/>
              {field('chatName',en?'Chat name':'聊天名称',!entry.advanced || !chat.includes(m))}</div>
            <div><span>{apiName}</span><input type="checkbox" checked={entry.api} disabled={!m.enabled}
              aria-label={'API '+m.publicModelId} onChange={e=>edit(entry,{api:e.target.checked})}/>
              {field('apiId',apiName,!entry.api || !m.enabled)}</div>
            <div><span>{client}</span>{field('apiLabel',client,!entry.api || !m.enabled)}</div>
          </div>;
        })}
      </div>
      <p>{en?'Clients discover and call the API ID via /v1/models. Leave the display name blank to use the ID. Renaming the ID requires updating existing clients.':'客户端通过 /v1/models 发现模型，调用时使用 API ID。显示名留空时沿用 ID。修改 ID 后，已有客户端也需要更新。'}</p>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={!draft} onClick={()=>{setDraft(undefined);setError('')}}>{en?'Discard changes':'撤销修改'}</button>
        <button type="submit" disabled={!draft}>{en?'Save changes':'保存配置'}</button></footer>
    </fieldset>
  </form>;
}
