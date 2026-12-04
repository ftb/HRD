export const DEFAULT_DATABASE_URL: string;
export function databaseUrl(env?: Record<string, string | undefined>): string;
export function sslOptions(env?: Record<string, string | undefined>): { rejectUnauthorized: boolean; ca?: string } | undefined;
export function poolSize(env?: Record<string, string | undefined>): number;
export function isLocalDatabase(url: string): boolean;
