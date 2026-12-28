export function parseHeaders(file?: string): { pattern: string; re: RegExp; headers: [string, string][] }[];
export function serve(dir: string, port: number): Promise<{ port: number; close: () => Promise<void> }>;
