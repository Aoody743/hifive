export const courseLibrary = 'https://github.com/Aoody743/hifive-courses';

export function courseFolder(id: string) {
  return courseLibrary + '/tree/main/courses/' + encodeURIComponent(id);
}

export function suggestSource(id: string) {
  const params = new URLSearchParams({ template: 'official-material.yml', title: '[资料] ' + id + ' ' });
  return courseLibrary + '/issues/new?' + params;
}
