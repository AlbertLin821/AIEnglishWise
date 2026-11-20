type SessionStorage = Pick<Storage, 'getItem' | 'removeItem'>;

export function clearRejectedSession(token: string, storage: SessionStorage): 'teacher' | 'student' | null {
  if (!token) return null;
  if (storage.getItem('studentToken') === token) {
    storage.removeItem('studentToken');
    storage.removeItem('student');
    return 'student';
  }
  if (storage.getItem('token') === token) {
    storage.removeItem('token');
    storage.removeItem('teacher');
    return 'teacher';
  }
  return null;
}
