import { useLanguage } from '@/lib/locale';

export function FigureRefusal({inline=false}:{inline?:boolean}={}) {
  const en=useLanguage()==='en';
  const Tag=inline?'span':'p';
  return <Tag role="status">{en ? 'This figure contains restricted political content and cannot be displayed.' : '这个图形包含受限政治内容，无法展示。'}</Tag>;
}
