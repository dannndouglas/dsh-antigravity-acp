import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, lstat, mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile, } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import * as yauzl from 'yauzl';
import { aborted, acpError } from './errors.js';
// URLs and SHA-256 checksums pinned to the official ACP Registry's 1.5.2
// distribution. No mirror, update feed or third-party download can choose
// executable code at runtime.
export const SERVER_VERSION = '1.5.2';
export const OFFICIAL_SHA256 = {
    'darwin-arm64': '123a16d5c40a8ac99e20f01a62b68dd860fd96b1c528dfb8eaa37ca8733d4845',
    'darwin-x64': '92addb5580577b5356d35484d72d1a113d9c5312ad766bcb304983aa8e3fbb06',
    'linux-x64': '99dd8612450805011619d7b8447ce374c289e00549d8557f36790e1dd6256852',
    'linux-arm64': 'e729e05ef54ef0763e48900032466b47fa7c9939cde257f93ba49410ab577acb',
    'win32-x64': '5cbadd4f4df698572473d8890fc26ec2dc1724501f06e3a963941daec2bd21d6',
    'win32-arm64': '8a4b2ea8df2ffefae33309348752e9119d21a6d36090c0eb48631c2e8f5781ab',
};
export function distribution(platform = process.platform, arch = process.arch) {
    const os = { win32: 'windows', darwin: 'macos', linux: 'linux' }[platform];
    const cpu = { x64: 'x86_64', arm64: 'arm64' }[arch];
    const key = `${platform}-${arch}`;
    const sha256 = OFFICIAL_SHA256[key];
    if (!os || !cpu || !sha256)
        throw acpError('Automatic Antigravity installation is unsupported on this OS/architecture.', 'ACP_PLATFORM_UNSUPPORTED');
    const label = platform === 'darwin' ? 'darwin' : os;
    return {
        key,
        command: platform === 'win32' ? 'agy_acp_server.exe' : 'agy_acp_server.par',
        url: `https://dl.google.com/agy-extensions/releases/${os}/agy-acp-server-${SERVER_VERSION}-${label}-${cpu}.zip`,
        sha256,
    };
}
function safeName(name) {
    return (!!name &&
        !/[\\:\x00-\x1f]/.test(name) &&
        !name.startsWith('/') &&
        name
            .replace(/\/$/, '')
            .split('/')
            .every((part) => !!part &&
            part !== '.' &&
            part !== '..' &&
            !/[. ]$/.test(part) &&
            !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)));
}
async function publicationLock(path, signal) {
    for (;;) {
        signal.throwIfAborted();
        try {
            await writeFile(path, String(process.pid), { flag: 'wx', mode: 0o600 });
            return () => unlink(path);
        }
        catch (error) {
            if (error.code !== 'EEXIST')
                throw error;
            try {
                const pid = Number(await readFile(path, 'utf8'));
                if (Number.isSafeInteger(pid) && pid > 0) {
                    try {
                        process.kill(pid, 0);
                    }
                    catch (error) {
                        if (error.code === 'ESRCH') {
                            await unlink(path);
                            continue;
                        }
                    }
                }
                else if (Date.now() - (await lstat(path)).mtimeMs > 5000) {
                    await unlink(path);
                    continue;
                }
            }
            catch (error) {
                if (error.code !== 'ENOENT')
                    throw error;
            }
            await delay(50, undefined, { signal });
        }
    }
}
async function ready(directory, command) {
    try {
        if (!(await lstat(directory)).isDirectory() || (await lstat(directory)).isSymbolicLink())
            return false;
        const receiptPath = join(directory, '.dsh-ready.json');
        const stat = await lstat(receiptPath);
        if (!stat.isFile() || stat.size > 1024 * 1024)
            return false;
        const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
        if (receipt.version !== SERVER_VERSION ||
            !Array.isArray(receipt.files) ||
            !receipt.files.some((file) => file.name === command && file.size > 0))
            return false;
        for (const file of receipt.files) {
            if (typeof file.name !== 'string' || !safeName(file.name))
                return false;
            const stat = await lstat(join(directory, file.name));
            if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== file.size)
                return false;
        }
        return true;
    }
    catch {
        return false;
    }
}
async function unpack(archive, directory, signal) {
    const zip = await new Promise((resolve, reject) => yauzl.open(archive, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true }, (error, zip) => (error ? reject(error) : resolve(zip))));
    const files = [];
    let expanded = 0;
    let processing;
    let onAbort;
    const failed = new AbortController();
    signal = AbortSignal.any([signal, failed.signal]);
    try {
        await new Promise((resolve, reject) => {
            const stop = (onAbort = () => {
                zip.close();
                reject(Error('cancelled'));
            });
            signal.addEventListener('abort', stop, { once: true });
            zip.once('error', reject);
            zip.once('end', () => {
                signal.removeEventListener('abort', stop);
                resolve();
            });
            zip.on('entry', (entry) => {
                processing = (async () => {
                    signal.throwIfAborted();
                    const mode = entry.externalFileAttributes >>> 16, kind = mode & 0o170000;
                    if (!safeName(entry.fileName) ||
                        (kind && kind !== 0o100000 && kind !== 0o040000) ||
                        entry.isEncrypted() ||
                        zip.entriesRead > 4096)
                        throw Error('unsafe archive entry');
                    const path = join(directory, entry.fileName);
                    if (entry.fileName.endsWith('/'))
                        await mkdir(path, { recursive: true, mode: 0o700 });
                    else {
                        expanded += entry.uncompressedSize;
                        if (expanded > 1024 * 1024 * 1024)
                            throw Error('archive too large');
                        await mkdir(dirname(path), { recursive: true, mode: 0o700 });
                        const stream = await new Promise((resolve, reject) => zip.openReadStream(entry, (error, stream) => error ? reject(error) : resolve(stream)));
                        await pipeline(stream, createWriteStream(path, { flags: 'wx', mode: mode & 0o111 ? 0o700 : 0o600 }), { signal });
                        files.push({ name: entry.fileName, size: entry.uncompressedSize });
                    }
                    zip.readEntry();
                })();
                void processing.catch(reject);
            });
            if (signal.aborted)
                stop();
            else
                zip.readEntry();
        });
        return files;
    }
    finally {
        if (onAbort)
            signal.removeEventListener('abort', onAbort);
        failed.abort();
        await processing?.catch(() => { });
        zip.close();
    }
}
export async function ensureOfficialServer(options = {}) {
    options.signal?.throwIfAborted();
    const artifact = distribution(options.platform, options.arch);
    const root = resolve(options.cacheRoot ??
        (process.env.DSH_HOME
            ? join(process.env.DSH_HOME, 'cache', 'antigravity-acp')
            : join(homedir(), '.cache', 'dsh-antigravity-acp')));
    const directory = join(root, `${SERVER_VERSION}-${artifact.key}`);
    if (await ready(directory, artifact.command))
        return join(directory, artifact.command);
    const signal = AbortSignal.any([
        AbortSignal.timeout(options.timeoutMs ?? 180000),
        ...(options.signal ? [options.signal] : []),
    ]);
    let stage;
    try {
        signal.throwIfAborted();
        await mkdir(root, { recursive: true, mode: 0o700 });
        stage = await mkdtemp(join(root, '.install-'));
        const archive = join(stage, 'download.zip'), payload = join(stage, 'payload');
        options.notify?.('Preparing official Antigravity server automatically. The first download may take a few minutes.');
        const response = await (options.fetch ?? globalThis.fetch)(artifact.url, {
            signal,
            redirect: 'error',
        });
        if (!response.ok ||
            !response.body ||
            Number(response.headers.get('content-length') ?? 0) > 512 * 1024 * 1024)
            throw Error('download failed');
        let received = 0;
        const hash = createHash('sha256');
        const limit = new Transform({
            transform(chunk, _encoding, callback) {
                received += chunk.length;
                if (received > 512 * 1024 * 1024) {
                    callback(Error('download too large'));
                    return;
                }
                hash.update(chunk);
                callback(null, chunk);
            },
        });
        await pipeline(Readable.fromWeb(response.body), limit, createWriteStream(archive, { flags: 'wx', mode: 0o600 }), { signal });
        const expectedSha256 = (options.sha256 ?? artifact.sha256).toLowerCase();
        if (hash.digest('hex') !== expectedSha256)
            throw Error('checksum mismatch');
        await mkdir(payload, { mode: 0o700 });
        const files = await unpack(archive, payload, signal);
        if (!files.some((file) => file.name === artifact.command && file.size > 0))
            throw Error('missing server');
        // The complete archive (including sibling helpers) is retained unmodified.
        await chmod(join(payload, artifact.command), 0o700);
        await writeFile(join(payload, '.dsh-ready.json'), JSON.stringify({ version: SERVER_VERSION, files }), { flag: 'wx', mode: 0o600 });
        signal.throwIfAborted();
        // Short cross-process publication lock: no installer can quarantine another
        // installer's freshly completed cache. Interrupted lock owners are detected.
        const unlock = await publicationLock(`${directory}.lock`, signal);
        try {
            if (!(await ready(directory, artifact.command))) {
                try {
                    await rename(directory, join(stage, 'obsolete'));
                }
                catch (error) {
                    if (error.code !== 'ENOENT')
                        throw error;
                }
                await rename(payload, directory);
            }
        }
        finally {
            await unlock();
        }
        if (!(await ready(directory, artifact.command)))
            throw Error('invalid cache');
        options.notify?.('Official Antigravity server is ready.');
        return join(directory, artifact.command);
    }
    catch {
        if (options.signal?.aborted)
            throw aborted();
        throw acpError('Automatic official Antigravity download failed. Check internet access and free disk space, then retry in DSH.', 'ACP_INSTALL_FAILED');
    }
    finally {
        // stage is created directly inside this installer-owned cache root.
        if (stage)
            await rm(stage, { recursive: true, force: true });
    }
}
