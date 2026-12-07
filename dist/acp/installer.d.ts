export declare const SERVER_VERSION = "1.5.2";
export declare const OFFICIAL_SHA256: Record<string, string>;
export declare function distribution(platform?: string, arch?: string): {
    key: string;
    command: string;
    url: string;
    sha256: string;
};
export interface InstallOptions {
    signal?: AbortSignal;
    timeoutMs?: number;
    notify?: (message: string) => void;
    cacheRoot?: string;
    platform?: string;
    arch?: string;
    fetch?: (url: string, init?: RequestInit) => Promise<Response>;
    sha256?: string;
}
export declare function ensureOfficialServer(options?: InstallOptions): Promise<string>;
