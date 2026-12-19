export const courseLibrary = 'https://github.com/Aoody743/hifive-courses';

export function courseFolder(id: string) {
  return courseLibrary + '/tree/main/courses/' + encodeURIComponent(id);
}

export function courseDocument(id: string, filename: string) {
  return courseLibrary + '/blob/main/courses/' + encodeURIComponent(id) + '/files/' + encodeURIComponent(filename);
}
