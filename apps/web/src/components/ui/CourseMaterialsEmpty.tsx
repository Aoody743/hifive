import { suggestSource } from '@/lib/courseLibrary';
import { useLanguage } from '@/lib/locale';

export function CourseMaterialsEmpty({ id }: { id: string }) {
  const en = useLanguage() === 'en';
  return <div className="no-course-materials">
    <span>{en ? 'No official materials available' : '暂无官方资料'}</span>
    <a href={suggestSource(id)} target="_blank" rel="noopener noreferrer">
      {en ? 'Suggest a source' : '提交资料来源'}
    </a>
  </div>;
}
