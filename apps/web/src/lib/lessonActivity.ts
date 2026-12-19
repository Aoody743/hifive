import { createContext, useContext } from 'react';

export const LessonActivityContext = createContext(true);

export function useLessonActive() {
  return useContext(LessonActivityContext);
}
