export type ClassValue = string | number | bigint | boolean | null | undefined;

/** 合併 className，不引入 clsx 依賴。 */
export function cn(...values: ClassValue[]): string {
  return values
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .join(' ');
}
